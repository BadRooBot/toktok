import { Hono } from "hono";
import { z } from "zod";
import { eq, and, gt } from "drizzle-orm";
import { createDb } from "../db/index.js";
import { users, otpSessions } from "../db/schema.js";
import { signToken } from "../middleware/auth.js";
import { generateOtp, isValidPhone, isValidName } from "../utils/helpers.js";
import { sendEmailOtp, sendTelegramOtp } from "../services/otp.js";

const auth = new Hono();

const registerSchema = z.object({
  name: z.string().min(3),
  phone: z.string().regex(/^01[0-9]{9}$/),
  gender: z.enum(["male", "female"]),
});

const sendOtpSchema = z.object({
  phone: z.string().regex(/^01[0-9]{9}$/),
  method: z.enum(["email", "telegram"]),
  email: z.string().email().optional(),
  telegramChatId: z.string().optional(),
});

const verifyOtpSchema = z.object({
  phone: z.string().regex(/^01[0-9]{9}$/),
  otp: z.string().length(6),
});

auth.post("/register", async (c) => {
  try {
    const db = createDb(c.env.DATABASE_URL);
    const body = await c.req.json();
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      return c.json({ error: "Invalid input", details: parsed.error.flatten() }, 400);
    }

    const { name, phone, gender } = parsed.data;

    if (!isValidName(name)) {
      return c.json({ error: "Name must be Arabic or English and at least 2 words" }, 400);
    }

    const existing = await db.select().from(users).where(eq(users.phone, phone)).limit(1);

    if (existing.length > 0) {
      return c.json({ error: "Phone number already registered" }, 409);
    }

    const [user] = await db
      .insert(users)
      .values({ name, phone, gender })
      .returning();

    return c.json({ userId: user.id, phone: user.phone, name: user.name });
  } catch (error) {
    console.error("Register error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

auth.post("/send-otp", async (c) => {
  try {
    const db = createDb(c.env.DATABASE_URL);
    const body = await c.req.json();
    const parsed = sendOtpSchema.safeParse(body);

    if (!parsed.success) {
      return c.json({ error: "Invalid input", details: parsed.error.flatten() }, 400);
    }

    const { phone, method, email } = parsed.data;

    if (method === "email" && !email) {
      return c.json({ error: "Email is required for email verification" }, 400);
    }

    const otp = generateOtp();
    const expiryMinutes = parseInt(c.env.OTP_EXPIRY_MINUTES || "5");
    const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

    // Look up telegram chat_id from users table if method is telegram
    let telegramChatId: string | null = null;
    if (method === "telegram") {
      try {
        const user = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
        if (user.length > 0 && user[0].telegramChatId) {
          telegramChatId = user[0].telegramChatId;
        }
      } catch (e) {
        // Column might not exist yet, continue without chatId
        console.log("telegram_chat_id column not found, user needs to register with bot first");
      }
    }

    await db
      .insert(otpSessions)
      .values({
        phone,
        otpCode: otp,
        method,
        email: email || null,
        telegramChatId: telegramChatId,
        expiresAt,
      });

    let sent = false;
    if (method === "email" && email) {
      sent = await sendEmailOtp(c.env, email, otp);
    } else if (method === "telegram") {
      sent = await sendTelegramOtp(c.env, phone, otp, telegramChatId || undefined);
    }

    if (!sent) {
      if (method === "telegram" && !telegramChatId) {
        return c.json({ 
          error: "لم يتم العثور على حساب Telegram مرتبط برقم هذا الهاتف. يرجى بدء محادثة مع البوت أولاً: @YourBotName",
          code: "TELEGRAM_NOT_FOUND"
        }, 400);
      }
      return c.json({ error: "Failed to send OTP. Please try again." }, 500);
    }

    return c.json({
      message: `OTP sent via ${method}`,
      expiresIn: expiryMinutes * 60,
    });
  } catch (error) {
    console.error("Send OTP error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

auth.post("/verify-otp", async (c) => {
  try {
    const db = createDb(c.env.DATABASE_URL);
    const body = await c.req.json();
    const parsed = verifyOtpSchema.safeParse(body);

    if (!parsed.success) {
      return c.json({ error: "Invalid input" }, 400);
    }

    const { phone, otp } = parsed.data;

    const now = new Date();
    const sessions = await db
      .select()
      .from(otpSessions)
      .where(
        and(
          eq(otpSessions.phone, phone),
          eq(otpSessions.otpCode, otp),
          eq(otpSessions.verified, false),
          gt(otpSessions.expiresAt, now)
        )
      )
      .orderBy(otpSessions.createdAt)
      .limit(1);

    if (sessions.length === 0) {
      return c.json({ error: "Invalid or expired OTP" }, 401);
    }

    await db
      .update(otpSessions)
      .set({ verified: true })
      .where(eq(otpSessions.id, sessions[0].id));

    let user = await db.select().from(users).where(eq(users.phone, phone)).limit(1);

    if (user.length === 0) {
      const [newUser] = await db
        .insert(users)
        .values({
          phone,
          name: "",
          gender: "male",
        })
        .returning();
      user = [newUser];
    }

    const token = signToken(c.env.JWT_SECRET, { userId: user[0].id, phone: user[0].phone });

    return c.json({
      token,
      user: {
        id: user[0].id,
        phone: user[0].phone,
        name: user[0].name,
        gender: user[0].gender,
        role: user[0].role,
      },
    });
  } catch (error) {
    console.error("Verify OTP error:", error);
    return c.json({ error: "Internal server error" }, 500);
  }
});

auth.get("/session", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const phone = c.get("phone") as string;

  const user = await db.select().from(users).where(eq(users.phone, phone)).limit(1);

  if (user.length === 0) {
    return c.json({ error: "User not found" }, 404);
  }

  return c.json({
    user: {
      id: user[0].id,
      phone: user[0].phone,
      name: user[0].name,
      gender: user[0].gender,
      role: user[0].role,
    },
  });
});

auth.put("/role", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const { role } = body;

  if (!["rider", "captain"].includes(role)) {
    return c.json({ error: "Invalid role" }, 400);
  }

  await db.update(users).set({ role }).where(eq(users.phone, phone));

  return c.json({ message: "Role updated", role });
});

// Endpoint for Telegram bot to register chat ID
auth.post("/register-telegram", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const body = await c.req.json();
  const { phone, chatId } = body;

  if (!phone || !chatId) {
    return c.json({ error: "Phone and chatId are required" }, 400);
  }

  // Update user with telegram chat ID
  const user = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  
  if (user.length === 0) {
    // Create user if not exists
    await db.insert(users).values({
      phone,
      name: "Telegram User",
      gender: "male",
      telegramChatId: chatId.toString(),
    });
  } else {
    await db.update(users).set({ 
      telegramChatId: chatId.toString() 
    }).where(eq(users.phone, phone));
  }

  return c.json({ message: "Telegram account linked successfully" });
});

export default auth;

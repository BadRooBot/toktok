import { Hono } from "hono";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { createDb } from "../db/index.js";
import { captains } from "../db/schema.js";

const captainsRouter = new Hono();

const setupSchema = z.object({
  name: z.string().min(2),
  plate: z.string().min(1),
  color: z.string().min(1),
  photoUrl: z.string().url().optional(),
});

captainsRouter.post("/setup", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const parsed = setupSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: "Invalid input", details: parsed.error.flatten() }, 400);
  }

  const { name, plate, color, photoUrl } = parsed.data;

  const existing = await db.select().from(captains).where(eq(captains.phone, phone)).limit(1);

  if (existing.length > 0) {
    await db
      .update(captains)
      .set({ name, plate, color, photoUrl: photoUrl || null, updatedAt: new Date() })
      .where(eq(captains.phone, phone));
  } else {
    await db.insert(captains).values({
      phone,
      name,
      plate,
      color,
      photoUrl: photoUrl || null,
    });
  }

  return c.json({ message: "Captain setup saved" });
});

captainsRouter.put("/availability", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const { isAvailable } = body;

  if (typeof isAvailable !== "boolean") {
    return c.json({ error: "isAvailable must be boolean" }, 400);
  }

  await db
    .update(captains)
    .set({ isAvailable, updatedAt: new Date() })
    .where(eq(captains.phone, phone));

  return c.json({ message: "Availability updated", isAvailable });
});

captainsRouter.put("/location", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const { lat, lng } = body;

  if (typeof lat !== "number" || typeof lng !== "number") {
    return c.json({ error: "Invalid coordinates" }, 400);
  }

  await db
    .update(captains)
    .set({ currentLat: lat, currentLng: lng, updatedAt: new Date() })
    .where(eq(captains.phone, phone));

  return c.json({ message: "Location updated" });
});

captainsRouter.get("/profile", async (c) => {
  const db = createDb(c.env.DATABASE_URL);
  const phone = c.get("phone") as string;

  const captain = await db.select().from(captains).where(eq(captains.phone, phone)).limit(1);

  if (captain.length === 0) {
    return c.json({ error: "Captain profile not found" }, 404);
  }

  return c.json({ captain: captain[0] });
});

export default captainsRouter;

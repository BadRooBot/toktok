import { Context, Next } from "hono";
import jwt from "jsonwebtoken";

export interface AuthPayload {
  userId: string;
  phone: string;
}

export function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: "30d" });
}

export function verifyToken(token: string): AuthPayload {
  return jwt.verify(token, process.env.JWT_SECRET!) as AuthPayload;
}

export async function authMiddleware(c: Context, next: Next) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = authHeader.replace("Bearer ", "");
  try {
    const payload = verifyToken(token);
    c.set("userId", payload.userId);
    c.set("phone", payload.phone);
    await next();
  } catch {
    return c.json({ error: "Invalid token" }, 401);
  }
}

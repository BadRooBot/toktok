import { Context, Next } from "hono";
import jwt from "jsonwebtoken";

export interface AuthPayload {
  userId: string;
  phone: string;
}

export function signToken(secret: string, payload: AuthPayload): string {
  return jwt.sign(payload, secret, { expiresIn: "30d" });
}

export function verifyToken(secret: string, token: string): AuthPayload {
  return jwt.verify(token, secret) as AuthPayload;
}

export async function authMiddleware(c: Context, next: Next) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = authHeader.replace("Bearer ", "");
  try {
    const secret = c.env.JWT_SECRET;
    const payload = verifyToken(secret, token);
    c.set("userId", payload.userId);
    c.set("phone", payload.phone);
    await next();
  } catch {
    return c.json({ error: "Invalid token" }, 401);
  }
}

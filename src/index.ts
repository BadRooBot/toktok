import "dotenv/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { authMiddleware, type AuthPayload } from "./middleware/auth.js";
import authRoutes from "./routes/auth.js";
import captainsRoutes from "./routes/captains.js";
import ridesRoutes from "./routes/rides.js";

type Bindings = {
  DATABASE_URL: string;
  JWT_SECRET: string;
  SMTP_HOST: string;
  SMTP_PORT: string;
  SMTP_USER: string;
  SMTP_PASS: string;
  EMAIL_FROM: string;
  TELEGRAM_BOT_TOKEN: string;
  APP_NAME: string;
  OTP_EXPIRY_MINUTES: string;
  WEBSOCKET_HUB: DurableObjectNamespace;
};

const app = new Hono<{ Bindings: Bindings }>();

app.use("*", logger());
app.use("*", cors({
  origin: "*",
  allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowHeaders: ["Content-Type", "Authorization"],
}));

app.get("/", (c) => {
  return c.json({
    name: "Tuk Tuk API",
    version: "1.0.0",
    status: "running",
    platform: "cloudflare-workers",
  });
});

app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

// WebSocket upgrade endpoint
app.get("/ws", (c) => {
  const upgradeHeader = c.req.header("Upgrade");
  if (upgradeHeader !== "websocket") {
    return c.json({ error: "Expected WebSocket upgrade" }, 426);
  }

  const token = c.req.query("token");
  const role = c.req.query("role") || "rider";

  if (!token) {
    return c.json({ error: "Token required" }, 401);
  }

  // Use Durable Object for WebSocket handling
  const id = c.env.WEBSOCKET_HUB.idFromName("global-hub");
  const stub = c.env.WEBSOCKET_HUB.get(id);

  return stub.fetch(c.req.raw);
});

app.route("/api/auth", authRoutes);
app.use("/api/captains/*", authMiddleware);
app.use("/api/rides/*", authMiddleware);
app.route("/api/captains", captainsRoutes);
app.route("/api/rides", ridesRoutes);

export { WebSocketHub } from "./durable-objects/websocket-hub.js";

export default {
  fetch: app.fetch,
};

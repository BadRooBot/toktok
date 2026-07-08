import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { authMiddleware } from "./middleware/auth.js";
import authRoutes from "./routes/auth.js";
import captainsRoutes from "./routes/captains.js";
import ridesRoutes from "./routes/rides.js";
import { setupWebSocket } from "./services/websocket.js";

const app = new Hono();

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
  });
});

app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.route("/api/auth", authRoutes);
app.use("/api/captains/*", authMiddleware);
app.use("/api/rides/*", authMiddleware);
app.route("/api/captains", captainsRoutes);
app.route("/api/rides", ridesRoutes);

const port = parseInt(process.env.PORT || "3000");

const server = serve(
  {
    fetch: app.fetch,
    port,
  },
  (info) => {
    console.log(`🚀 Tuk Tuk API running on http://localhost:${info.port}`);
  }
);

setupWebSocket(server);

import { DurableObject } from "cloudflare:workers";

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  phone: string;
  role: string;
}

interface Env {
  JWT_SECRET: string;
}

export class WebSocketHub extends DurableObject<Env> {
  private clients: Map<string, ConnectedClient> = new Map();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const token = url.searchParams.get("token");
    const role = url.searchParams.get("role") || "rider";

    if (!token) {
      return new Response("Token required", { status: 401 });
    }

    // Verify token
    try {
      const payload = await this.verifyToken(token);
      if (!payload) {
        return new Response("Invalid token", { status: 401 });
      }

      // Create WebSocket pair
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];

      const clientInfo: ConnectedClient = {
        ws: server,
        userId: payload.userId,
        phone: payload.phone,
        role,
      };

      this.clients.set(payload.userId, clientInfo);

      console.log(`Client connected: ${payload.phone} (${role}) [${this.clients.size} total]`);

      server.accept();
      server.send(JSON.stringify({ type: "connected", userId: payload.userId }));

      server.addEventListener("message", (event) => {
        try {
          const message = JSON.parse(event.data as string);
          this.handleMessage(clientInfo, message);
        } catch (e) {
          console.error("Invalid message:", e);
        }
      });

      server.addEventListener("close", () => {
        this.clients.delete(payload.userId);
        console.log(`Client disconnected: ${payload.phone} [${this.clients.size} remaining]`);
      });

      server.addEventListener("error", (error) => {
        console.error("WebSocket error:", error);
        this.clients.delete(payload.userId);
      });

      return new Response(null, { status: 101, webSocket: client });
    } catch (e) {
      return new Response("Authentication failed", { status: 401 });
    }
  }

  private async verifyToken(token: string): Promise<{ userId: string; phone: string } | null> {
    try {
      // Simple JWT verification for Cloudflare Workers
      const parts = token.split(".");
      if (parts.length !== 3) return null;

      const payload = JSON.parse(atob(parts[1]));

      // Check expiry
      if (payload.exp && payload.exp * 1000 < Date.now()) {
        return null;
      }

      return {
        userId: payload.userId,
        phone: payload.phone,
      };
    } catch {
      return null;
    }
  }

  private handleMessage(sender: ConnectedClient, message: any) {
    switch (message.type) {
      case "ride:request":
        this.broadcastToCaptains({
          type: "ride:new",
          ride: message.ride,
        });
        break;

      case "ride:accept":
        this.sendToUser(message.riderPhone, {
          type: "ride:accepted",
          ride: message.ride,
        });
        break;

      case "ride:counter":
        this.sendToUser(message.riderPhone, {
          type: "ride:counter",
          ride: message.ride,
        });
        break;

      case "ride:reject":
        this.sendToUser(message.riderPhone, {
          type: "ride:rejected",
          rideId: message.rideId,
        });
        break;

      case "ride:confirmed":
        this.sendToUser(message.riderPhone, {
          type: "ride:confirmed",
          ride: message.ride,
        });
        this.sendToUser(message.captainPhone, {
          type: "ride:confirmed",
          ride: message.ride,
        });
        break;

      case "ride:completed":
        this.sendToUser(message.riderPhone, {
          type: "ride:completed",
          rideId: message.rideId,
        });
        this.sendToUser(message.captainPhone, {
          type: "ride:completed",
          rideId: message.rideId,
        });
        break;

      case "ride:cancelled":
        if (message.by === "rider") {
          this.sendToUser(message.captainPhone, {
            type: "ride:cancelled",
            rideId: message.rideId,
          });
        } else {
          this.sendToUser(message.riderPhone, {
            type: "ride:cancelled",
            rideId: message.rideId,
          });
        }
        break;

      case "captain:location":
        this.broadcastToRiders({
          type: "captain:location",
          captainPhone: sender.phone,
          lat: message.lat,
          lng: message.lng,
        });
        break;
    }
  }

  private sendToUser(phone: string, message: any) {
    for (const [, client] of this.clients) {
      if (client.phone === phone && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify(message));
      }
    }
  }

  private broadcastToCaptains(message: any) {
    for (const [, client] of this.clients) {
      if (client.role === "captain" && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify(message));
      }
    }
  }

  private broadcastToRiders(message: any) {
    for (const [, client] of this.clients) {
      if (client.role === "rider" && client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify(message));
      }
    }
  }

  broadcastToAll(message: any) {
    for (const [, client] of this.clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify(message));
      }
    }
  }
}

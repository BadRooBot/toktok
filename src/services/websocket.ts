import { WebSocketServer, WebSocket } from "ws";
import { Server } from "http";
import jwt from "jsonwebtoken";

interface ConnectedClient {
  ws: WebSocket;
  userId: string;
  phone: string;
  role: string;
}

const clients = new Map<string, ConnectedClient>();

export function setupWebSocket(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url || "", `http://${req.headers.host}`);
    const token = url.searchParams.get("token");
    const role = url.searchParams.get("role") || "rider";

    if (!token) {
      ws.close(1008, "Token required");
      return;
    }

    try {
      const payload = jwt.verify(
        token,
        process.env.JWT_SECRET!
      ) as jwt.JwtPayload;

      const client: ConnectedClient = {
        ws,
        userId: payload.userId as string,
        phone: payload.phone as string,
        role,
      };

      clients.set(payload.userId as string, client);
      console.log(
        `Client connected: ${payload.phone} (${role}) [${clients.size} total]`
      );

      ws.on("message", (data) => {
        try {
          const message = JSON.parse(data.toString());
          handleMessage(client, message);
        } catch (e) {
          console.error("Invalid message:", e);
        }
      });

      ws.on("close", () => {
        clients.delete(payload.userId as string);
        console.log(
          `Client disconnected: ${payload.phone} [${clients.size} remaining]`
        );
      });

      ws.send(JSON.stringify({ type: "connected", userId: payload.userId }));
    } catch (e) {
      ws.close(1008, "Invalid token");
    }
  });

  console.log("WebSocket server ready on /ws");
}

function handleMessage(sender: ConnectedClient, message: any) {
  switch (message.type) {
    case "ride:request":
      broadcastToCaptains({
        type: "ride:new",
        ride: message.ride,
      });
      break;

    case "ride:accept":
      sendToUser(message.riderPhone, {
        type: "ride:accepted",
        ride: message.ride,
      });
      break;

    case "ride:counter":
      sendToUser(message.riderPhone, {
        type: "ride:counter",
        ride: message.ride,
      });
      break;

    case "ride:reject":
      sendToUser(message.riderPhone, {
        type: "ride:rejected",
        rideId: message.rideId,
      });
      break;

    case "ride:confirmed":
      sendToUser(message.riderPhone, {
        type: "ride:confirmed",
        ride: message.ride,
      });
      sendToUser(message.captainPhone, {
        type: "ride:confirmed",
        ride: message.ride,
      });
      break;

    case "ride:completed":
      sendToUser(message.riderPhone, {
        type: "ride:completed",
        rideId: message.rideId,
      });
      sendToUser(message.captainPhone, {
        type: "ride:completed",
        rideId: message.rideId,
      });
      break;

    case "ride:cancelled":
      if (message.by === "rider") {
        sendToUser(message.captainPhone, {
          type: "ride:cancelled",
          rideId: message.rideId,
        });
      } else {
        sendToUser(message.riderPhone, {
          type: "ride:cancelled",
          rideId: message.rideId,
        });
      }
      break;

    case "captain:location":
      broadcastToRiders({
        type: "captain:location",
        captainPhone: sender.phone,
        lat: message.lat,
        lng: message.lng,
      });
      break;
  }
}

function sendToUser(phone: string, message: any) {
  for (const [, client] of clients) {
    if (client.phone === phone && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(message));
    }
  }
}

function broadcastToCaptains(message: any) {
  for (const [, client] of clients) {
    if (client.role === "captain" && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(message));
    }
  }
}

function broadcastToRiders(message: any) {
  for (const [, client] of clients) {
    if (client.role === "rider" && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(message));
    }
  }
}

export function broadcastToAll(message: any) {
  for (const [, client] of clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(message));
    }
  }
}

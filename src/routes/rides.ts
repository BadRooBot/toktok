import { Hono } from "hono";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db/index.js";
import { rides, captains, users } from "../db/schema.js";
import { haversine, fareFor } from "../utils/helpers.js";
import { broadcastToAll } from "../services/websocket.js";

const ridesRouter = new Hono();

const createRideSchema = z.object({
  pickupName: z.string().min(1),
  pickupLat: z.number(),
  pickupLng: z.number(),
  dropName: z.string().min(1),
  dropLat: z.number(),
  dropLng: z.number(),
  riderProposedFare: z.number().positive(),
  category: z.enum(["ride", "delivery"]).default("ride"),
});

ridesRouter.post("/", async (c) => {
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const parsed = createRideSchema.safeParse(body);

  if (!parsed.success) {
    return c.json({ error: "Invalid input", details: parsed.error.flatten() }, 400);
  }

  const user = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  if (user.length === 0) {
    return c.json({ error: "User not found" }, 404);
  }

  const { pickupName, pickupLat, pickupLng, dropName, dropLat, dropLng, riderProposedFare, category } = parsed.data;

  const distanceKm = haversine(pickupLat, pickupLng, dropLat, dropLng);
  const durationMinutes = Math.max(1, Math.round((distanceKm / 20) * 60));
  const baseFare = fareFor(distanceKm);

  const [ride] = await db
    .insert(rides)
    .values({
      riderPhone: phone,
      riderName: user[0].name,
      pickupName,
      pickupLat,
      pickupLng,
      dropName,
      dropLat,
      dropLng,
      distanceKm,
      durationMinutes,
      baseFare,
      riderProposedFare,
      status: "searching",
      category,
    })
    .returning();

  const availableCaptains = await db
    .select()
    .from(captains)
    .where(eq(captains.isAvailable, true));

  for (const captain of availableCaptains) {
    broadcastToAll({
      type: "ride:new",
      ride: {
        id: ride.id,
        riderName: user[0].name,
        riderPhone: phone,
        pickupName,
        dropName,
        distanceKm: Math.round(distanceKm * 10) / 10,
        durationMinutes,
        baseFare,
        riderProposedFare,
        category,
      },
    });
  }

  return c.json({
    ride: {
      id: ride.id,
      status: ride.status,
      distanceKm: Math.round(distanceKm * 10) / 10,
      durationMinutes,
      baseFare,
    },
  });
});

ridesRouter.get("/available", async (c) => {
  const availableRides = await db
    .select()
    .from(rides)
    .where(eq(rides.status, "searching"))
    .orderBy(desc(rides.createdAt))
    .limit(20);

  return c.json({ rides: availableRides });
});

ridesRouter.get("/:id", async (c) => {
  const rideId = c.req.param("id");

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);

  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  return c.json({ ride: ride[0] });
});

ridesRouter.put("/:id/accept", async (c) => {
  const rideId = c.req.param("id");
  const phone = c.get("phone") as string;

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  if (ride[0].status !== "searching") {
    return c.json({ error: "Ride is not available" }, 400);
  }

  const captainData = await db.select().from(captains).where(eq(captains.phone, phone)).limit(1);
  if (captainData.length === 0) {
    return c.json({ error: "Captain profile not found" }, 404);
  }

  const [updated] = await db
    .update(rides)
    .set({
      captainPhone: phone,
      captainName: captainData[0].name,
      status: "confirmed",
      captainProposedFare: ride[0].riderProposedFare,
      updatedAt: new Date(),
    })
    .where(eq(rides.id, rideId))
    .returning();

  await db.update(captains).set({ isAvailable: false, updatedAt: new Date() }).where(eq(captains.phone, phone));

  broadcastToAll({
    type: "ride:confirmed",
    ride: updated,
    riderPhone: ride[0].riderPhone,
    captainPhone: phone,
  });

  return c.json({ ride: updated });
});

ridesRouter.put("/:id/counter", async (c) => {
  const rideId = c.req.param("id");
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const { proposedFare } = body;

  if (typeof proposedFare !== "number" || proposedFare <= 0) {
    return c.json({ error: "Invalid proposed fare" }, 400);
  }

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  if (ride[0].status !== "searching") {
    return c.json({ error: "Ride is not available" }, 400);
  }

  const captainData = await db.select().from(captains).where(eq(captains.phone, phone)).limit(1);

  const [updated] = await db
    .update(rides)
    .set({
      captainPhone: phone,
      captainName: captainData[0]?.name || "Unknown",
      status: "price_offer",
      captainProposedFare: proposedFare,
      updatedAt: new Date(),
    })
    .where(eq(rides.id, rideId))
    .returning();

  broadcastToAll({
    type: "ride:counter",
    ride: updated,
    riderPhone: ride[0].riderPhone,
    captainPhone: phone,
  });

  return c.json({ ride: updated });
});

ridesRouter.put("/:id/reject", async (c) => {
  const rideId = c.req.param("id");
  const phone = c.get("phone") as string;

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  broadcastToAll({
    type: "ride:rejected",
    rideId,
    riderPhone: ride[0].riderPhone,
    captainPhone: phone,
  });

  return c.json({ message: "Ride rejected" });
});

ridesRouter.put("/:id/confirm", async (c) => {
  const rideId = c.req.param("id");
  const phone = c.get("phone") as string;

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  if (ride[0].status !== "price_offer") {
    return c.json({ error: "Ride is not in counter-offer state" }, 400);
  }

  const [updated] = await db
    .update(rides)
    .set({ status: "confirmed", updatedAt: new Date() })
    .where(eq(rides.id, rideId))
    .returning();

  if (ride[0].captainPhone) {
    await db
      .update(captains)
      .set({ isAvailable: false, updatedAt: new Date() })
      .where(eq(captains.phone, ride[0].captainPhone));
  }

  broadcastToAll({
    type: "ride:confirmed",
    ride: updated,
    riderPhone: ride[0].riderPhone,
    captainPhone: ride[0].captainPhone || "",
  });

  return c.json({ ride: updated });
});

ridesRouter.put("/:id/complete", async (c) => {
  const rideId = c.req.param("id");

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  const [updated] = await db
    .update(rides)
    .set({ status: "completed", updatedAt: new Date() })
    .where(eq(rides.id, rideId))
    .returning();

  if (ride[0].captainPhone) {
    await db
      .update(captains)
      .set({ isAvailable: true, updatedAt: new Date() })
      .where(eq(captains.phone, ride[0].captainPhone));
  }

  broadcastToAll({
    type: "ride:completed",
    rideId,
    riderPhone: ride[0].riderPhone,
    captainPhone: ride[0].captainPhone || "",
  });

  return c.json({ ride: updated });
});

ridesRouter.put("/:id/cancel", async (c) => {
  const rideId = c.req.param("id");
  const phone = c.get("phone") as string;

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  const [updated] = await db
    .update(rides)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(rides.id, rideId))
    .returning();

  if (ride[0].captainPhone) {
    await db
      .update(captains)
      .set({ isAvailable: true, updatedAt: new Date() })
      .where(eq(captains.phone, ride[0].captainPhone));
  }

  const isRider = phone === ride[0].riderPhone;
  broadcastToAll({
    type: "ride:cancelled",
    rideId,
    by: isRider ? "rider" : "captain",
    riderPhone: ride[0].riderPhone,
    captainPhone: ride[0].captainPhone || "",
  });

  return c.json({ ride: updated });
});

ridesRouter.post("/:id/rate", async (c) => {
  const rideId = c.req.param("id");
  const phone = c.get("phone") as string;
  const body = await c.req.json();
  const { rating } = body;

  if (typeof rating !== "number" || rating < 1 || rating > 5) {
    return c.json({ error: "Rating must be between 1 and 5" }, 400);
  }

  const ride = await db.select().from(rides).where(eq(rides.id, rideId)).limit(1);
  if (ride.length === 0) {
    return c.json({ error: "Ride not found" }, 404);
  }

  const isRider = phone === ride[0].riderPhone;
  const updateData = isRider ? { riderRating: rating } : { captainRating: rating };

  const [updated] = await db
    .update(rides)
    .set({ ...updateData, updatedAt: new Date() })
    .where(eq(rides.id, rideId))
    .returning();

  return c.json({ ride: updated });
});

export default ridesRouter;

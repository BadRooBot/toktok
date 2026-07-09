import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  doublePrecision,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  phone: varchar("phone", { length: 20 }).unique().notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  gender: varchar("gender", { length: 10 }).notNull(),
  role: varchar("role", { length: 10 }).default(""),
  telegramChatId: varchar("telegram_chat_id", { length: 50 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const otpSessions = pgTable("otp_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  phone: varchar("phone", { length: 20 }).notNull(),
  otpCode: varchar("otp_code", { length: 6 }).notNull(),
  method: varchar("method", { length: 10 }).notNull(),
  email: varchar("email", { length: 255 }),
  telegramChatId: varchar("telegram_chat_id", { length: 50 }),
  expiresAt: timestamp("expires_at").notNull(),
  verified: boolean("verified").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const captains = pgTable("captains", {
  phone: varchar("phone", { length: 20 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  plate: varchar("plate", { length: 50 }),
  color: varchar("color", { length: 50 }),
  photoUrl: text("photo_url"),
  isAvailable: boolean("is_available").default(true).notNull(),
  currentLat: doublePrecision("current_lat"),
  currentLng: doublePrecision("current_lng"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const rides = pgTable("rides", {
  id: uuid("id").defaultRandom().primaryKey(),
  riderPhone: varchar("rider_phone", { length: 20 }).notNull(),
  riderName: varchar("rider_name", { length: 255 }),
  captainPhone: varchar("captain_phone", { length: 20 }),
  captainName: varchar("captain_name", { length: 255 }),
  pickupName: text("pickup_name"),
  pickupLat: doublePrecision("pickup_lat"),
  pickupLng: doublePrecision("pickup_lng"),
  dropName: text("drop_name"),
  dropLat: doublePrecision("drop_lat"),
  dropLng: doublePrecision("drop_lng"),
  distanceKm: doublePrecision("distance_km"),
  durationMinutes: integer("duration_minutes"),
  baseFare: integer("base_fare"),
  riderProposedFare: integer("rider_proposed_fare"),
  captainProposedFare: integer("captain_proposed_fare"),
  status: varchar("status", { length: 20 }).default("searching").notNull(),
  category: varchar("category", { length: 20 }).default("ride").notNull(),
  riderRating: integer("rider_rating"),
  captainRating: integer("captain_rating"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Captain = typeof captains.$inferSelect;
export type Ride = typeof rides.$inferSelect;
export type OtpSession = typeof otpSessions.$inferSelect;

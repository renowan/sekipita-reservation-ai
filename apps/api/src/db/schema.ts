import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

/** 席マスタ */
export const restaurantTables = pgTable(
  "restaurant_tables",
  {
    id: varchar("id", { length: 32 }).primaryKey(),
    name: varchar("name", { length: 64 }).notNull(),
    capacity: integer("capacity").notNull(),
    area: varchar("area", { length: 32 }).notNull(),
    combinableWith: jsonb("combinable_with").$type<string[]>().notNull().default([]),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [
    check("restaurant_tables_capacity_positive", sql`${t.capacity} > 0`),
    check("restaurant_tables_area_valid", sql`${t.area} in ('window', 'center', 'private', 'counter')`),
  ],
);

/** 予約データ */
export const reservations = pgTable(
  "reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tableId: varchar("table_id", { length: 32 })
      .notNull()
      .references(() => restaurantTables.id),
    groupId: uuid("group_id"),
    reservationDate: date("reservation_date", { mode: "string" }).notNull(),
    startTime: varchar("start_time", { length: 5 }).notNull(),
    endTime: varchar("end_time", { length: 5 }).notNull(),
    guestName: varchar("guest_name", { length: 100 }).notNull(),
    partySize: integer("party_size").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("confirmed"),
    notes: text("notes").notNull().default(""),
    createdBy: varchar("created_by", { length: 16 }).notNull().default("manual"),
    /** 楽観的排他制御用のバージョン。更新ごとに +1 */
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("reservations_date_table_idx").on(t.reservationDate, t.tableId),
    check("reservations_time_format", sql`${t.startTime} ~ '^[0-2][0-9]:[0-5][0-9]$' and ${t.endTime} ~ '^[0-2][0-9]:[0-5][0-9]$'`),
    check("reservations_time_order", sql`${t.startTime} < ${t.endTime}`),
    check("reservations_party_size_positive", sql`${t.partySize} > 0`),
    check("reservations_status_valid", sql`${t.status} in ('confirmed', 'tentative', 'seated', 'cancelled')`),
    check("reservations_created_by_valid", sql`${t.createdBy} in ('manual', 'ai')`),
    check("reservations_version_positive", sql`${t.version} > 0`),
  ],
);

/**
 * AI アシスタントの日別利用量。
 * Anthropic 側の上限とは別に、アプリ側でも1日のリクエスト数・トークン数に上限を設けるために使う。
 */
export const aiUsage = pgTable("ai_usage", {
  /** 店舗時刻での日付 */
  day: date("day", { mode: "string" }).primaryKey(),
  requests: integer("requests").notNull().default(0),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

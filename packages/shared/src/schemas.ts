import { z } from "zod";
import { CREATED_BY, RESERVATION_STATUSES, TABLE_AREAS } from "./constants";
import { isOnSlotBoundary, toMinutes } from "./time";

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 形式で指定してください");
export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:MM 形式で指定してください")
  .refine(isOnSlotBoundary, "30分刻みで指定してください");

export const restaurantTableSchema = z.object({
  id: z.string().max(32),
  name: z.string().max(64),
  capacity: z.number().int().positive(),
  area: z.enum(TABLE_AREAS),
  combinableWith: z.array(z.string()),
  sortOrder: z.number().int(),
});
export type RestaurantTable = z.infer<typeof restaurantTableSchema>;

export const reservationSchema = z.object({
  id: z.uuid(),
  tableId: z.string(),
  groupId: z.uuid().nullable(),
  reservationDate: dateSchema,
  startTime: z.string(),
  endTime: z.string(),
  guestName: z.string(),
  partySize: z.number().int().positive(),
  status: z.enum(RESERVATION_STATUSES),
  notes: z.string(),
  createdBy: z.enum(CREATED_BY),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Reservation = z.infer<typeof reservationSchema>;

/** 作成・更新時の入力（手作業UIとAI提案の両方で使う） */
export const reservationInputSchema = z
  .object({
    tableId: z.string().min(1),
    groupId: z.uuid().nullable().optional(),
    reservationDate: dateSchema,
    startTime: timeSchema,
    endTime: timeSchema,
    guestName: z.string().trim().min(1).max(100),
    partySize: z.number().int().min(1).max(30),
    status: z.enum(RESERVATION_STATUSES).default("confirmed"),
    notes: z.string().max(500).default(""),
  })
  .refine((v) => toMinutes(v.startTime) < toMinutes(v.endTime), {
    message: "終了時刻は開始時刻より後にしてください",
    path: ["endTime"],
  });
export type ReservationInput = z.infer<typeof reservationInputSchema>;

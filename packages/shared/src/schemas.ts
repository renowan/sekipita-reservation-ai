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
  /** 楽観的排他制御用。更新のたびに +1 される */
  version: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Reservation = z.infer<typeof reservationSchema>;

/** 予約の編集可能フィールド（作成・更新で共通） */
export const reservationFieldsSchema = z.object({
  tableId: z.string().min(1).max(32),
  groupId: z.uuid().nullable(),
  reservationDate: dateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
  guestName: z.string().trim().min(1, "顧客名を入力してください").max(100, "顧客名は100文字以内で入力してください"),
  partySize: z
    .number({ error: "人数を入力してください" })
    .int("人数は整数で入力してください")
    .min(1, "人数は1名以上で入力してください")
    .max(30, "人数は30名以内で入力してください"),
  status: z.enum(RESERVATION_STATUSES),
  notes: z.string().max(500, "備考は500文字以内で入力してください"),
});
export type ReservationFields = z.infer<typeof reservationFieldsSchema>;

const startBeforeEnd = (v: { startTime: string; endTime: string }) => toMinutes(v.startTime) < toMinutes(v.endTime);
const START_BEFORE_END = { message: "終了時刻は開始時刻より後にしてください", path: ["endTime"] };

/** 作成時の入力（手作業UIとAI提案の両方で使う） */
export const reservationInputSchema = reservationFieldsSchema
  .extend({
    groupId: reservationFieldsSchema.shape.groupId.default(null),
    status: reservationFieldsSchema.shape.status.default("confirmed"),
    notes: reservationFieldsSchema.shape.notes.default(""),
  })
  .refine(startBeforeEnd, START_BEFORE_END);
export type ReservationInput = z.input<typeof reservationInputSchema>;

/** 更新後のレコード全体の妥当性チェック（部分更新をマージした結果に使う） */
export const reservationRecordFieldsSchema = reservationFieldsSchema.refine(startBeforeEnd, START_BEFORE_END);

/** 部分更新（groupId は更新対象外） */
export const reservationPatchSchema = reservationFieldsSchema.omit({ groupId: true }).partial();
export type ReservationPatch = z.infer<typeof reservationPatchSchema>;

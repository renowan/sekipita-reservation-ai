import { z } from "zod";
import { CREATED_BY } from "./constants";
import {
  reservationInputSchema,
  reservationPatchSchema,
  reservationRecordFieldsSchema,
  type Reservation,
  type ReservationFields,
} from "./schemas";

/**
 * 予約に対する操作。
 * 手作業UI（作成・ドラッグ移動・一括変更）も AI 提案の適用も、すべてこの操作列で表現する。
 */
export const reservationOperationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create"),
    /** クライアントで採番すると楽観的更新の仮IDと本IDが一致する */
    id: z.uuid().optional(),
    data: reservationInputSchema,
    createdBy: z.enum(CREATED_BY).default("manual"),
  }),
  z.object({
    type: z.literal("update"),
    id: z.uuid(),
    expectedVersion: z.number().int().positive(),
    patch: reservationPatchSchema,
  }),
  z.object({
    type: z.literal("delete"),
    id: z.uuid(),
    expectedVersion: z.number().int().positive(),
  }),
]);
export type ReservationOperation = z.input<typeof reservationOperationSchema>;
type ParsedOperation = z.output<typeof reservationOperationSchema>;

export const bulkOperationsRequestSchema = z.object({
  operations: z.array(reservationOperationSchema).min(1).max(50),
});
export type BulkOperationsRequest = z.input<typeof bulkOperationsRequestSchema>;

export type OperationError =
  | { kind: "not_found"; id: string }
  | { kind: "version_conflict"; id: string; expectedVersion: number; actualVersion: number }
  | { kind: "group_table_change"; id: string }
  | { kind: "invalid_fields"; id: string; message: string };

export type ApplyResult = {
  /** 操作適用後の全予約 */
  next: Reservation[];
  created: Reservation[];
  updated: Reservation[];
  /** 削除された予約（結合予約は全卓分） */
  deleted: Reservation[];
  errors: OperationError[];
};

/** 結合予約では卓以外のフィールドを全卓で揃える */
const GROUP_SHARED_FIELDS = [
  "reservationDate",
  "startTime",
  "endTime",
  "guestName",
  "partySize",
  "status",
  "notes",
] as const satisfies readonly (keyof ReservationFields)[];

type Context = {
  now: string;
  newId: () => string;
  /** false ならバージョン照合をしない（クライアントの楽観的更新用） */
  checkVersion?: boolean;
};

/**
 * 操作列を予約一覧に適用する純粋関数。
 * - サーバー: DB から読んだ最新状態に適用し、結果を保存する（正）
 * - クライアント: 手元の状態に適用して楽観的に即時反映する
 * 業務ルール（妥当性）の検証は validateReservations で別途行う。
 */
export function applyOperations(current: Reservation[], rawOps: ReservationOperation[], ctx: Context): ApplyResult {
  const ops: ParsedOperation[] = rawOps.map((op) => reservationOperationSchema.parse(op));
  const byId = new Map(current.map((r) => [r.id, { ...r }]));
  const createdIds = new Set<string>();
  const updatedIds = new Set<string>();
  const deleted = new Map<string, Reservation>();
  const errors: OperationError[] = [];
  const checkVersion = ctx.checkVersion ?? true;

  const groupMembers = (r: Reservation) =>
    r.groupId ? [...byId.values()].filter((m) => m.groupId === r.groupId) : [r];

  for (const op of ops) {
    if (op.type === "create") {
      const id = op.id ?? ctx.newId();
      byId.set(id, {
        id,
        ...op.data,
        createdBy: op.createdBy,
        version: 1,
        createdAt: ctx.now,
        updatedAt: ctx.now,
      });
      createdIds.add(id);
      continue;
    }

    const target = byId.get(op.id);
    if (!target) {
      errors.push({ kind: "not_found", id: op.id });
      continue;
    }
    if (checkVersion && target.version !== op.expectedVersion) {
      errors.push({
        kind: "version_conflict",
        id: op.id,
        expectedVersion: op.expectedVersion,
        actualVersion: target.version,
      });
      continue;
    }

    if (op.type === "delete") {
      for (const m of groupMembers(target)) {
        byId.delete(m.id);
        if (createdIds.delete(m.id)) continue; // 同一バッチ内で作って消した
        updatedIds.delete(m.id);
        deleted.set(m.id, m);
      }
      continue;
    }

    // update
    const { patch } = op;
    if (target.groupId && patch.tableId !== undefined && patch.tableId !== target.tableId) {
      errors.push({ kind: "group_table_change", id: op.id });
      continue;
    }

    const merged = { ...target, ...patch };
    const check = reservationRecordFieldsSchema.safeParse(merged);
    if (!check.success) {
      errors.push({ kind: "invalid_fields", id: op.id, message: check.error.issues[0]?.message ?? "invalid" });
      continue;
    }

    const shared = Object.fromEntries(
      GROUP_SHARED_FIELDS.filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]]),
    );
    for (const m of groupMembers(target)) {
      const next = m.id === target.id ? merged : { ...m, ...shared };
      byId.set(m.id, bump(next, ctx.now, createdIds.has(m.id)));
      if (!createdIds.has(m.id)) updatedIds.add(m.id);
    }
  }

  const next = [...byId.values()];
  return {
    next,
    created: next.filter((r) => createdIds.has(r.id)),
    updated: next.filter((r) => updatedIds.has(r.id)),
    deleted: [...deleted.values()],
    errors,
  };
}

function bump(r: Reservation, now: string, isNew: boolean): Reservation {
  return isNew ? { ...r, updatedAt: now } : { ...r, version: r.version + 1, updatedAt: now };
}

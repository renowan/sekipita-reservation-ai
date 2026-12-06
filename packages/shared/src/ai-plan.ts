import type { AiProposal, AiProposalChange } from "./ai";
import { SLOT_MINUTES } from "./constants";
import { applyOperations, reservationOperationSchema, type ReservationOperation } from "./operations";
import type { Reservation, RestaurantTable } from "./schemas";
import { isOnSlotBoundary, rangesOverlap, toMinutes } from "./time";
import { isWithinServiceHours, validateChanges, type ValidationIssue } from "./validation";

/**
 * AI が propose_changes ツールで渡す1操作。
 * strict なツールスキーマで扱いやすいよう、種類ごとの形ではなく全項目 nullable の平らな形にしている。
 * expectedVersion は AI に扱わせず、提案時点の最新値をサーバーが入れる。
 */
export type AiOperationInput = {
  type: "create" | "update" | "delete";
  id: string | null;
  /** 新規作成で複数卓を結合するとき、同じ値を付けた create 同士を1つの結合予約にする */
  group_key: string | null;
  table_id: string | null;
  reservation_date: string | null;
  start_time: string | null;
  end_time: string | null;
  guest_name: string | null;
  party_size: number | null;
  status: Reservation["status"] | null;
  notes: string | null;
};

type Context = { now: string; newId: () => string };

export type PlanResult = { ok: true; proposal: AiProposal } | { ok: false; problems: string[] };

/**
 * AI の提案を検証し、画面で確認・適用できる形（操作列と差分）にする。
 * 保存はしない。問題があれば AI が直せるよう、理由を文章で返す。
 */
export function planAiProposal(
  current: Reservation[],
  tables: RestaurantTable[],
  summary: string,
  inputs: AiOperationInput[],
  ctx: Context,
): PlanResult {
  const byId = new Map(current.map((r) => [r.id, r]));
  const groupIds = new Map<string, string>();
  const groupCounts = new Map<string, number>();
  for (const i of inputs) if (i.type === "create" && i.group_key) groupCounts.set(i.group_key, (groupCounts.get(i.group_key) ?? 0) + 1);

  const problems: string[] = [];
  const operations: ReservationOperation[] = [];

  inputs.forEach((input, n) => {
    const label = `操作${n + 1}（${input.type}）`;
    let op: ReservationOperation;
    if (input.type === "create") {
      const key = input.group_key && (groupCounts.get(input.group_key) ?? 0) > 1 ? input.group_key : null;
      if (key && !groupIds.has(key)) groupIds.set(key, ctx.newId());
      op = {
        type: "create",
        id: ctx.newId(),
        createdBy: "ai",
        data: {
          tableId: input.table_id ?? "",
          groupId: key ? groupIds.get(key)! : null,
          reservationDate: input.reservation_date ?? "",
          startTime: input.start_time ?? "",
          endTime: input.end_time ?? "",
          guestName: input.guest_name ?? "",
          partySize: input.party_size ?? 0,
          status: input.status ?? "confirmed",
          notes: input.notes ?? "",
        },
      };
    } else {
      const target = input.id ? byId.get(input.id) : undefined;
      if (!target) {
        problems.push(`${label}: id「${input.id ?? ""}」の予約が見つかりません。list_reservations で id を確認してください`);
        return;
      }
      if (input.type === "delete") {
        op = { type: "delete", id: target.id, expectedVersion: target.version };
      } else {
        const patch = Object.fromEntries(
          (
            [
              ["tableId", input.table_id],
              ["reservationDate", input.reservation_date],
              ["startTime", input.start_time],
              ["endTime", input.end_time],
              ["guestName", input.guest_name],
              ["partySize", input.party_size],
              ["status", input.status],
              ["notes", input.notes],
            ] as const
          ).filter(([k, v]) => v !== null && v !== target[k]),
        );
        if (Object.keys(patch).length === 0) {
          problems.push(`${label}: 変更する項目がありません`);
          return;
        }
        op = { type: "update", id: target.id, expectedVersion: target.version, patch };
      }
    }
    const parsed = reservationOperationSchema.safeParse(op);
    if (!parsed.success) {
      problems.push(`${label}: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(" / ")}`);
      return;
    }
    operations.push(op);
  });

  if (problems.length) return { ok: false, problems };
  if (operations.length === 0) return { ok: false, problems: ["操作が1件もありません"] };

  const applied = applyOperations(current, operations, { now: ctx.now, newId: ctx.newId });
  if (applied.errors.length) {
    return {
      ok: false,
      problems: applied.errors.map((e) =>
        e.kind === "group_table_change"
          ? "結合予約は卓を個別に移動できません。全卓を取り消して作り直すか、時間だけを変更してください"
          : e.kind === "invalid_fields"
            ? `予約 ${e.id}: ${e.message}`
            : `予約 ${e.id}: ${e.kind}`,
      ),
    };
  }

  const touched = [...applied.created, ...applied.updated].map((r) => r.id);
  const { blocking, warnings } = validateChanges(applied.next, tables, touched);
  if (blocking.length) {
    const nameOf = (id: string) => {
      const r = applied.next.find((x) => x.id === id) ?? byId.get(id);
      return r ? `${r.guestName} 様（${r.tableId} ${r.startTime}–${r.endTime}）` : id;
    };
    return { ok: false, problems: blocking.map((i) => describeIssue(i, nameOf)) };
  }

  const changes: AiProposalChange[] = [
    ...applied.created.map((after) => ({ type: "create" as const, after })),
    ...applied.updated.map((after) => ({ type: "update" as const, before: byId.get(after.id)!, after })),
    ...applied.deleted.map((before) => ({ type: "delete" as const, before })),
  ];
  return { ok: true, proposal: { summary, operations, changes, warnings } };
}

function describeIssue(i: ValidationIssue, nameOf: (id: string) => string): string {
  switch (i.kind) {
    case "overlap":
      return `${nameOf(i.reservationId)} が ${nameOf(i.conflictWithId)} と時間が重なっています`;
    case "outside_hours":
      return `${nameOf(i.reservationId)} が営業時間外です（ランチ 11:30–15:00 / ディナー 17:00–23:00）`;
    case "unknown_table":
      return `${nameOf(i.reservationId)} の席「${i.tableId}」は存在しません`;
    case "over_capacity":
      return `${nameOf(i.reservationId)} が席の定員（${i.capacity}名）を超えています`;
  }
}

export type AvailabilityQuery = {
  date: string;
  startTime: string;
  endTime: string;
  partySize: number;
  area: RestaurantTable["area"] | null;
};

export type AvailabilityResult =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** 1卓で収まる空席（定員の小さい順＝無駄の少ない順） */
      single: RestaurantTable[];
      /** 1卓では足りないときの結合候補 */
      combined: { tableIds: string[]; capacity: number }[];
    };

/** 指定時間に空いている席を探す（キャンセル済みは空きとして扱う） */
export function findAvailableTables(reservations: Reservation[], tables: RestaurantTable[], q: AvailabilityQuery): AvailabilityResult {
  if (![q.startTime, q.endTime].every(isOnSlotBoundary) || toMinutes(q.startTime) >= toMinutes(q.endTime)) {
    return { ok: false, reason: `時刻は${SLOT_MINUTES}分刻みで、開始 < 終了にしてください` };
  }
  if (!isWithinServiceHours(q.startTime, q.endTime)) {
    return { ok: false, reason: "営業時間外です（ランチ 11:30–15:00 / ディナー 17:00–23:00）" };
  }
  const busy = new Set(
    reservations
      .filter((r) => r.reservationDate === q.date && r.status !== "cancelled")
      .filter((r) => rangesOverlap(r.startTime, r.endTime, q.startTime, q.endTime))
      .map((r) => r.tableId),
  );
  const free = tables.filter((t) => !busy.has(t.id) && (q.area === null || t.area === q.area));
  const single = free.filter((t) => t.capacity >= q.partySize).sort((a, b) => a.capacity - b.capacity);
  const freeIds = new Set(free.map((t) => t.id));
  const combined =
    single.length > 0
      ? []
      : free.flatMap((t) =>
          t.combinableWith
            .filter((other) => freeIds.has(other) && t.id < other)
            .map((other) => ({ tableIds: [t.id, other], capacity: t.capacity + (tables.find((x) => x.id === other)?.capacity ?? 0) }))
            .filter((c) => c.capacity >= q.partySize),
        );
  return { ok: true, single, combined };
}

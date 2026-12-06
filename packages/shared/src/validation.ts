import { SERVICE_PERIODS } from "./constants";
import type { Reservation, RestaurantTable } from "./schemas";
import { rangesOverlap, toMinutes } from "./time";

/**
 * 予約の妥当性チェック。
 * グリッドUIの赤枠表示・サーバー側の保存前チェック・AI提案の検証で共通利用する。
 */
export type ValidationIssue =
  | { kind: "overlap"; reservationId: string; conflictWithId: string }
  | { kind: "over_capacity"; reservationId: string; capacity: number; partySize: number }
  | { kind: "outside_hours"; reservationId: string }
  | { kind: "unknown_table"; reservationId: string; tableId: string };

type Candidate = Pick<
  Reservation,
  "id" | "tableId" | "groupId" | "reservationDate" | "startTime" | "endTime" | "partySize" | "status"
>;

const isActive = (r: Candidate) => r.status !== "cancelled";

/** 営業時間帯のいずれかに完全に収まっているか */
export function isWithinServiceHours(startTime: string, endTime: string): boolean {
  const s = toMinutes(startTime);
  const e = toMinutes(endTime);
  return SERVICE_PERIODS.some((p) => s >= toMinutes(p.start) && e <= toMinutes(p.end));
}

/** 予約（グループ予約は合算）が席の定員に収まるか */
function capacityFor(target: Candidate, all: Candidate[], tables: Map<string, RestaurantTable>): number {
  if (!target.groupId) return tables.get(target.tableId)?.capacity ?? 0;
  return all
    .filter((r) => r.groupId === target.groupId && isActive(r))
    .reduce((sum, r) => sum + (tables.get(r.tableId)?.capacity ?? 0), 0);
}

/**
 * 予約一覧全体を検証して問題点を列挙する。
 * キャンセル済みは検証対象外。
 */
export function validateReservations(reservations: Candidate[], tables: RestaurantTable[]): ValidationIssue[] {
  const tableMap = new Map(tables.map((t) => [t.id, t]));
  const active = reservations.filter(isActive);
  const issues: ValidationIssue[] = [];

  for (const r of active) {
    if (!tableMap.has(r.tableId)) {
      issues.push({ kind: "unknown_table", reservationId: r.id, tableId: r.tableId });
      continue;
    }
    if (!isWithinServiceHours(r.startTime, r.endTime)) {
      issues.push({ kind: "outside_hours", reservationId: r.id });
    }
    const capacity = capacityFor(r, active, tableMap);
    if (r.partySize > capacity) {
      issues.push({ kind: "over_capacity", reservationId: r.id, capacity, partySize: r.partySize });
    }
  }

  // 同一日・同一テーブルでの時間重複（ダブルブッキング）
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]!;
      const b = active[j]!;
      if (
        a.tableId === b.tableId &&
        a.reservationDate === b.reservationDate &&
        rangesOverlap(a.startTime, a.endTime, b.startTime, b.endTime)
      ) {
        issues.push({ kind: "overlap", reservationId: a.id, conflictWithId: b.id });
        issues.push({ kind: "overlap", reservationId: b.id, conflictWithId: a.id });
      }
    }
  }

  return issues;
}

/** 保存を止める問題（重複・営業時間外・存在しない席）と、警告に留める問題（定員超過） */
const BLOCKING_KINDS = new Set<ValidationIssue["kind"]>(["overlap", "outside_hours", "unknown_table"]);

export function isBlockingIssue(issue: ValidationIssue): boolean {
  return BLOCKING_KINDS.has(issue.kind);
}

/**
 * 変更された予約に関係する問題だけを抽出する。
 * 既存データにもともとある問題で、今回の操作を止めないようにするため。
 */
export function validateChanges(
  next: Candidate[],
  tables: RestaurantTable[],
  touchedIds: Iterable<string>,
): { blocking: ValidationIssue[]; warnings: ValidationIssue[] } {
  const touched = new Set(touchedIds);
  const relevant = validateReservations(next, tables).filter(
    (i) => touched.has(i.reservationId) || (i.kind === "overlap" && touched.has(i.conflictWithId)),
  );
  return {
    blocking: relevant.filter(isBlockingIssue),
    warnings: relevant.filter((i) => !isBlockingIssue(i)),
  };
}

import {
  applyOperations,
  fromMinutes,
  toMinutes,
  validateChanges,
  type Reservation,
  type ReservationOperation,
  type ReservationStatus,
  type RestaurantTable,
  type ValidationIssue,
} from "@sekipita/shared";
import { STATUS_LABEL } from "../design/status";

export type BulkAction =
  | { type: "status"; status: ReservationStatus }
  | { type: "shift"; minutes: number }
  | { type: "delete" };

/** 選択の単位（結合予約は groupId でまとめて1件） */
export const selectionKey = (r: Pick<Reservation, "id" | "groupId">) => r.groupId ?? r.id;

/**
 * 選択中の予約に対する一括操作の操作列を作る。
 * 結合予約は代表1件への操作で全卓に反映されるので、グループごとに1操作にする。
 * 変化のないもの（すでにそのステータス）は含めない。
 */
export function buildBulkOperations(selected: Reservation[], action: BulkAction): ReservationOperation[] {
  const heads = [...new Map(selected.map((r) => [selectionKey(r), r])).values()];
  return heads.flatMap((r): ReservationOperation[] => {
    switch (action.type) {
      case "status":
        return r.status === action.status
          ? []
          : [{ type: "update", id: r.id, expectedVersion: r.version, patch: { status: action.status } }];
      case "shift": {
        const start = toMinutes(r.startTime) + action.minutes;
        const end = toMinutes(r.endTime) + action.minutes;
        if (!withinDay(start, end)) throw new RangeError("shift crosses the day boundary");
        return [{ type: "update", id: r.id, expectedVersion: r.version, patch: { startTime: fromMinutes(start), endTime: fromMinutes(end) } }];
      }
      case "delete":
        return [{ type: "delete", id: r.id, expectedVersion: r.version }];
    }
  });
}

const withinDay = (start: number, end: number) => start >= 0 && end < 24 * 60;

export type BulkCheck = {
  operations: ReservationOperation[];
  /** 保存できない理由（重複・営業時間外など） */
  blocking: ValidationIssue[];
  warnings: ValidationIssue[];
  /** 操作として成り立たない（日付をまたぐ等） */
  invalid: boolean;
};

/** 一括操作を手元で適用して、API と同じ規則で検証する */
export function checkBulk(dayReservations: Reservation[], tables: RestaurantTable[], selected: Reservation[], action: BulkAction): BulkCheck {
  if (action.type === "shift" && selected.some((r) => !withinDay(toMinutes(r.startTime) + action.minutes, toMinutes(r.endTime) + action.minutes))) {
    return { operations: [], blocking: [], warnings: [], invalid: true };
  }
  const operations = buildBulkOperations(selected, action);
  if (operations.length === 0) return { operations, blocking: [], warnings: [], invalid: false };
  const applied = applyOperations(dayReservations, operations, {
    now: new Date().toISOString(),
    newId: () => crypto.randomUUID(),
    checkVersion: false,
  });
  if (applied.errors.length) return { operations, blocking: [], warnings: [], invalid: true };
  const { blocking, warnings } = validateChanges(applied.next, tables, applied.updated.map((r) => r.id));
  return { operations, blocking, warnings, invalid: false };
}

/** Undo 履歴に出す説明（label）と完了トーストの文言（done） */
export function describeBulk(action: BulkAction, count: number): { label: string; done: string } {
  switch (action.type) {
    case "status": {
      const base = `${count}件を「${STATUS_LABEL[action.status]}」に変更`;
      return { label: base, done: `${base}しました` };
    }
    case "shift": {
      const base = `${count}件を${Math.abs(action.minutes)}分${action.minutes > 0 ? "後ろ" : "前"}に`;
      return { label: `${base}ずらす`, done: `${base}ずらしました` };
    }
    case "delete":
      return { label: `${count}件を削除`, done: `${count}件を削除しました` };
  }
}

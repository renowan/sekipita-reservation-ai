import { SLOT_MINUTES, fromMinutes, toMinutes, type Reservation, type ReservationPatch } from "@sekipita/shared";
import type { TimeScale } from "./scale";

export type DragMode = "move" | "resize";

type Args = {
  reservation: Pick<Reservation, "startTime" | "endTime" | "tableId">;
  mode: DragMode;
  /** ドラッグ量（px） */
  dx: number;
  dy: number;
  scale: TimeScale;
  rowHeight: number;
  /** 表示順の席ID */
  tableIds: string[];
  /** 結合予約は席を動かせない */
  lockTable: boolean;
};

/**
 * ドラッグ量を、30分スロットに吸着した予約の変更内容に変換する。
 * - move: 滞在時間を保ったまま開始時刻と席を変える。営業時間帯をはみ出す分は帯の内側に押し戻す
 * - resize: 終了時刻だけを変える（最短30分、開始と同じ営業時間帯の終わりまで）
 * 変化がなければ空オブジェクトを返す。
 */
export function computeDragPatch({ reservation: r, mode, dx, dy, scale, rowHeight, tableIds, lockTable }: Args): ReservationPatch {
  const start = toMinutes(r.startTime);
  const end = toMinutes(r.endTime);
  const patch: ReservationPatch = {};

  if (mode === "resize") {
    const seg = scale.segments.find((s) => start >= s.start && start < s.end);
    const raw = scale.fromX(scale.toX(end) + dx);
    const next = Math.min(Math.max(raw, start + SLOT_MINUTES), seg?.end ?? raw);
    if (next !== end) patch.endTime = fromMinutes(next);
    return patch;
  }

  const duration = end - start;
  let next = scale.fromX(scale.toX(start) + dx);
  // 帯の終端ちょうど（=次に入れない位置）も含めて、どの営業時間帯に置くかを決める
  const seg = scale.segments.find((s) => next >= s.start && next < s.end) ?? scale.segments.find((s) => next === s.end);
  if (seg && next + duration > seg.end) next = Math.max(seg.start, seg.end - duration);
  if (next !== start) {
    patch.startTime = fromMinutes(next);
    patch.endTime = fromMinutes(next + duration);
  }

  if (!lockTable) {
    const idx = tableIds.indexOf(r.tableId);
    const target = tableIds[Math.min(Math.max(idx + Math.round(dy / rowHeight), 0), tableIds.length - 1)];
    if (idx >= 0 && target && target !== r.tableId) patch.tableId = target;
  }
  return patch;
}

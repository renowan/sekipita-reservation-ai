"use client";

import {
  applyOperations,
  validateChanges,
  type Reservation,
  type ReservationPatch,
  type RestaurantTable,
  type ValidationIssue,
} from "@sekipita/shared";
import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { computeDragPatch, type DragMode } from "../timeline/drag";
import type { TimeScale } from "../timeline/scale";

export type DragPreview = {
  id: string;
  mode: DragMode;
  patch: ReservationPatch;
  /** 変更後の姿（結合予約は全卓分）。patch が空なら空 */
  touched: Reservation[];
  blocking: ValidationIssue[];
  warnings: ValidationIssue[];
};

type Options = {
  scale: TimeScale;
  rowHeight: number;
  slotWidth: number;
  tables: RestaurantTable[];
  /** 検証に使うその日の全予約（ステータスで絞り込む前） */
  reservations: Reservation[];
  onCommit: (r: Reservation, preview: DragPreview) => void;
};

/** これ未満の移動はクリック扱い */
const DRAG_THRESHOLD_PX = 4;

/**
 * 予約ブロックのドラッグ（移動・終了時刻のリサイズ）とキーボード操作。
 * ドラッグ中は API と同じ applyOperations / validateChanges で落とし先を検証し、プレビューに反映する。
 */
export function useBlockDrag(options: Options) {
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const opts = useRef(options);
  useLayoutEffect(() => {
    opts.current = options;
  });
  const suppressClick = useRef(false);

  const evaluate = useCallback((r: Reservation, mode: DragMode, patch: ReservationPatch): DragPreview => {
    const { reservations, tables } = opts.current;
    if (Object.keys(patch).length === 0) return { id: r.id, mode, patch, touched: [], blocking: [], warnings: [] };
    const applied = applyOperations(reservations, [{ type: "update", id: r.id, expectedVersion: r.version, patch }], {
      now: new Date().toISOString(),
      newId: () => crypto.randomUUID(),
      checkVersion: false,
    });
    const { blocking, warnings } = validateChanges(applied.next, tables, applied.updated.map((u) => u.id));
    return { id: r.id, mode, patch, touched: applied.updated, blocking, warnings };
  }, []);

  const patchFor = useCallback((r: Reservation, mode: DragMode, dx: number, dy: number) => {
    const { scale, rowHeight, tables } = opts.current;
    return computeDragPatch({
      reservation: r,
      mode,
      dx,
      dy,
      scale,
      rowHeight,
      tableIds: tables.map((t) => t.id),
      lockTable: Boolean(r.groupId),
    });
  }, []);

  const start = useCallback(
    (e: ReactPointerEvent, r: Reservation, mode: DragMode) => {
      if (e.button !== 0 || r.status === "cancelled") return;
      e.stopPropagation();
      const x0 = e.clientX;
      const y0 = e.clientY;
      let active = false;
      let current: DragPreview | null = null;

      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - x0;
        const dy = ev.clientY - y0;
        if (!active && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        if (!active) {
          active = true;
          document.body.style.cursor = mode === "resize" ? "ew-resize" : "grabbing";
          document.body.style.userSelect = "none";
        }
        const patch = patchFor(r, mode, dx, dy);
        if (current && JSON.stringify(current.patch) === JSON.stringify(patch)) return;
        current = evaluate(r, mode, patch);
        setPreview(current);
      };
      const finish = (commit: boolean) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
        window.removeEventListener("keydown", onKey);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        setPreview(null);
        if (!active) return;
        // ドラッグ直後に発火する click（編集を開く・新規作成）を打ち消す
        suppressClick.current = true;
        setTimeout(() => (suppressClick.current = false), 0);
        if (commit && current && Object.keys(current.patch).length) opts.current.onCommit(r, current);
      };
      const onUp = () => finish(true);
      const onCancel = () => finish(false);
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") finish(false);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("keydown", onKey);
    },
    [evaluate, patchFor],
  );

  /** キーボード: Alt+←/→ で30分移動、Alt+↑/↓ で席を移動、Alt+Shift+←/→ で終了時刻を伸縮 */
  const nudge = useCallback(
    (r: Reservation, key: string, shift: boolean): boolean => {
      if (r.status === "cancelled") return false;
      const { slotWidth, rowHeight } = opts.current;
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!step) return false;
      const mode: DragMode = shift && step[0] !== 0 ? "resize" : "move";
      const patch = patchFor(r, mode, step[0]! * slotWidth, step[1]! * rowHeight);
      if (Object.keys(patch).length) opts.current.onCommit(r, evaluate(r, mode, patch));
      return true;
    },
    [evaluate, patchFor],
  );

  return { preview, start, nudge, shouldSuppressClick: () => suppressClick.current };
}

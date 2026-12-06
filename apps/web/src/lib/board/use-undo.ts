"use client";

import type { ValidationIssue } from "@sekipita/shared";
import { useCallback, useEffect } from "react";
import { toast } from "sonner";
import { ApiError } from "../api/client";
import { describeApiError } from "../api/errors";
import { useReservationOps, type OpsResult } from "../api/queries";
import { useAiChatStore } from "../store/ai-chat";
import { useBoardStore } from "../store/board";
import { useHistoryStore } from "../store/history";

/** 直前の変更を取り消す。historyId を渡すとそれが最新のときだけ取り消す（古いトーストからの誤操作防止） */
export function useUndo() {
  const ops = useReservationOps();
  const latest = useHistoryStore((s) => s.entries.at(-1));

  const undo = useCallback(
    (historyId?: string) => {
      const { entries, remove } = useHistoryStore.getState();
      const entry = entries.at(-1);
      if (!entry) return;
      if (historyId && entry.id !== historyId) {
        toast.info("このあとに別の変更があります", { description: "ヘッダーの「元に戻す」で新しい順に取り消せます" });
        return;
      }
      remove(entry.id);
      ops.mutate(
        { operations: entry.undo, label: `元に戻す: ${entry.label}`, record: false },
        {
          onSuccess: () => {
            useAiChatStore.getState().markUndone(entry.id);
            toast.success("元に戻しました", { description: entry.label });
          },
          onError: (e) => {
            const conflict = e instanceof ApiError && e.status === 409;
            toast.error("元に戻せませんでした", {
              description: conflict ? "その後に他の操作で変更されています" : describeApiError(e).details.join(" / "),
            });
          },
        },
      );
    },
    [ops],
  );

  return { undo, latest, isPending: ops.isPending };
}

/** 書き込み成功のトースト（Undo ボタンと、定員超過の警告つき） */
export function useNotifyDone() {
  const { undo } = useUndo();
  return useCallback(
    (message: string, res: OpsResult, description?: string) => {
      const historyId = res.historyId;
      toast.success(message, {
        description,
        action: historyId ? { label: "元に戻す", onClick: () => undo(historyId) } : undefined,
      });
      warnOverCapacity(res.warnings);
    },
    [undo],
  );
}

export function warnOverCapacity(warnings: ValidationIssue[]) {
  if (warnings.some((w) => w.kind === "over_capacity")) {
    toast.warning("席の定員を超えています", { description: "必要に応じて席の変更や結合を検討してください" });
  }
}

/** Cmd/Ctrl+Z で元に戻す（入力欄の編集中・エディタ表示中は各自の Undo を優先） */
export function useUndoShortcut() {
  const { undo } = useUndo();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (useBoardStore.getState().editor) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);
}

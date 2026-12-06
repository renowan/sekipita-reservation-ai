"use client";

import { RESERVATION_STATUSES, type Reservation, type RestaurantTable } from "@sekipita/shared";
import { ChevronDown, Loader2, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { describeApiError, ISSUE_TEXT } from "@/lib/api/errors";
import { useReservationOps } from "@/lib/api/queries";
import { checkBulk, describeBulk, selectionKey, type BulkAction, type BulkCheck } from "@/lib/board/bulk";
import { useNotifyDone } from "@/lib/board/use-undo";
import { STATUS_LABEL } from "@/lib/design/status";
import { useBoardStore } from "@/lib/store/board";
import { cn } from "@/lib/utils";

const SHIFT_STEPS = [-30, 30] as const;

/** 選択中の予約に対する一括操作バー（ボード下部に浮かせる） */
export function BulkActionBar({ tables, reservations }: { tables: RestaurantTable[]; reservations: Reservation[] }) {
  const selection = useBoardStore((s) => s.selection);
  const clearSelection = useBoardStore((s) => s.clearSelection);
  const editorOpen = useBoardStore((s) => s.editor !== null);
  const ops = useReservationOps();
  const notifyDone = useNotifyDone();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selected = useMemo(() => {
    const keys = new Set(selection);
    return reservations.filter((r) => keys.has(selectionKey(r)));
  }, [selection, reservations]);
  const heads = useMemo(() => [...new Map(selected.map((r) => [selectionKey(r), r])).values()], [selected]);

  // 実行前に各操作を手元で検証しておき、できないものはボタンを無効にして理由を出す
  const checks = useMemo(() => {
    const run = (a: BulkAction) => checkBulk(reservations, tables, selected, a);
    return {
      shift: Object.fromEntries(SHIFT_STEPS.map((m) => [m, run({ type: "shift", minutes: m })])) as Record<number, BulkCheck>,
      status: Object.fromEntries(RESERVATION_STATUSES.map((s) => [s, run({ type: "status", status: s })])) as Record<string, BulkCheck>,
    };
  }, [reservations, tables, selected]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || editorOpen) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, [role=dialog], [role=menu]")) return;
      clearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearSelection, editorOpen]);

  if (heads.length === 0) return null;

  const run = (action: BulkAction, check: BulkCheck) => {
    if (check.operations.length === 0) return;
    const { label, done } = describeBulk(action, check.operations.length);
    ops.mutate(
      { operations: check.operations, label },
      {
        onSuccess: (res) => {
          notifyDone(done, res);
          if (action.type === "delete") clearSelection();
        },
        onError: (e) => {
          const { title, details } = describeApiError(e);
          toast.error(title, { description: details.join(" / ") });
        },
      },
    );
  };

  const people = heads.reduce((n, r) => n + r.partySize, 0);
  const deleteCheck = { operations: heads.map((r) => ({ type: "delete" as const, id: r.id, expectedVersion: r.version })), blocking: [], warnings: [], invalid: false };

  return (
    <div
      role="toolbar"
      aria-label="選択中の予約の一括操作"
      className="absolute bottom-4 left-1/2 z-(--z-overlay) flex -translate-x-1/2 items-center gap-1 rounded-xl bg-foreground py-1.5 pr-1.5 pl-4 text-sm text-background shadow-xl"
    >
      <span className="mr-2 font-semibold whitespace-nowrap">
        {heads.length}件選択中<span className="ml-1 font-normal opacity-70">（{people}名）</span>
      </span>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className={DARK_BUTTON} disabled={ops.isPending}>
            ステータス <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="start" className="min-w-48">
          {RESERVATION_STATUSES.map((s) => {
            const check = checks.status[s]!;
            const reason = reasonOf(check);
            return (
              <DropdownMenuItem key={s} className="whitespace-nowrap" disabled={Boolean(reason) || check.operations.length === 0} onSelect={() => run({ type: "status", status: s }, check)}>
                {STATUS_LABEL[s]}
                <span className="ml-auto pl-4 text-xs text-muted-foreground">{reason ?? (check.operations.length === 0 ? "変更なし" : `${check.operations.length}件`)}</span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>

      {SHIFT_STEPS.map((m) => {
        const check = checks.shift[m]!;
        const reason = reasonOf(check);
        return (
          <Tooltip key={m}>
            <TooltipTrigger asChild>
              <span>
                <Button
                  size="sm"
                  variant="ghost"
                  className={cn(DARK_BUTTON, "tabular")}
                  disabled={Boolean(reason) || ops.isPending}
                  onClick={() => run({ type: "shift", minutes: m }, check)}
                  aria-label={`${Math.abs(m)}分${m > 0 ? "後ろ" : "前"}にずらす`}
                >
                  {m > 0 ? `+${m}分` : `−${-m}分`}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent side="top">{reason ?? `まとめて${Math.abs(m)}分${m > 0 ? "後ろ" : "前"}にずらす`}</TooltipContent>
          </Tooltip>
        );
      })}

      <Button size="sm" variant="ghost" className={cn(DARK_BUTTON, "text-red-300 hover:text-red-200")} onClick={() => setConfirmDelete(true)} disabled={ops.isPending}>
        <Trash2 /> 削除
      </Button>

      <span className="mx-1 h-5 w-px bg-background/25" aria-hidden />
      {ops.isPending && <Loader2 className="size-4 animate-spin opacity-70" aria-label="処理中" />}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="icon-sm" variant="ghost" className={DARK_BUTTON} onClick={clearSelection} aria-label="選択を解除">
            <X />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">選択を解除（Esc）</TooltipContent>
      </Tooltip>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{heads.length}件の予約を削除しますか？</DialogTitle>
            <DialogDescription>
              {heads.map((r) => `${r.guestName} 様`).join("、")}
              の予約を削除します。結合予約は全卓まとめて削除されます。「元に戻す」で取り消せます。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">やめる</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDelete(false);
                run({ type: "delete" }, deleteCheck);
              }}
            >
              削除する
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const DARK_BUTTON = "text-background hover:bg-background/15 hover:text-background disabled:opacity-40";

function reasonOf(check: BulkCheck): string | null {
  if (check.invalid) return "日付をまたぐため変更できません";
  if (check.blocking.length) return [...new Set(check.blocking.map((i) => ISSUE_TEXT[i.kind]))].join(" / ");
  return null;
}

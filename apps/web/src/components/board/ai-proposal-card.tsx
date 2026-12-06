"use client";

import type { AiProposal } from "@sekipita/shared";
import { CalendarDays, Check, Eye, EyeOff, Loader2, Sparkles, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { describeChanges } from "@/lib/ai/format";
import { ApiError } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/errors";
import { useReservationOps } from "@/lib/api/queries";
import { useNotifyDone } from "@/lib/board/use-undo";
import { useAiChatStore, type ProposalState } from "@/lib/store/ai-chat";
import { useBoardStore } from "@/lib/store/board";
import { cn } from "@/lib/utils";

const KIND = {
  create: { label: "追加", className: "bg-primary/10 text-primary" },
  update: { label: "変更", className: "bg-warning text-warning-foreground" },
  delete: { label: "削除", className: "bg-destructive/10 text-destructive" },
} as const;

const STATE_TEXT = {
  pending: "",
  applied: "適用しました（元に戻すは ⌘Z）",
  dismissed: "却下しました",
  undone: "適用を取り消しました",
} as const;

/** AI の変更案。確認して「適用」するまで保存されない */
export function ProposalCard({ itemId, proposal, state }: { itemId: string; proposal: AiProposal; state: ProposalState }) {
  const date = useBoardStore((s) => s.date);
  const setDate = useBoardStore((s) => s.setDate);
  const setProposalState = useAiChatStore((s) => s.setProposalState);
  const previewing = useAiChatStore((s) => s.previewId === itemId);
  const setPreview = useAiChatStore((s) => s.setPreview);
  const flashHighlight = useBoardStore((s) => s.flashHighlight);
  const ops = useReservationOps();
  const notifyDone = useNotifyDone();
  const lines = describeChanges(proposal.changes);
  const dates = [...new Set(lines.map((l) => l.date))].sort();
  const otherDate = dates.find((d) => d !== date);

  const apply = () =>
    ops.mutate(
      { operations: proposal.operations, label: `AI: ${proposal.summary}` },
      {
        onSuccess: (res) => {
          setProposalState(itemId, "applied", res.historyId ?? undefined);
          notifyDone("AIの提案を適用しました", res, proposal.summary);
          // 別の日の予約だけなら、その日を表示して結果が見えるようにする
          if (dates.length === 1 && dates[0] !== date) setDate(dates[0]!);
          flashHighlight(proposal.changes.flatMap((c) => (c.type === "delete" ? [] : [c.after.id])));
        },
        onError: (e) => {
          if (e instanceof ApiError && e.status === 409) {
            toast.error("提案のあとに予約が変更されています", { description: "もう一度 AI に依頼してください" });
            return;
          }
          const { title, details } = describeApiError(e);
          toast.error(title, { description: details.join(" / ") });
        },
      },
    );

  return (
    <div
      className={cn(
        "rounded-lg border border-ai/30 bg-ai-subtle/40 p-2.5 transition-shadow",
        previewing && "border-ai ring-2 ring-ai/20",
        state !== "pending" && "opacity-70",
      )}
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ai-foreground">
        <Sparkles className="size-3.5" />
        変更案（{lines.length}件）
        {state === "pending" && (
          <Button
            size="xs"
            variant="ghost"
            className="ml-auto h-6 px-1.5 text-[11px] font-normal"
            aria-pressed={previewing}
            onClick={() => setPreview(previewing ? null : itemId)}
          >
            {previewing ? <EyeOff /> : <Eye />}
            {previewing ? "プレビューを隠す" : "盤面でプレビュー"}
          </Button>
        )}
      </div>
      <ul className="space-y-1.5">
        {lines.map((l) => (
          <li key={l.key} className="flex items-start gap-1.5 text-xs">
            <span className={cn("shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold", KIND[l.kind].className)}>{KIND[l.kind].label}</span>
            <span className="min-w-0">
              <span className="font-semibold">{l.title} 様</span>
              <span className="tabular ml-1 text-muted-foreground">{l.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      {proposal.warnings.length > 0 && (
        <p className="mt-2 flex items-center gap-1 text-[11px] text-warning-foreground">
          <TriangleAlert className="size-3.5" />
          席の定員を超える予約があります（保存は可能）
        </p>
      )}

      <div className="mt-2.5 flex items-center gap-1.5">
        {state === "pending" ? (
          <>
            <Button size="xs" className="bg-ai text-white hover:bg-ai/90" onClick={apply} disabled={ops.isPending}>
              {ops.isPending ? <Loader2 className="animate-spin" /> : <Check />}
              適用
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setProposalState(itemId, "dismissed")} disabled={ops.isPending}>
              <X /> 却下
            </Button>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">{STATE_TEXT[state]}</span>
        )}
        {otherDate && (
          <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setDate(otherDate)}>
            <CalendarDays />
            {Number(otherDate.slice(5, 7))}/{Number(otherDate.slice(8, 10))} を表示
          </Button>
        )}
      </div>
    </div>
  );
}

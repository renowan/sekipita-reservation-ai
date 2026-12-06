import type { ReservationStatus } from "@sekipita/shared";
import { Cake, Link2, Sparkles, StickyNote, TriangleAlert } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { STATUS_BLOCK_CLASS, STATUS_LABEL } from "@/lib/design/status";

export type BlockMarker = "anniversary" | "allergy" | "note" | "group";

const MARKER_ICON = {
  anniversary: { Icon: Cake, label: "記念日" },
  allergy: { Icon: TriangleAlert, label: "アレルギー" },
  note: { Icon: StickyNote, label: "備考あり" },
  group: { Icon: Link2, label: "結合予約" },
} as const;

export type ReservationBlockProps = {
  guestName: string;
  partySize: number;
  status: ReservationStatus;
  timeLabel?: string;
  markers?: BlockMarker[];
  createdByAi?: boolean;
  /** 検証結果: conflict=重複・営業時間外（保存不可） / warning=定員超過（警告のみ） */
  validation?: "conflict" | "warning" | null;
  selected?: boolean;
  /** ドラッグ中のゴースト表示 */
  ghost?: boolean;
  /** AI 適用直後のハイライト演出 */
  aiHighlight?: boolean;
  /** AI の提案プレビュー（add=追加・変更後の位置 / remove=削除される予約） */
  proposal?: "add" | "remove";
} & Omit<ComponentProps<"div">, "children">;

/**
 * 予約ブロックの見た目だけを担う表示コンポーネント。
 * 位置・サイズ・ドラッグは呼び出し側（グリッド）が style/handler で与える。
 */
export function ReservationBlock({
  guestName,
  partySize,
  status,
  timeLabel,
  markers = [],
  createdByAi,
  validation,
  selected,
  ghost,
  aiHighlight,
  proposal,
  className,
  ...props
}: ReservationBlockProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${guestName} ${partySize}名 ${STATUS_LABEL[status]}${timeLabel ? ` ${timeLabel}` : ""}`}
      aria-pressed={selected}
      className={cn(
        "relative flex h-full min-w-0 flex-col justify-center gap-0.5 overflow-hidden rounded-md border px-1.5 py-1 text-xs leading-tight select-none",
        "transition-shadow duration-(--duration-fast) focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        STATUS_BLOCK_CLASS[status],
        validation === "conflict" && "border-2 border-dashed border-conflict-border bg-conflict text-conflict-foreground",
        validation === "warning" && "ring-2 ring-warning-border",
        selected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
        ghost && "z-(--z-drag) shadow-lg",
        aiHighlight && "animate-ai-highlight",
        proposal === "add" && "border-2 border-dashed border-ai bg-ai-subtle/90 text-ai-foreground shadow-md",
        proposal === "remove" && "border-2 border-dashed border-destructive bg-destructive/10 text-destructive",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-1">
        {createdByAi && <Sparkles aria-label="AIが作成" className="size-3 shrink-0 text-ai" />}
        <span className={cn("truncate font-semibold", (status === "cancelled" || proposal === "remove") && "line-through")}>{guestName}</span>
        <span className="tabular shrink-0 opacity-80">{partySize}名</span>
      </div>
      {(timeLabel || markers.length > 0) && (
        <div className="flex min-w-0 items-center gap-1 opacity-80">
          {timeLabel && <span className="tabular truncate text-[10px]">{timeLabel}</span>}
          {markers.map((m) => {
            const { Icon, label } = MARKER_ICON[m];
            return <Icon key={m} aria-label={label} className="size-3 shrink-0" />;
          })}
        </div>
      )}
    </div>
  );
}

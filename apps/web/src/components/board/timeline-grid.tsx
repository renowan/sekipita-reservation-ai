"use client";

import { detectMarkers, fromMinutes, isBlockingIssue, SLOT_MINUTES, type Reservation, type RestaurantTable, type ValidationIssue } from "@sekipita/shared";
import { Plus, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { describeApiError, ISSUE_TEXT } from "@/lib/api/errors";
import { useReservationOps } from "@/lib/api/queries";
import { selectionKey } from "@/lib/board/bulk";
import { useBlockDrag, type DragPreview } from "@/lib/board/use-block-drag";
import { useNotifyDone } from "@/lib/board/use-undo";
import { matchesSearch } from "@/lib/board/use-board-data";
import { GRID_DENSITY, gridCssVars } from "@/lib/design/grid";
import { STATUS_LABEL } from "@/lib/design/status";
import { useAiChatStore } from "@/lib/store/ai-chat";
import { useBoardStore } from "@/lib/store/board";
import { buildTimeScale, type TimeScale } from "@/lib/timeline/scale";
import { cn } from "@/lib/utils";
import { ReservationBlock } from "./reservation-block";

const AREA_LABEL: Record<RestaurantTable["area"], string> = {
  window: "窓際",
  center: "センター",
  private: "個室",
  counter: "カウンター",
};


type Props = {
  tables: RestaurantTable[];
  /** 表示する予約（ステータスで絞り込み済み） */
  reservations: Reservation[];
  /** ドラッグ時の検証に使うその日の全予約 */
  allReservations: Reservation[];
  issues: Map<string, ValidationIssue[]>;
  search: string;
  nowMinutes: number | null;
  isLoading: boolean;
};

export function TimelineGrid({ tables, reservations, allReservations, issues, search, nowMinutes, isLoading }: Props) {
  const period = useBoardStore((s) => s.period);
  const metrics = GRID_DENSITY.compact;
  const scale = useMemo(() => buildTimeScale(period, metrics), [period, metrics]);
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<{ tableId: string; start: number } | null>(null);
  const openCreate = useBoardStore((s) => s.openCreate);
  const openEdit = useBoardStore((s) => s.openEdit);
  const selection = useBoardStore((s) => s.selection);
  const toggleSelection = useBoardStore((s) => s.toggleSelection);
  const selectedKeys = useMemo(() => new Set(selection), [selection]);
  const date = useBoardStore((s) => s.date);
  const highlightIds = useBoardStore((s) => s.highlightIds);
  const highlighted = useMemo(() => new Set(highlightIds), [highlightIds]);
  const proposal = useProposalPreview(date);

  const ops = useReservationOps();
  const notifyDone = useNotifyDone();

  const commit = (r: Reservation, p: DragPreview) => {
    const verb = p.mode === "resize" ? "時間を変更" : "移動";
    if (p.blocking.length) {
      toast.error(`${verb}できません`, { description: [...new Set(p.blocking.map((i) => ISSUE_TEXT[i.kind]))].join(" / ") });
      return;
    }
    const { startTime = r.startTime, endTime = r.endTime, tableId = r.tableId } = p.patch;
    const where = `${startTime}–${endTime}${tableId !== r.tableId ? `・${tableId}` : ""}`;
    ops.mutate(
      { operations: [{ type: "update", id: r.id, expectedVersion: r.version, patch: p.patch }], label: `${r.guestName} 様を ${where} に${verb}` },
      {
        onSuccess: (res) => notifyDone(`${verb}しました`, res, `${r.guestName} 様 → ${where}`),
        onError: (e) => {
          const { title, details } = describeApiError(e);
          toast.error(title, { description: details.join(" / ") });
        },
      },
    );
  };

  const drag = useBlockDrag({
    scale,
    rowHeight: metrics.rowHeight,
    slotWidth: metrics.slotWidth,
    tables,
    reservations: allReservations,
    onCommit: commit,
  });
  const preview = drag.preview;
  const movingIds = new Set([...(preview?.touched.map((t) => t.id) ?? []), ...proposal.replaced]);
  const previewState = preview?.blocking.length ? "conflict" : preview?.warnings.length ? "warning" : null;

  // 空きマスの判定は行内の x 座標から（予約ブロック上のイベントは stopPropagation で除外）
  const cellAt = (e: MouseEvent<HTMLDivElement>) => scale.slotAt(e.clientX - e.currentTarget.getBoundingClientRect().left);

  const byTable = useMemo(() => {
    const map = new Map<string, Reservation[]>();
    for (const r of reservations) {
      if (!scale.isVisible(r.startTime, r.endTime)) continue;
      map.set(r.tableId, [...(map.get(r.tableId) ?? []), r]);
    }
    return map;
  }, [reservations, scale]);

  const nowX =
    nowMinutes !== null && scale.segments.some((s) => nowMinutes >= s.start && nowMinutes <= s.end)
      ? scale.toX(nowMinutes)
      : null;

  // 今日を開いたとき・時間帯を切り替えたときは、現在時刻が左寄り1/4に来るようにスクロール
  const scroller = useRef<HTMLDivElement>(null);
  const nowXRef = useRef(nowX);
  useEffect(() => {
    nowXRef.current = nowX;
  });
  const showsNow = nowX !== null;
  useEffect(() => {
    const el = scroller.current;
    if (!el || isLoading || !showsNow || nowXRef.current === null) return;
    const visible = el.clientWidth - metrics.tableColumnWidth;
    el.scrollTo({ left: Math.max(0, nowXRef.current - visible / 4), behavior: "smooth" });
  }, [scale, isLoading, showsNow, metrics.tableColumnWidth]);

  // 提案プレビュー・適用直後のハイライトが画面外なら、そこまで横スクロール
  const focusKey = proposal.ghosts[0]?.key ?? highlightIds[0];
  useEffect(() => {
    if (!focusKey) return;
    const el = scroller.current?.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [focusKey]);

  const emptyMessage = isLoading
    ? null
    : allReservations.length === 0
      ? "この日の予約はまだありません。空きマスをクリックすると追加できます"
      : reservations.length === 0
        ? "絞り込み条件に一致する予約はありません"
        : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {proposal.ghosts.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-(--z-overlay) flex justify-center">
          <p className="flex items-center gap-1.5 rounded-full border border-ai/40 bg-background px-3 py-1.5 text-xs text-ai-foreground shadow-md">
            <Sparkles className="size-3.5 text-ai" />
            AIの提案をプレビュー中（未保存）— パネルで「適用」すると反映されます
          </p>
        </div>
      )}
      {emptyMessage && (
        <div className="pointer-events-none absolute inset-0 z-(--z-overlay) flex items-center justify-center p-6">
          <p className="rounded-full border bg-background px-4 py-2 text-sm text-muted-foreground shadow-sm">{emptyMessage}</p>
        </div>
      )}
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto pb-16" style={gridCssVars("compact")}>
        <div className="relative" style={{ width: `calc(var(--table-column-width) + ${scale.width}px)` }}>
          <TimeHeader scale={scale} />

          {isLoading
            ? Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="flex h-(--row-height) items-center gap-3 border-b px-3">
                  <Skeleton className="h-8 w-(--table-column-width)" />
                  <Skeleton className="h-8 flex-1" />
                </div>
              ))
            : tables.map((table) => (
                <div key={table.id} className="flex h-(--row-height) border-b">
                  <div className="sticky left-0 z-(--z-sticky) flex w-(--table-column-width) shrink-0 flex-col justify-center border-r bg-background px-3">
                    <span className="truncate text-sm font-semibold">{table.name}</span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      {table.capacity}名・{AREA_LABEL[table.area]}
                      {table.combinableWith.length > 0 && `・${table.combinableWith.join("/")}と結合可`}
                    </span>
                  </div>
                  <div
                    className="relative cursor-cell"
                    style={{ width: scale.width }}
                    onMouseMove={(e) => {
                      const start = cellAt(e);
                      setHoverCell((h) =>
                        start === null ? null : h?.tableId === table.id && h.start === start ? h : { tableId: table.id, start },
                      );
                    }}
                    onMouseLeave={() => setHoverCell(null)}
                    onClick={(e) => {
                      if (drag.shouldSuppressClick()) return;
                      const start = cellAt(e);
                      if (start !== null) openCreate({ tableId: table.id, startTime: fromMinutes(start) });
                    }}
                  >
                    <RowBackground scale={scale} />
                    {!preview && hoverCell?.tableId === table.id && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute inset-y-1 flex items-center justify-center rounded-md border border-dashed border-primary/40 bg-primary/5 text-primary"
                        style={{ left: scale.toX(hoverCell.start) + 1, width: scale.toX(hoverCell.start + SLOT_MINUTES) - scale.toX(hoverCell.start) - 2 }}
                      >
                        <Plus className="size-4" />
                      </div>
                    )}
                    {(byTable.get(table.id) ?? []).map((r) => {
                      const left = scale.toX(r.startTime);
                      const width = scale.toX(r.endTime) - left;
                      const rIssues = issues.get(r.id) ?? [];
                      const validation = rIssues.some(isBlockingIssue) ? "conflict" : rIssues.length ? "warning" : null;
                      const dimmed = Boolean(search) && !matchesSearch(r, search);
                      return (
                        <Tooltip key={r.id}>
                          <TooltipTrigger asChild>
                            <div
                              className={cn(
                                "group/block absolute inset-y-1 transition-opacity duration-(--duration-base)",
                                dimmed && "opacity-25",
                                movingIds.has(r.id) && "opacity-35",
                              )}
                              style={{ left: left + 2, width: Math.max(width - 4, 8) }}
                              data-focus-key={r.id}
                              onMouseEnter={() => r.groupId && setHoveredGroup(r.groupId)}
                              onMouseLeave={() => setHoveredGroup(null)}
                              onMouseMove={(e) => {
                                e.stopPropagation();
                                setHoverCell(null);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => drag.start(e, r, "move")}
                            >
                              <ReservationBlock
                                guestName={r.guestName}
                                partySize={r.partySize}
                                status={r.status}
                                markers={detectMarkers(r)}
                                createdByAi={r.createdBy === "ai"}
                                validation={validation}
                                selected={selectedKeys.has(selectionKey(r))}
                                aiHighlight={highlighted.has(r.id)}
                                onClick={(e) => {
                                  if (drag.shouldSuppressClick()) return;
                                  // ⌘/Ctrl/Shift+クリックで複数選択、通常クリックは編集
                                  if (e.metaKey || e.ctrlKey || e.shiftKey) toggleSelection(selectionKey(r));
                                  else openEdit(r.id);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === " ") {
                                    e.preventDefault();
                                    toggleSelection(selectionKey(r));
                                  } else if (e.key === "Enter") {
                                    e.preventDefault();
                                    openEdit(r.id);
                                  } else if (e.altKey && drag.nudge(r, e.key, e.shiftKey)) {
                                    e.preventDefault();
                                  }
                                }}
                                aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Alt+Shift+ArrowLeft Alt+Shift+ArrowRight"
                                className={cn(
                                  r.status === "cancelled" ? "cursor-pointer" : "cursor-grab touch-none",
                                  hoveredGroup && r.groupId === hoveredGroup && !selectedKeys.has(r.groupId) && "ring-2 ring-primary/60",
                                )}
                              />
                              {r.status !== "cancelled" && (
                                <div
                                  aria-hidden
                                  title="ドラッグで終了時刻を変更"
                                  className="absolute inset-y-0 -right-1 z-[1] w-2.5 cursor-ew-resize touch-none after:absolute after:inset-y-2 after:right-1 after:w-0.5 after:rounded-full after:bg-foreground/0 group-hover/block:after:bg-foreground/30"
                                  onPointerDown={(e) => drag.start(e, r, "resize")}
                                />
                              )}
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className={cn("max-w-64", preview && "hidden")}>
                            <div className="space-y-0.5 text-xs">
                              <div className="font-semibold">
                                {r.guestName}（{r.partySize}名）{STATUS_LABEL[r.status]}
                              </div>
                              <div className="tabular">
                                {r.startTime}–{r.endTime}・{r.tableId}
                                {r.groupId && "（結合予約）"}
                              </div>
                              {r.notes && <div>{r.notes}</div>}
                              {rIssues.map((i, idx) => (
                                <div key={idx} className="font-semibold">
                                  ⚠ {ISSUE_TEXT[i.kind]}
                                </div>
                              ))}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                    {proposal.ghosts
                      .filter((g) => g.r.tableId === table.id && scale.isVisible(g.r.startTime, g.r.endTime))
                      .map(({ key, kind, r: g }) => {
                        const left = scale.toX(g.startTime);
                        const width = scale.toX(g.endTime) - left;
                        return (
                          <div
                            key={key}
                            data-focus-key={key}
                            className="pointer-events-none absolute inset-y-1 z-[2]"
                            style={{ left: left + 2, width: Math.max(width - 4, 8) }}
                          >
                            <ReservationBlock
                              aria-label={`AIの提案（${kind === "add" ? "追加・変更後" : "削除"}）: ${g.guestName} ${g.partySize}名 ${g.startTime}–${g.endTime}`}
                              tabIndex={-1}
                              proposal={kind}
                              createdByAi={kind === "add"}
                              guestName={g.guestName}
                              partySize={g.partySize}
                              status={g.status}
                              timeLabel={`${g.startTime}–${g.endTime}`}
                            />
                          </div>
                        );
                      })}
                    {preview?.touched
                      .filter((t) => t.tableId === table.id)
                      .map((t) => {
                        const left = scale.toX(t.startTime);
                        const width = scale.toX(t.endTime) - left;
                        return (
                          <div key={`ghost-${t.id}`} className="pointer-events-none absolute inset-y-1" style={{ left: left + 2, width: Math.max(width - 4, 8) }}>
                            <ReservationBlock
                              aria-hidden
                              tabIndex={-1}
                              ghost
                              guestName={t.guestName}
                              partySize={t.partySize}
                              status={t.status}
                              timeLabel={`${t.startTime}–${t.endTime}`}
                              validation={previewState}
                            />
                          </div>
                        );
                      })}
                  </div>
                </div>
              ))}

          {nowX !== null && !isLoading && (
            <div
              aria-hidden
              className="pointer-events-none absolute top-0 bottom-0 z-[5] w-0.5 bg-now-line"
              style={{ left: `calc(var(--table-column-width) + ${nowX}px)` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

type ProposalGhost = { key: string; kind: "add" | "remove"; r: Reservation };

/**
 * 盤面にプレビュー中の AI 提案（表示中の日付の分だけ）。
 * 追加・変更後の位置は AI 色の点線、削除は赤の点線で重ね、変更・削除される元の予約は薄くする。
 */
function useProposalPreview(date: string) {
  const changes = useAiChatStore((s) => {
    const item = s.items.find((i) => i.id === s.previewId);
    return item?.role === "assistant" && item.proposalState === "pending" ? item.proposal?.changes : undefined;
  });
  return useMemo(() => {
    const ghosts: ProposalGhost[] = [];
    const replaced: string[] = [];
    for (const c of changes ?? []) {
      if (c.type !== "create" && c.before.reservationDate === date) replaced.push(c.before.id);
      if (c.type === "delete") {
        if (c.before.reservationDate === date) ghosts.push({ key: `proposal-del-${c.before.id}`, kind: "remove", r: c.before });
      } else if (c.after.reservationDate === date) {
        ghosts.push({ key: `proposal-${c.after.id}`, kind: "add", r: c.after });
      }
    }
    return { ghosts, replaced };
  }, [changes, date]);
}

function TimeHeader({ scale }: { scale: TimeScale }) {
  return (
    <div className="sticky top-0 z-(--z-overlay) flex h-(--grid-header-height) border-b bg-muted">
      <div className="sticky left-0 z-[1] flex w-(--table-column-width) shrink-0 items-center border-r bg-muted px-3 text-xs font-semibold">
        席
      </div>
      <div className="relative" style={{ width: scale.width }}>
        {scale.bands.map((b) => (
          <div key={b.x} aria-hidden className="absolute inset-y-0 bg-break-band" style={{ left: b.x, width: b.width }} />
        ))}
        {scale.labels.map((l) => (
          <span
            key={l.time}
            className={cn(
              "tabular absolute top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground",
              l.align === "start" && "pl-1",
              l.align === "center" && "-translate-x-1/2",
              l.align === "end" && "-translate-x-full pr-1",
            )}
            style={{ left: l.x }}
          >
            {l.time}
          </span>
        ))}
      </div>
    </div>
  );
}

function RowBackground({ scale }: { scale: TimeScale }) {
  return (
    <>
      {scale.segments.map((s) => (
        <div
          key={s.start}
          aria-hidden
          className="absolute inset-y-0 bg-[linear-gradient(90deg,var(--grid-line)_1px,transparent_1px)] bg-size-[var(--slot-width)_100%]"
          style={{ left: s.x, width: s.width }}
        />
      ))}
      {scale.bands.map((b) => (
        <div
          key={b.x}
          aria-hidden
          title="休憩時間（予約不可）"
          className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,var(--break-band)_0_4px,transparent_4px_8px)]"
          style={{ left: b.x, width: b.width }}
        />
      ))}
    </>
  );
}

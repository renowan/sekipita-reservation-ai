"use client";

import { detectMarkers, fromMinutes, isBlockingIssue, SLOT_MINUTES, type Reservation, type RestaurantTable, type ValidationIssue } from "@sekipita/shared";
import { Plus } from "lucide-react";
import { useMemo, useState, type MouseEvent } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ISSUE_TEXT } from "@/lib/api/errors";
import { matchesSearch } from "@/lib/board/use-board-data";
import { GRID_DENSITY, gridCssVars } from "@/lib/design/grid";
import { STATUS_LABEL } from "@/lib/design/status";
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
  reservations: Reservation[];
  issues: Map<string, ValidationIssue[]>;
  search: string;
  nowMinutes: number | null;
  isLoading: boolean;
};

export function TimelineGrid({ tables, reservations, issues, search, nowMinutes, isLoading }: Props) {
  const period = useBoardStore((s) => s.period);
  const metrics = GRID_DENSITY.compact;
  const scale = useMemo(() => buildTimeScale(period, metrics), [period, metrics]);
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<{ tableId: string; start: number } | null>(null);
  const openCreate = useBoardStore((s) => s.openCreate);
  const openEdit = useBoardStore((s) => s.openEdit);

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

  return (
    <div className="relative min-h-0 flex-1 overflow-auto" style={gridCssVars("compact")}>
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
                    const start = cellAt(e);
                    if (start !== null) openCreate({ tableId: table.id, startTime: fromMinutes(start) });
                  }}
                >
                  <RowBackground scale={scale} />
                  {hoverCell?.tableId === table.id && (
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
                              "absolute inset-y-1 transition-opacity duration-(--duration-base)",
                              dimmed && "opacity-25",
                            )}
                            style={{ left: left + 2, width: Math.max(width - 4, 8) }}
                            onMouseEnter={() => r.groupId && setHoveredGroup(r.groupId)}
                            onMouseLeave={() => setHoveredGroup(null)}
                            onMouseMove={(e) => {
                              e.stopPropagation();
                              setHoverCell(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ReservationBlock
                              guestName={r.guestName}
                              partySize={r.partySize}
                              status={r.status}
                              markers={detectMarkers(r)}
                              createdByAi={r.createdBy === "ai"}
                              validation={validation}
                              onClick={() => openEdit(r.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  openEdit(r.id);
                                }
                              }}
                              className={cn("cursor-pointer", hoveredGroup && r.groupId === hoveredGroup && "ring-2 ring-primary/60")}
                            />
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-64">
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
  );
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

"use client";

import { detectMarkers, toBookings, toMinutes, type Booking, type DaySummary, type Reservation } from "@sekipita/shared";
import { Cake, Check, Link2, Pencil, StickyNote, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeApiError } from "@/lib/api/errors";
import { useReservationOps } from "@/lib/api/queries";
import { useNotifyDone } from "@/lib/board/use-undo";
import { matchesSearch } from "@/lib/board/use-board-data";
import { useBoardStore } from "@/lib/store/board";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";

const SECTIONS = [
  { id: "lunch", title: "ランチ 11:30–15:00" },
  { id: "dinner", title: "ディナー 17:00–23:00" },
] as const;

const MARKER_ICON = { anniversary: Cake, allergy: TriangleAlert, note: StickyNote, group: Link2 } as const;

type Props = {
  reservations: Reservation[];
  summary: DaySummary;
  search: string;
  nowMinutes: number | null;
  tableCount: number;
};

export function ReservationList({ reservations, summary, search, nowMinutes, tableCount }: Props) {
  const { period, openEdit, selection, toggleSelection, setSelection } = useBoardStore();
  const selected = new Set(selection);
  const update = useReservationOps();
  const notifyDone = useNotifyDone();
  const bookings = toBookings(reservations.filter((r) => matchesSearch(r, search)));
  const nextKeys = new Set(summary.next?.bookings.map((b) => b.key));
  const sections = SECTIONS.filter((s) => period === "all" || s.id === period);
  const shownKeys = bookings.filter((b) => sections.some((s) => s.id === b.period)).map((b) => b.key);
  const allChecked = shownKeys.length > 0 && shownKeys.every((k) => selected.has(k));
  const someChecked = shownKeys.some((k) => selected.has(k));

  const markSeated = (b: Booking) => {
    const head = b.reservations[0]!;
    update.mutate(
      {
        operations: [{ type: "update", id: head.id, expectedVersion: head.version, patch: { status: "seated" } }],
        label: `${b.guestName} 様を来店済に変更`,
      },
      {
        onSuccess: (res) => notifyDone(`${b.guestName} 様を来店済にしました`, res),
        onError: (e) => {
          const { title, details } = describeApiError(e);
          toast.error(title, { description: details.join(" / ") });
        },
      },
    );
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto pb-16">
      <OccupancyBars summary={summary} tableCount={tableCount} />
      <Table className="min-w-[860px]">
        <TableHeader className="sticky top-0 z-(--z-sticky) bg-background">
          <TableRow>
            <TableHead className="w-10 pl-4">
              <Checkbox
                aria-label="表示中の予約をすべて選択"
                checked={allChecked ? true : someChecked ? "indeterminate" : false}
                onCheckedChange={(v) =>
                  setSelection(v === true ? [...new Set([...selection, ...shownKeys])] : selection.filter((k) => !shownKeys.includes(k)))
                }
              />
            </TableHead>
            <TableHead className="w-32">時刻</TableHead>
            <TableHead className="w-20">席</TableHead>
            <TableHead>顧客名</TableHead>
            <TableHead className="w-14 text-right">人数</TableHead>
            <TableHead className="w-24">ステータス</TableHead>
            <TableHead>備考</TableHead>
            <TableHead className="w-40 pr-4 text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        {sections.map((section) => {
          const rows = bookings.filter((b) => b.period === section.id);
          const active = rows.filter((b) => b.status !== "cancelled");
          return (
            <TableBody key={section.id}>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableCell colSpan={8} className="pl-4 text-xs font-semibold">
                  {section.title}
                  <span className="ml-2 font-normal text-muted-foreground">
                    {active.length}件・{active.reduce((n, b) => n + b.partySize, 0)}名
                  </span>
                </TableCell>
              </TableRow>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="py-6 text-center text-sm text-muted-foreground">
                    {search ? "検索条件に一致する予約はありません" : "予約はありません"}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((b) => {
                const done = nowMinutes !== null && toMinutes(b.endTime) <= nowMinutes;
                const isNext = nextKeys.has(b.key);
                const markers = detectMarkers(b.reservations[0]!);
                const canSeat = b.status === "confirmed" || b.status === "tentative";
                return (
                  <TableRow
                    key={b.key}
                    data-state={selected.has(b.key) ? "selected" : undefined}
                    className={cn(isNext && "bg-status-confirmed/60", done && "text-muted-foreground")}
                  >
                    <TableCell className="pl-4">
                      <Checkbox
                        aria-label={`${b.guestName} 様を選択`}
                        checked={selected.has(b.key)}
                        onCheckedChange={() => toggleSelection(b.key)}
                      />
                    </TableCell>
                    <TableCell className="tabular whitespace-nowrap">
                      {b.startTime}–{b.endTime}
                      {isNext && (
                        <span className="ml-1.5 rounded border border-primary/40 px-1 text-[10px] font-bold text-primary">次</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{b.tableIds.join("+")}</TableCell>
                    <TableCell className="font-semibold">{b.guestName}</TableCell>
                    <TableCell className="tabular text-right">{b.partySize}名</TableCell>
                    <TableCell>
                      <StatusBadge status={b.status} />
                    </TableCell>
                    <TableCell className="max-w-72 text-xs">
                      <span className="flex items-center gap-1.5">
                        {markers.map((m) => {
                          const Icon = MARKER_ICON[m];
                          return <Icon key={m} aria-hidden className="size-3.5 shrink-0" />;
                        })}
                        <span className="truncate">{b.notes || "—"}</span>
                      </span>
                    </TableCell>
                    <TableCell className="space-x-1 pr-4 text-right whitespace-nowrap">
                      {canSeat && (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => markSeated(b)}
                          disabled={update.isPending}
                          aria-label={`${b.guestName} 様を来店済にする`}
                        >
                          <Check /> 来店済
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => openEdit(b.reservations[0]!.id)}
                        aria-label={`${b.guestName} 様の予約を編集`}
                      >
                        <Pencil /> 編集
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          );
        })}
      </Table>
    </div>
  );
}

/** 30分ごとの利用卓数（混雑グラフ） */
function OccupancyBars({ summary, tableCount }: { summary: DaySummary; tableCount: number }) {
  const period = useBoardStore((s) => s.period);
  const slots = summary.occupancy.filter((o) => {
    const m = toMinutes(o.time);
    if (period === "lunch") return m < 15 * 60;
    if (period === "dinner") return m >= 17 * 60;
    return true;
  });
  const peak = summary.peak?.tables ?? 0;
  return (
    <figure className="flex items-end gap-3 border-b px-4 py-3">
      <figcaption className="text-xs text-muted-foreground">
        混雑状況
        <br />
        <span className="tabular">30分ごとの利用卓数</span>
      </figcaption>
      <div className="flex h-12 items-end gap-0.5" role="img" aria-label={summary.peak ? `ピークは${summary.peak.start}から${summary.peak.end}、${peak}卓` : "予約なし"}>
        {slots.map((o) => (
          <div key={o.time} className="group relative flex w-3 flex-col items-center">
            <div
              className={cn("w-full rounded-t-sm", o.tables > 0 && o.tables === peak ? "bg-primary" : "bg-primary/30")}
              style={{ height: Math.max(2, (o.tables / Math.max(tableCount, 1)) * 40) }}
              title={`${o.time} ${o.tables}卓`}
            />
          </div>
        ))}
      </div>
      <div className="tabular text-[11px] text-muted-foreground">
        {slots[0]?.time}–{slots.at(-1) ? `${slots.at(-1)!.time}台` : ""}
      </div>
    </figure>
  );
}

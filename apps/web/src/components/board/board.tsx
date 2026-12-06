"use client";

import { todayInStore } from "@sekipita/shared";
import { Loader2 } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBoardData } from "@/lib/board/use-board-data";
import { useUndoShortcut } from "@/lib/board/use-undo";
import { useBoardStore, type BoardView } from "@/lib/store/board";
import { AiPanel } from "./ai-panel";
import { BoardHeader } from "./board-header";
import { BulkActionBar } from "./bulk-action-bar";
import { ReservationEditor } from "./reservation-editor";
import { ReservationList } from "./reservation-list";
import { SummaryBar } from "./summary-bar";
import { TimelineGrid } from "./timeline-grid";

export function Board() {
  const date = useBoardStore((s) => s.date);
  const setDate = useBoardStore((s) => s.setDate);
  const view = useBoardStore((s) => s.view);
  const setView = useBoardStore((s) => s.setView);
  const data = useBoardData();
  useUndoShortcut();

  // 「今日」はクライアントで決める（プリレンダー時刻を使わない）
  useEffect(() => {
    if (!date) setDate(todayInStore());
  }, [date, setDate]);

  // 狭い画面ではグリッドを広く使うため、AI パネルを畳んだ状態で始める
  const setAiPanelOpen = useBoardStore((s) => s.setAiPanelOpen);
  useEffect(() => {
    if (window.matchMedia("(max-width: 1279px)").matches) setAiPanelOpen(false);
  }, [setAiPanelOpen]);

  return (
    <div className="flex h-dvh min-h-0 flex-col bg-muted/40">
      <BoardHeader isToday={data.isToday} />
      <div className="flex min-h-0 flex-1 gap-3 p-3">
        <section aria-label="予約ボード" className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card">
          <div className="border-b bg-muted/30 p-2.5">
            <SummaryBar summary={data.summary} tableCount={data.tables.length} nowMinutes={data.nowMinutes} />
          </div>
          <div className="flex flex-wrap items-center gap-3 border-b px-3 py-1.5">
            <Tabs value={view} onValueChange={(v) => setView(v as BoardView)}>
              <TabsList>
                <TabsTrigger value="timeline">タイムライン</TabsTrigger>
                <TabsTrigger value="list">一覧</TabsTrigger>
              </TabsList>
            </Tabs>
            {view === "timeline" && <Legend />}
            {data.isFetching && !data.isLoading && (
              <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> 更新中
              </span>
            )}
          </div>

          {data.error ? (
            <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-sm">
              <p>予約データを読み込めませんでした。</p>
              <Button variant="outline" size="sm" onClick={() => data.refetch()}>
                再読み込み
              </Button>
            </div>
          ) : view === "timeline" ? (
            <TimelineGrid
              tables={data.tables}
              reservations={data.visible}
              allReservations={data.reservations}
              issues={data.issues}
              search={data.search}
              nowMinutes={data.nowMinutes}
              isLoading={data.isLoading}
            />
          ) : (
            <ReservationList
              reservations={data.visible}
              summary={data.summary}
              search={data.search}
              nowMinutes={data.nowMinutes}
              tableCount={data.tables.length}
            />
          )}
          <BulkActionBar tables={data.tables} reservations={data.reservations} />
        </section>
        <AiPanel />
      </div>
      <ReservationEditor tables={data.tables} reservations={data.reservations} />
    </div>
  );
}

function Legend() {
  const items = [
    { label: "確定", className: "border-[1.5px] border-status-confirmed-border bg-status-confirmed" },
    { label: "仮予約", className: "border-[1.5px] border-dashed border-status-tentative-border bg-status-tentative" },
    { label: "来店済", className: "border border-status-seated-border bg-status-seated" },
    { label: "検証エラー", className: "border-2 border-dashed border-conflict-border bg-conflict" },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground" aria-label="凡例">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1">
          <span aria-hidden className={`h-2.5 w-4 rounded-sm ${i.className}`} />
          {i.label}
        </li>
      ))}
      <li className="flex items-center gap-1">
        <span aria-hidden className="h-3 w-0.5 bg-now-line" />
        現在時刻
      </li>
      <li className="hidden xl:block">⌘/Shift+クリックで複数選択</li>
    </ul>
  );
}

"use client";

import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { CalendarDays, ChevronLeft, ChevronRight, Info, Keyboard, LogOut, MoreHorizontal, Plus, RotateCcw, Search, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useLogout, useResetDemo } from "@/lib/api/queries";
import { useUndo } from "@/lib/board/use-undo";
import { useBoardStore, type StatusFilter } from "@/lib/store/board";
import type { PeriodFilter } from "@/lib/timeline/scale";
import { ShortcutsDialog } from "./shortcuts-dialog";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "active", label: "キャンセル以外" },
  { value: "all", label: "すべて" },
  { value: "confirmed", label: "確定のみ" },
  { value: "tentative", label: "仮予約のみ" },
  { value: "seated", label: "来店済のみ" },
  { value: "cancelled", label: "キャンセルのみ" },
];

export function BoardHeader({ isToday }: { isToday: boolean }) {
  const { date, period, statusFilter, search, setDate, shiftDate, goToday, setPeriod, setStatusFilter, setSearch, openCreate } =
    useBoardStore();
  const reset = useResetDemo();
  const { undo, latest, isPending: undoing } = useUndo();
  const logout = useLogout();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const day = date ? parseISO(date) : undefined;

  // 単キーのショートカット（入力中・ダイアログ表示中は無効）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu], [role=listbox]")) return;
      if (useBoardStore.getState().editor || document.querySelector("[role=dialog]")) return;
      const actions: Record<string, () => void> = {
        "[": () => shiftDate(-1),
        "]": () => shiftDate(1),
        t: goToday,
        n: () => openCreate(),
        "?": () => setShortcutsOpen(true),
      };
      const action = actions[e.key.toLowerCase()];
      if (!action || !date) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [date, shiftDate, goToday, openCreate]);

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-background px-5 py-2.5">
      <h1 className="text-lg font-bold tracking-wide">SekiPita</h1>

      <nav aria-label="日付" className="flex items-center gap-1">
        <Button variant="outline" size="icon-sm" aria-label="前日" onClick={() => shiftDate(-1)}>
          <ChevronLeft />
        </Button>
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="tabular min-w-36 font-semibold">
              <CalendarDays />
              {day ? format(day, "M月d日（E）", { locale: ja }) : "—"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              locale={ja}
              selected={day}
              onSelect={(d) => {
                if (!d) return;
                setDate(format(d, "yyyy-MM-dd"));
                setCalendarOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <Button variant="outline" size="icon-sm" aria-label="翌日" onClick={() => shiftDate(1)}>
          <ChevronRight />
        </Button>
        <Button variant={isToday ? "secondary" : "outline"} size="sm" onClick={goToday} disabled={isToday}>
          今日
        </Button>
      </nav>

      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={period}
        onValueChange={(v) => v && setPeriod(v as PeriodFilter)}
        aria-label="時間帯"
      >
        <ToggleGroupItem value="all">すべて</ToggleGroupItem>
        <ToggleGroupItem value="lunch">ランチ</ToggleGroupItem>
        <ToggleGroupItem value="dinner">ディナー</ToggleGroupItem>
      </ToggleGroup>

      <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
        <SelectTrigger size="sm" className="w-36" aria-label="ステータス">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STATUS_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="relative min-w-40 flex-1 basis-40 sm:max-w-56">
        <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="顧客名・備考・席で検索"
          placeholder="顧客名・備考・席で検索"
          className="h-7 pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger asChild>
            {/* disabled なボタンにはツールチップが出ないので span で包む */}
            <span tabIndex={latest ? -1 : 0}>
              <Button variant="outline" size="sm" onClick={() => undo()} disabled={!latest || undoing} aria-keyshortcuts="Meta+Z Control+Z">
                <Undo2 />
                <span className="hidden xl:inline">元に戻す</span>
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {latest ? `${latest.label}（⌘Z / Ctrl+Z）` : "元に戻せる操作はありません"}
          </TooltipContent>
        </Tooltip>
        <Button size="sm" onClick={() => openCreate()} disabled={!date}>
          <Plus />
          予約を追加
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="その他のメニュー">
              {reset.isPending ? <RotateCcw className="animate-spin" /> : <MoreHorizontal />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-52">
            <DropdownMenuItem onSelect={() => setShortcutsOpen(true)}>
              <Keyboard /> キーボードショートカット
              <DropdownMenuShortcut>?</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/about">
                <Info /> 技術スタック・設計
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={reset.isPending} onSelect={() => reset.mutate(undefined, { onSuccess: goToday })}>
              <RotateCcw /> デモデータをリセット
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => logout.mutate()}>
              <LogOut /> ログアウト
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </header>
  );
}

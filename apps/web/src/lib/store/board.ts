"use client";

import { addDays, todayInStore, type ReservationStatus } from "@sekipita/shared";
import { create } from "zustand";
import type { PeriodFilter } from "../timeline/scale";

export type StatusFilter = "active" | "all" | ReservationStatus;
export type BoardView = "timeline" | "list";

/** 予約エディタ（ドロワー）の状態 */
export type EditorState =
  | { mode: "create"; defaults: { tableId?: string; reservationDate: string; startTime?: string } }
  | { mode: "edit"; reservationId: string }
  | null;

type BoardState = {
  /** 表示中の日付。マウント時に店舗の「今日」を入れる（プリレンダー時に時刻を読まないため） */
  date: string;
  period: PeriodFilter;
  statusFilter: StatusFilter;
  search: string;
  view: BoardView;
  aiPanelOpen: boolean;
  editor: EditorState;
  /** 選択中の予約（selectionKey = 結合予約は groupId、それ以外は id） */
  selection: string[];
  /** AI の提案を適用した直後にハイライトする予約 */
  highlightIds: string[];
  setDate: (date: string) => void;
  shiftDate: (days: number) => void;
  goToday: () => void;
  setPeriod: (p: PeriodFilter) => void;
  setStatusFilter: (s: StatusFilter) => void;
  setSearch: (q: string) => void;
  setView: (v: BoardView) => void;
  toggleAiPanel: () => void;
  setAiPanelOpen: (open: boolean) => void;
  openCreate: (defaults?: { tableId?: string; startTime?: string; reservationDate?: string }) => void;
  openEdit: (reservationId: string) => void;
  closeEditor: () => void;
  toggleSelection: (key: string) => void;
  setSelection: (keys: string[]) => void;
  clearSelection: () => void;
  flashHighlight: (ids: string[]) => void;
};

const HIGHLIGHT_MS = 2400;
let highlightTimer: ReturnType<typeof setTimeout> | undefined;

export const useBoardStore = create<BoardState>((set) => ({
  date: "",
  period: "all",
  statusFilter: "active",
  search: "",
  view: "timeline",
  aiPanelOpen: true,
  editor: null,
  selection: [],
  highlightIds: [],
  // 日付を変えたら選択は解除（別の日の予約をまとめて操作しないように）
  setDate: (date) => set((s) => (s.date === date ? {} : { date, selection: [] })),
  shiftDate: (days) => set((s) => ({ date: addDays(s.date, days), selection: [] })),
  goToday: () => set((s) => (s.date === todayInStore() ? {} : { date: todayInStore(), selection: [] })),
  setPeriod: (period) => set({ period }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setSearch: (search) => set({ search }),
  setView: (view) => set({ view }),
  toggleAiPanel: () => set((s) => ({ aiPanelOpen: !s.aiPanelOpen })),
  setAiPanelOpen: (aiPanelOpen) => set({ aiPanelOpen }),
  openCreate: (defaults = {}) =>
    set((s) => ({ editor: { mode: "create", defaults: { reservationDate: s.date, ...defaults } } })),
  openEdit: (reservationId) => set({ editor: { mode: "edit", reservationId } }),
  closeEditor: () => set({ editor: null }),
  toggleSelection: (key) =>
    set((s) => ({ selection: s.selection.includes(key) ? s.selection.filter((k) => k !== key) : [...s.selection, key] })),
  setSelection: (selection) => set({ selection }),
  clearSelection: () => set({ selection: [] }),
  flashHighlight: (highlightIds) => {
    clearTimeout(highlightTimer);
    set({ highlightIds });
    highlightTimer = setTimeout(() => set({ highlightIds: [] }), HIGHLIGHT_MS);
  },
}));

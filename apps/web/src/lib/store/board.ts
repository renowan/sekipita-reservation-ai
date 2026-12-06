"use client";

import { addDays, todayInStore, type ReservationStatus } from "@sekipita/shared";
import { create } from "zustand";
import type { PeriodFilter } from "../timeline/scale";

export type StatusFilter = "active" | "all" | ReservationStatus;
export type BoardView = "timeline" | "list";

type BoardState = {
  /** 表示中の日付。マウント時に店舗の「今日」を入れる（プリレンダー時に時刻を読まないため） */
  date: string;
  period: PeriodFilter;
  statusFilter: StatusFilter;
  search: string;
  view: BoardView;
  aiPanelOpen: boolean;
  setDate: (date: string) => void;
  shiftDate: (days: number) => void;
  goToday: () => void;
  setPeriod: (p: PeriodFilter) => void;
  setStatusFilter: (s: StatusFilter) => void;
  setSearch: (q: string) => void;
  setView: (v: BoardView) => void;
  toggleAiPanel: () => void;
};

export const useBoardStore = create<BoardState>((set) => ({
  date: "",
  period: "all",
  statusFilter: "active",
  search: "",
  view: "timeline",
  aiPanelOpen: true,
  setDate: (date) => set({ date }),
  shiftDate: (days) => set((s) => ({ date: addDays(s.date, days) })),
  goToday: () => set({ date: todayInStore() }),
  setPeriod: (period) => set({ period }),
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  setSearch: (search) => set({ search }),
  setView: (view) => set({ view }),
  toggleAiPanel: () => set((s) => ({ aiPanelOpen: !s.aiPanelOpen })),
}));

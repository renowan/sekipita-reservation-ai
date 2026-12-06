"use client";

import type { ReservationOperation } from "@sekipita/shared";
import { create } from "zustand";

export type HistoryEntry = {
  id: string;
  /** 「伊藤 様を 19:30–21:30 に移動」のような説明 */
  label: string;
  /** この変更を打ち消す操作列 */
  undo: ReservationOperation[];
};

const LIMIT = 30;

type HistoryState = {
  entries: HistoryEntry[];
  push: (entry: Omit<HistoryEntry, "id">) => string;
  remove: (id: string) => void;
  clear: () => void;
};

/** Undo 履歴（新しいものが末尾）。ページを再読み込みすると消える */
export const useHistoryStore = create<HistoryState>((set) => ({
  entries: [],
  push: (entry) => {
    const id = crypto.randomUUID();
    set((s) => ({ entries: [...s.entries, { ...entry, id }].slice(-LIMIT) }));
    return id;
  },
  remove: (id) => set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })),
  clear: () => set({ entries: [] }),
}));

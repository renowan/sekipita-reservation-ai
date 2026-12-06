"use client";

import {
  nowMinutesInStore,
  summarizeDay,
  todayInStore,
  validateReservations,
  type Reservation,
  type ValidationIssue,
} from "@sekipita/shared";
import { useEffect, useMemo, useState } from "react";
import { useReservations, useTables } from "../api/queries";
import { useBoardStore, type StatusFilter } from "../store/board";

/** 店舗時刻の「今」（分）。1分ごとに更新 */
export function useNowMinutes() {
  const [now, setNow] = useState(() => ({ date: todayInStore(), minutes: nowMinutesInStore() }));
  useEffect(() => {
    const id = setInterval(() => setNow({ date: todayInStore(), minutes: nowMinutesInStore() }), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function matchesStatus(r: Reservation, f: StatusFilter) {
  if (f === "all") return true;
  if (f === "active") return r.status !== "cancelled";
  return r.status === f;
}

export function matchesSearch(r: Pick<Reservation, "guestName" | "notes" | "tableId">, q: string) {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [r.guestName, r.notes, r.tableId].some((v) => v.toLowerCase().includes(needle));
}

/**
 * ボード表示に必要なデータを1か所で組み立てる。
 * - サマリーは絞り込み前の全予約から（フィルタで数字が変わると混乱するため）
 * - 検証もステータスフィルタに関係なく全予約で行う
 */
export function useBoardData() {
  const date = useBoardStore((s) => s.date);
  const statusFilter = useBoardStore((s) => s.statusFilter);
  const search = useBoardStore((s) => s.search);
  const tablesQuery = useTables();
  const reservationsQuery = useReservations(date);
  const now = useNowMinutes();
  const isToday = date === now.date;

  const tables = useMemo(() => tablesQuery.data ?? [], [tablesQuery.data]);
  const reservations = useMemo(() => reservationsQuery.data ?? [], [reservationsQuery.data]);

  const derived = useMemo(() => {
    const issues = new Map<string, ValidationIssue[]>();
    for (const i of validateReservations(reservations, tables)) {
      issues.set(i.reservationId, [...(issues.get(i.reservationId) ?? []), i]);
    }
    return {
      visible: reservations.filter((r) => matchesStatus(r, statusFilter)),
      issues,
      summary: summarizeDay(reservations, isToday ? now.minutes : null),
    };
  }, [reservations, tables, statusFilter, isToday, now.minutes]);

  return {
    date,
    tables,
    reservations,
    search,
    ...derived,
    isToday,
    nowMinutes: isToday ? now.minutes : null,
    isLoading: tablesQuery.isPending || reservationsQuery.isPending,
    isFetching: reservationsQuery.isFetching,
    error: tablesQuery.error ?? reservationsQuery.error,
    refetch: reservationsQuery.refetch,
  };
}

export type BoardData = ReturnType<typeof useBoardData>;

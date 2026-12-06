"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReservationInput, ReservationPatch } from "@sekipita/shared";
import { toast } from "sonner";
import { api } from "./client";

export const queryKeys = {
  auth: ["auth"] as const,
  tables: ["tables"] as const,
  reservations: (date: string) => ["reservations", date] as const,
  allReservations: ["reservations"] as const,
};

export function useAuth() {
  return useQuery({ queryKey: queryKeys.auth, queryFn: () => api.me().then((r) => r.authenticated), staleTime: Infinity });
}

export function useTables(enabled = true) {
  return useQuery({ queryKey: queryKeys.tables, queryFn: api.tables, staleTime: Infinity, enabled });
}

export function useReservations(date: string) {
  return useQuery({
    queryKey: queryKeys.reservations(date),
    queryFn: () => api.reservations(date),
    enabled: Boolean(date),
    placeholderData: (prev) => prev, // 日付切り替え中は前の表示を残してちらつきを防ぐ
  });
}

/** 予約の書き込み後に、その日の一覧を取り直す（楽観的更新はステップ②-4で追加） */
function useInvalidateDay() {
  const qc = useQueryClient();
  return (date: string) => qc.invalidateQueries({ queryKey: queryKeys.reservations(date) });
}

export function useCreateReservation() {
  const invalidate = useInvalidateDay();
  return useMutation({
    mutationFn: (v: { id: string; data: ReservationInput }) => api.createReservation(v.id, v.data),
    onSettled: (_d, _e, v) => invalidate(v.data.reservationDate),
  });
}

export function useUpdateReservation() {
  const invalidate = useInvalidateDay();
  return useMutation({
    mutationFn: (v: { id: string; expectedVersion: number; patch: ReservationPatch; date: string }) =>
      api.updateReservation(v.id, v.expectedVersion, v.patch),
    onSettled: (_d, _e, v) => {
      void invalidate(v.date);
      if (v.patch.reservationDate && v.patch.reservationDate !== v.date) void invalidate(v.patch.reservationDate);
    },
  });
}

export function useDeleteReservation() {
  const invalidate = useInvalidateDay();
  return useMutation({
    mutationFn: (v: { id: string; expectedVersion: number; date: string }) => api.deleteReservation(v.id, v.expectedVersion),
    onSettled: (_d, _e, v) => invalidate(v.date),
  });
}

export function useResetDemo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.resetDemo,
    onSuccess: () => {
      toast.success("デモデータを初期状態に戻しました");
      return qc.invalidateQueries({ queryKey: queryKeys.allReservations });
    },
    onError: () => toast.error("リセットに失敗しました"),
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.login,
    onSuccess: () => qc.setQueryData(queryKeys.auth, true),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      qc.clear();
      qc.setQueryData(queryKeys.auth, false);
    },
  });
}

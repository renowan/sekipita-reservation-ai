"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReservationPatch } from "@sekipita/shared";
import { toast } from "sonner";
import { api, ApiError } from "./client";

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

/** 単一予約の部分更新（楽観的更新はステップ②-4で追加） */
export function useUpdateReservation(date: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; expectedVersion: number; patch: ReservationPatch }) =>
      api.updateReservation(v.id, v.expectedVersion, v.patch),
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        toast.error("他の操作で更新されています", { description: "最新の状態を読み込み直しました。" });
      } else {
        toast.error("保存できませんでした");
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.reservations(date) }),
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

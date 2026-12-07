"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { applyOperations, buildUndoOperations, type Reservation, type ReservationOperation } from "@sekipita/shared";
import { toast } from "sonner";
import { useHistoryStore } from "../store/history";
import { api, type WriteResult } from "./client";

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

const OPS_MUTATION_KEY = ["reservation-ops"] as const;

export type OpsVariables = {
  operations: ReservationOperation[];
  /** Undo 履歴とトーストに出す説明 */
  label: string;
  /** false なら Undo 履歴に積まない（Undo 自身の実行など） */
  record?: boolean;
};

export type OpsResult = WriteResult & { historyId: string | null };

type DayEntry = [queryKey: readonly unknown[], data: Reservation[] | undefined];

const byTime = (a: Reservation, b: Reservation) => a.startTime.localeCompare(b.startTime) || a.tableId.localeCompare(b.tableId);

/** キャッシュ済みの日ごとの一覧に、全体の最新状態を日付で振り分けて書き戻す */
function writeDays(qc: QueryClient, days: DayEntry[], all: Reservation[]) {
  for (const [key, data] of days) {
    if (!data) continue;
    const date = key[1] as string;
    qc.setQueryData(key, all.filter((r) => r.reservationDate === date).sort(byTime));
  }
}

/**
 * 予約の書き込みはすべてこのフックを通す（作成・編集・削除・ドラッグ・一括・Undo、のちの AI 適用も）。
 *
 * - 楽観的更新: サーバーと同じ applyOperations を手元のキャッシュに適用して即座に表示を変える。
 *   version も同じ規則で上がるので、応答を待たずに次の操作をしても照合が合う
 * - 成功: サーバーの結果（正）をキャッシュに反映し、打ち消し操作を Undo 履歴に積む
 * - 失敗: 操作前のキャッシュに戻す
 * - 進行中の書き込みがすべて終わってから取り直す（途中で取り直すと楽観的表示がちらつくため）
 */
export function useReservationOps() {
  const qc = useQueryClient();
  const pushHistory = useHistoryStore((s) => s.push);
  return useMutation<OpsResult, Error, OpsVariables, { days: DayEntry[]; before: Reservation[] }>({
    mutationKey: OPS_MUTATION_KEY,
    mutationFn: async (v) => ({ ...(await api.bulk({ operations: v.operations })), historyId: null }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: queryKeys.allReservations });
      const days = qc.getQueriesData<Reservation[]>({ queryKey: queryKeys.allReservations });
      const cached = [...new Map(days.flatMap(([, d]) => d ?? []).map((r) => [r.id, r])).values()];
      const applied = applyOperations(cached, v.operations, {
        now: new Date().toISOString(),
        newId: () => crypto.randomUUID(),
        checkVersion: false,
      });
      writeDays(qc, days, applied.next);
      const touched = new Set([...applied.updated, ...applied.deleted].map((r) => r.id));
      return { days, before: cached.filter((r) => touched.has(r.id)) };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, data] of ctx?.days ?? []) qc.setQueryData(key, data);
    },
    onSuccess: (res, v, ctx) => {
      const replaced = new Set([...res.deletedIds, ...res.reservations.map((r) => r.id)]);
      const days = qc.getQueriesData<Reservation[]>({ queryKey: queryKeys.allReservations });
      const current = [...new Map(days.flatMap(([, d]) => d ?? []).map((r) => [r.id, r])).values()];
      writeDays(qc, days, [...current.filter((r) => !replaced.has(r.id)), ...res.reservations]);
      if (v.record !== false) {
        const undo = buildUndoOperations(ctx.before, {
          reservations: res.reservations,
          deletedIds: res.deletedIds,
          createdIds: v.operations.flatMap((op) => (op.type === "create" && op.id ? [op.id] : [])),
        });
        if (undo.length) res.historyId = pushHistory({ label: v.label, undo });
      }
    },
    onSettled: () => {
      if (qc.isMutating({ mutationKey: OPS_MUTATION_KEY }) <= 1) {
        void qc.invalidateQueries({ queryKey: queryKeys.allReservations });
      }
    },
  });
}

export function useResetDemo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.resetDemo,
    onSuccess: () => {
      toast.success("デモデータを初期状態に戻しました");
      useHistoryStore.getState().clear(); // ID が変わるので過去の Undo は使えない
      return qc.invalidateQueries({ queryKey: queryKeys.allReservations });
    },
    onError: () => toast.error("リセットに失敗しました"),
  });
}

/**
 * ログイン状態を確定させる。
 * 初回表示では「ログイン済みか」の確認と ?code= の自動ログインが同時に走る。
 * 確認の応答（未ログイン）があとから届くと、ログイン成功を上書きしてしまうので、先に取り消す。
 */
export async function setAuthenticated(qc: QueryClient, value: boolean) {
  await qc.cancelQueries({ queryKey: queryKeys.auth });
  qc.setQueryData(queryKeys.auth, value);
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.login,
    onSuccess: () => setAuthenticated(qc, true),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      qc.clear();
      return setAuthenticated(qc, false);
    },
  });
}

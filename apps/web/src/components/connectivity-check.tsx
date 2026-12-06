"use client";

import { todayInStore, validateReservations, type Reservation, type RestaurantTable } from "@sekipita/shared";
import { useCallback, useEffect, useState } from "react";

type State =
  | { phase: "loading" }
  | { phase: "login"; error?: string }
  | { phase: "ready"; tables: RestaurantTable[]; reservations: Reservation[]; date: string }
  | { phase: "error"; message: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (!res.ok) throw Object.assign(new Error(`${res.status}`), { status: res.status });
  return res.json() as Promise<T>;
}

export function ConnectivityCheck() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [passcode, setPasscode] = useState("");

  const load = useCallback(async () => {
    const date = todayInStore();
    try {
      const [{ tables }, { reservations }] = await Promise.all([
        api<{ tables: RestaurantTable[] }>("/api/tables"),
        api<{ reservations: Reservation[] }>(`/api/reservations?date=${date}`),
      ]);
      setState({ phase: "ready", tables, reservations, date });
    } catch (e) {
      if ((e as { status?: number }).status === 401) setState({ phase: "login" });
      else setState({ phase: "error", message: String(e) });
    }
  }, []);

  const login = useCallback(
    async (code: string) => {
      try {
        await api("/api/auth/login", { method: "POST", body: JSON.stringify({ passcode: code }) });
        await load();
      } catch {
        setState({ phase: "login", error: "パスコードが違います" });
      }
    },
    [load],
  );

  useEffect(() => {
    // ?code=xxx が付いていればワンクリックログイン（URLからは消す）
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    if (code) {
      url.searchParams.delete("code");
      window.history.replaceState(null, "", url);
      // login() 内の setState は await 後（非同期）にのみ呼ばれる。疎通確認用の仮画面のため抑制
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void login(code);
    } else {
      void load();
    }
  }, [load, login]);

  if (state.phase === "loading") return <p>読み込み中…</p>;
  if (state.phase === "error") return <p className="text-red-600">エラー: {state.message}</p>;

  if (state.phase === "login") {
    return (
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void login(passcode);
        }}
      >
        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="デモ用パスコード"
          className="rounded border px-3 py-2"
        />
        <button className="rounded bg-black px-4 py-2 text-white">ログイン</button>
        {state.error && <span className="self-center text-sm text-red-600">{state.error}</span>}
      </form>
    );
  }

  const issues = validateReservations(state.reservations, state.tables);

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          className="rounded border px-3 py-1 text-sm"
          onClick={async () => {
            await api("/api/demo/reset", { method: "POST" });
            await load();
          }}
        >
          デモデータリセット
        </button>
        <button
          className="rounded border px-3 py-1 text-sm"
          onClick={async () => {
            await api("/api/auth/logout", { method: "POST" });
            setState({ phase: "login" });
          }}
        >
          ログアウト
        </button>
      </div>
      <p className="text-sm">
        {state.date} / 席 {state.tables.length} 卓 / 予約 {state.reservations.length} 件 / 検証エラー {issues.length} 件
      </p>
      <ul className="divide-y rounded border text-sm">
        {state.reservations.map((r) => (
          <li key={r.id} className="flex gap-3 px-3 py-2">
            <span className="w-24 font-mono">
              {r.startTime}–{r.endTime}
            </span>
            <span className="w-10">{r.tableId}</span>
            <span className="flex-1">
              {r.guestName}（{r.partySize}名）
            </span>
            <span className="text-zinc-500">{r.status}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

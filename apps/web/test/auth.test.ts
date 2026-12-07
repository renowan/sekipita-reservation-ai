import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { queryKeys, setAuthenticated } from "../src/lib/api/queries";

describe("setAuthenticated", () => {
  it("ログイン成功のあとに届いた「未ログイン」の確認結果で上書きされない", async () => {
    const qc = new QueryClient();
    let respond!: (v: boolean) => void;
    // 初回表示の「ログイン済みか」の確認（Cookie がないので false が返る）。応答が遅れている状態
    void qc.fetchQuery({ queryKey: queryKeys.auth, queryFn: () => new Promise<boolean>((r) => (respond = r)) }).catch(() => {});

    await setAuthenticated(qc, true);
    respond(false);
    await new Promise((r) => setTimeout(r, 0));

    expect(qc.getQueryData(queryKeys.auth)).toBe(true);
  });
});

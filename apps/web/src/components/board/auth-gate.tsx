"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api/client";
import { useAuth, useLogin } from "@/lib/api/queries";

/** 単一デモユーザーの簡易認証ゲート。?code=xxx でワンクリックログイン */
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const login = useLogin();
  const [passcode, setPasscode] = useState("");
  const autoTried = useRef(false);

  useEffect(() => {
    if (autoTried.current) return;
    autoTried.current = true;
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    if (!code) return;
    url.searchParams.delete("code");
    window.history.replaceState(null, "", url);
    login.mutate(code);
  }, [login]);

  if (auth.isPending || login.isPending) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-4 animate-spin" /> 読み込み中…
      </div>
    );
  }

  if (auth.data) return <>{children}</>;

  return (
    <div className="flex flex-1 items-center justify-center bg-muted p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">SekiPita</CardTitle>
          <CardDescription>AI Copilot 付きテーブル予約ボード（デモ）</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              login.mutate(passcode);
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="passcode">デモ用パスコード</Label>
              <Input
                id="passcode"
                type="password"
                autoComplete="current-password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                aria-invalid={login.isError}
              />
              {login.isError && (
                <p className="text-sm text-destructive">
                  {login.error instanceof ApiError && login.error.status === 429 ? "試行が多すぎます。1分ほど待ってからお試しください" : "パスコードが違います"}
                </p>
              )}
            </div>
            <Button type="submit" className="w-full" disabled={!passcode}>
              ログイン
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

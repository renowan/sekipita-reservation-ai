"use client";

import { PanelRightClose, PanelRightOpen, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBoardStore } from "@/lib/store/board";

const SAMPLE_PROMPTS = ["19時から4名、窓際で空いてる？", "今日のピーク時間帯は？", "電話メモから予約を登録"];

/** AI予約アシスタント（ステップ③で実装。現在は枠のみ） */
export function AiPanel() {
  const { aiPanelOpen, toggleAiPanel } = useBoardStore();

  if (!aiPanelOpen) {
    return (
      <aside aria-label="AI予約アシスタント（折り畳み中）" className="flex w-12 shrink-0 flex-col items-center gap-2 rounded-lg border bg-card py-2">
        <Button variant="ghost" size="icon-sm" aria-label="AIアシスタントを開く" onClick={toggleAiPanel}>
          <PanelRightOpen />
        </Button>
        <Sparkles aria-hidden className="size-4 text-ai" />
        <span className="text-[11px] text-muted-foreground [writing-mode:vertical-rl]">AI予約アシスタント</span>
      </aside>
    );
  }

  return (
    <aside aria-label="AI予約アシスタント" className="flex w-80 shrink-0 flex-col rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold">
          <Sparkles aria-hidden className="size-4 text-ai" />
          AI予約アシスタント
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label="AIアシスタントを閉じる" onClick={toggleAiPanel}>
          <PanelRightClose />
        </Button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
        <span className="rounded-full bg-ai-subtle px-2.5 py-0.5 text-xs font-medium text-ai-foreground">準備中</span>
        <p className="text-sm text-muted-foreground">
          自然言語での空き検索・席替え提案・
          <br />
          電話メモからの一括登録を、ここから行えるようになります。
        </p>
      </div>
      <div className="space-y-2 border-t p-3">
        <div className="flex flex-wrap gap-1.5">
          {SAMPLE_PROMPTS.map((p) => (
            <Button key={p} variant="outline" size="xs" disabled className="rounded-full">
              {p}
            </Button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Input disabled placeholder="予約の指示を入力…" aria-label="AIへの指示" />
          <Button disabled size="icon" aria-label="送信">
            <Send />
          </Button>
        </div>
      </div>
    </aside>
  );
}

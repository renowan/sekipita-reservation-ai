"use client";

import { AI_LIMITS } from "@sekipita/shared";
import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2, PanelRightClose, PanelRightOpen, RotateCcw, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, ApiError } from "@/lib/api/client";
import { toHistory, useAiChatStore, type ChatItem } from "@/lib/store/ai-chat";
import { useBoardStore } from "@/lib/store/board";
import { cn } from "@/lib/utils";
import { ProposalCard } from "./ai-proposal-card";

const SAMPLE_PROMPTS = [
  "19時から4名、窓際で空いてる？",
  "今日のピーク時間帯と要注意の予約は？",
  "電話メモ: 明日12時 佐々木さん2名 カウンター希望 / 明日19時 森さん8名 歓迎会",
];

/** AI予約アシスタント（自然言語での空き検索・集計・変更の提案） */
export function AiPanel() {
  const { aiPanelOpen, toggleAiPanel } = useBoardStore();
  const date = useBoardStore((s) => s.date);
  const { items, addUser, addAssistant, clear } = useAiChatStore();
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  const chat = useMutation({
    mutationFn: api.aiChat,
    onSuccess: (res) => addAssistant({ text: res.reply, toolCalls: res.toolCalls, proposal: res.proposal }),
    onError: (e) => {
      const message =
        e instanceof ApiError && typeof e.body.message === "string"
          ? e.body.message
          : e instanceof ApiError && e.status === 400
            ? `入力内容を確認してください（${AI_LIMITS.messageChars}文字まで）`
            : "AI の呼び出しに失敗しました。時間をおいてお試しください";
      addAssistant({ text: message, toolCalls: [], proposal: null, error: true });
    },
  });

  // 新しい発言が来たら一番下までスクロール
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [items.length, chat.isPending]);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || chat.isPending || !date) return;
    addUser(t);
    setInput("");
    // 追加直後のストアから履歴を作る
    chat.mutate({ date, messages: toHistory(useAiChatStore.getState().items) });
  };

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

  const tooLong = input.length > AI_LIMITS.messageChars;

  return (
    <aside aria-label="AI予約アシスタント" className="flex w-80 shrink-0 flex-col overflow-hidden rounded-lg border bg-card xl:w-96">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold">
          <Sparkles aria-hidden className="size-4 text-ai" />
          AI予約アシスタント
        </h2>
        <div className="flex items-center">
          {items.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="会話をリセット" onClick={clear} disabled={chat.isPending}>
                  <RotateCcw />
                </Button>
              </TooltipTrigger>
              <TooltipContent>会話をリセット</TooltipContent>
            </Tooltip>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="AIアシスタントを閉じる" onClick={toggleAiPanel}>
            <PanelRightClose />
          </Button>
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
        {items.length === 0 ? (
          <div className="space-y-3 pt-6 text-center">
            <p className="text-sm text-muted-foreground">
              空き状況の確認、混雑の把握、電話メモからの予約登録などを
              <br />
              話し言葉で依頼できます。
            </p>
            <p className="text-xs text-muted-foreground">変更は「提案」として表示され、確認してから適用します。</p>
            <Link href="/about#ai" className="inline-flex items-center gap-0.5 text-xs text-ai-foreground underline-offset-4 hover:underline">
              AI の仕組み <ArrowRight className="size-3" />
            </Link>
          </div>
        ) : (
          items.map((item) => <Message key={item.id} item={item} />)
        )}
        {chat.isPending && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin text-ai" />
            予約台帳を確認しています…
          </div>
        )}
      </div>

      <div className="space-y-2 border-t p-3">
        {items.length === 0 && (
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((p) => (
              <Button key={p} variant="outline" size="xs" className="h-auto max-w-full rounded-full py-1 text-left whitespace-normal" onClick={() => send(p)}>
                {p}
              </Button>
            ))}
          </div>
        )}
        <form
          className="flex items-end gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!tooLong) send(input);
          }}
        >
          <div className="relative flex-1">
            <Textarea
              aria-label="AIへの依頼"
              placeholder="例: 明日19時に4名、窓際で入れて"
              rows={2}
              className="max-h-40 min-h-16 resize-none pr-2 text-sm"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Enter で送信、Shift+Enter で改行（日本語変換の確定 Enter では送らない）
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (!tooLong) send(input);
                }
              }}
            />
            {input.length > AI_LIMITS.messageChars * 0.8 && (
              <span className={cn("absolute right-2 bottom-1 text-[10px] tabular", tooLong ? "text-destructive" : "text-muted-foreground")}>
                {input.length}/{AI_LIMITS.messageChars}
              </span>
            )}
          </div>
          <Button type="submit" size="icon" aria-label="送信" disabled={!input.trim() || tooLong || chat.isPending} className="bg-ai text-white hover:bg-ai/90">
            <Send />
          </Button>
        </form>
      </div>
    </aside>
  );
}

function Message({ item }: { item: ChatItem }) {
  if (item.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-lg rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">{item.text}</p>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      {item.toolCalls.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="AIが行った確認">
          {[...new Set(item.toolCalls)].map((t) => (
            <li key={t} className="flex items-center gap-0.5 rounded-full bg-ai-subtle px-2 py-0.5 text-[10px] text-ai-foreground">
              <Check className="size-3" />
              {t}
            </li>
          ))}
        </ul>
      )}
      <p className={cn("text-sm whitespace-pre-wrap", item.error && "text-destructive")}>{item.text}</p>
      {item.proposal && <ProposalCard itemId={item.id} proposal={item.proposal} state={item.proposalState} />}
    </div>
  );
}

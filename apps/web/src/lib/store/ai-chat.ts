"use client";

import { AI_LIMITS, type AiChatMessage, type AiProposal } from "@sekipita/shared";
import { create } from "zustand";

export type ProposalState = "pending" | "applied" | "dismissed";

export type ChatItem =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      text: string;
      toolCalls: string[];
      proposal: AiProposal | null;
      proposalState: ProposalState;
      /** 通信エラーなど（会話履歴としては送らない） */
      error?: boolean;
    };

type AiChatState = {
  items: ChatItem[];
  addUser: (text: string) => void;
  addAssistant: (item: Omit<Extract<ChatItem, { role: "assistant" }>, "id" | "role" | "proposalState">) => void;
  setProposalState: (id: string, state: ProposalState) => void;
  clear: () => void;
};

/** AI アシスタントの会話（ページを再読み込みすると消える） */
export const useAiChatStore = create<AiChatState>((set) => ({
  items: [],
  addUser: (text) => set((s) => ({ items: [...s.items, { id: crypto.randomUUID(), role: "user", text }] })),
  addAssistant: (item) =>
    set((s) => ({ items: [...s.items, { ...item, id: crypto.randomUUID(), role: "assistant", proposalState: "pending" }] })),
  setProposalState: (id, state) =>
    set((s) => ({ items: s.items.map((i) => (i.id === id && i.role === "assistant" ? { ...i, proposalState: state } : i)) })),
  clear: () => set({ items: [] }),
}));

const STATE_NOTE: Record<ProposalState, string> = {
  pending: "スタッフは未適用",
  applied: "スタッフが適用済み",
  dismissed: "スタッフが却下",
};

/**
 * API に送る会話履歴を作る。
 * - エラー表示は除く
 * - 提案がどう扱われたかを AI に伝える（「さっきの案を18時に」などの続きの依頼のため）
 * - 上限件数に切り詰め、先頭はユーザーの発言から始める
 */
export function toHistory(items: ChatItem[]): AiChatMessage[] {
  const messages = items.flatMap((i): AiChatMessage[] => {
    if (i.role === "user") return [{ role: "user", text: i.text }];
    if (i.error) return [];
    const note = i.proposal ? `\n（提案「${i.proposal.summary}」: ${STATE_NOTE[i.proposalState]}）` : "";
    return [{ role: "assistant", text: (i.text + note).slice(0, AI_LIMITS.messageChars) }];
  });
  const recent = messages.slice(-AI_LIMITS.historyMessages);
  while (recent[0]?.role === "assistant") recent.shift();
  return recent;
}

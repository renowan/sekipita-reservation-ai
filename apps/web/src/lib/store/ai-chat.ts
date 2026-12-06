"use client";

import { AI_LIMITS, type AiChatMessage, type AiProposal } from "@sekipita/shared";
import { create } from "zustand";

export type ProposalState = "pending" | "applied" | "dismissed" | "undone";

export type ChatItem =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      text: string;
      toolCalls: string[];
      proposal: AiProposal | null;
      proposalState: ProposalState;
      /** 適用したときの Undo 履歴 ID（取り消されたら「取り消し済み」にするため） */
      historyId?: string;
      /** 通信エラーなど（会話履歴としては送らない） */
      error?: boolean;
    };

type AiChatState = {
  items: ChatItem[];
  /** 盤面にプレビューしている提案（アシスタント発言の id） */
  previewId: string | null;
  addUser: (text: string) => void;
  addAssistant: (item: Omit<Extract<ChatItem, { role: "assistant" }>, "id" | "role" | "proposalState">) => void;
  setProposalState: (id: string, state: ProposalState, historyId?: string) => void;
  /** Undo で適用が取り消されたら、その提案を「取り消し済み」にする */
  markUndone: (historyId: string) => void;
  setPreview: (id: string | null) => void;
  clear: () => void;
};

/** AI アシスタントの会話（ページを再読み込みすると消える） */
export const useAiChatStore = create<AiChatState>((set) => ({
  items: [],
  previewId: null,
  addUser: (text) => set((s) => ({ items: [...s.items, { id: crypto.randomUUID(), role: "user", text }] })),
  // 新しい提案は自動で盤面にプレビューする
  addAssistant: (item) => {
    const id = crypto.randomUUID();
    set((s) => ({
      items: [...s.items, { ...item, id, role: "assistant", proposalState: "pending" }],
      previewId: item.proposal ? id : s.previewId,
    }));
  },
  setProposalState: (id, state, historyId) =>
    set((s) => ({
      items: s.items.map((i) => (i.id === id && i.role === "assistant" ? { ...i, proposalState: state, historyId } : i)),
      previewId: s.previewId === id ? null : s.previewId,
    })),
  markUndone: (historyId) =>
    set((s) => ({
      items: s.items.map((i) => (i.role === "assistant" && i.historyId === historyId ? { ...i, proposalState: "undone" } : i)),
    })),
  setPreview: (previewId) => set({ previewId }),
  clear: () => set({ items: [], previewId: null }),
}));

const STATE_NOTE: Record<ProposalState, string> = {
  pending: "スタッフは未適用",
  applied: "スタッフが適用済み",
  dismissed: "スタッフが却下",
  undone: "スタッフが適用後に取り消し",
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

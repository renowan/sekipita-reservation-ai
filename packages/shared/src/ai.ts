import { z } from "zod";
import type { ReservationOperation } from "./operations";
import { dateSchema, type Reservation } from "./schemas";
import type { ValidationIssue } from "./validation";

/** AI アシスタントへの入力の上限（コストと悪用対策。サーバーで必ず検証する） */
export const AI_LIMITS = {
  /** 1メッセージの最大文字数（電話メモの貼り付けを想定） */
  messageChars: 1000,
  /** 送る会話履歴の最大件数（古いものはクライアントで切り捨てる） */
  historyMessages: 10,
} as const;

export const aiChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(AI_LIMITS.messageChars, `1回の入力は${AI_LIMITS.messageChars}文字以内にしてください`),
});
export type AiChatMessage = z.infer<typeof aiChatMessageSchema>;

export const aiChatRequestSchema = z.object({
  /** 画面で表示中の日付（「今日」「この日」の解釈に使う） */
  date: dateSchema,
  messages: z
    .array(aiChatMessageSchema)
    .min(1)
    .max(AI_LIMITS.historyMessages)
    .refine((ms) => ms.at(-1)?.role === "user", "最後のメッセージはユーザーの入力にしてください"),
});
export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;

/** AI が提案した変更1件ぶんの差分（画面で確認してから適用する） */
export type AiProposalChange =
  | { type: "create"; after: Reservation }
  | { type: "update"; before: Reservation; after: Reservation }
  | { type: "delete"; before: Reservation };

export type AiProposal = {
  /** 提案の要約（Undo 履歴・トーストにも使う） */
  summary: string;
  /** そのまま一括 API に送れる操作列（expectedVersion は提案時点の値） */
  operations: ReservationOperation[];
  changes: AiProposalChange[];
  /** 保存はできるが注意が必要な点（定員超過など） */
  warnings: ValidationIssue[];
};

export type AiChatResponse = {
  reply: string;
  proposal: AiProposal | null;
  /** どのツールを使ったか（画面で「空き状況を確認しました」などと見せる） */
  toolCalls: string[];
};

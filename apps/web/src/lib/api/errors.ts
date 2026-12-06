import type { OperationError, ValidationIssue } from "@sekipita/shared";
import { ApiError } from "./client";

export const ISSUE_TEXT: Record<ValidationIssue["kind"], string> = {
  overlap: "他の予約と時間が重なっています",
  outside_hours: "営業時間外です",
  over_capacity: "席の定員を超えています",
  unknown_table: "存在しない席です",
};

const OPERATION_ERROR_TEXT: Record<OperationError["kind"], string> = {
  not_found: "予約が見つかりません（削除された可能性があります）",
  version_conflict: "他の操作で更新されています。最新の状態を読み込み直しました",
  group_table_change: "結合予約は卓を個別に移動できません",
  invalid_fields: "入力内容に誤りがあります",
};

/** API エラーを画面に出す文言に変換する */
export function describeApiError(e: unknown): { title: string; details: string[] } {
  if (!(e instanceof ApiError)) return { title: "通信に失敗しました", details: ["時間をおいて再度お試しください"] };
  const body = e.body as { issues?: ValidationIssue[] | { message: string }[]; errors?: OperationError[] };
  switch (e.status) {
    case 409:
      return { title: "他の操作で更新されています", details: ["最新の状態を読み込み直しました。内容を確認してください"] };
    case 404:
      return { title: "予約が見つかりません", details: ["削除された可能性があります"] };
    case 422: {
      const details = [
        ...(body.issues ?? []).map((i) => ("kind" in i ? ISSUE_TEXT[i.kind] : i.message)),
        ...(body.errors ?? []).map((er) => OPERATION_ERROR_TEXT[er.kind]),
      ];
      return { title: "保存できませんでした", details: [...new Set(details)] };
    }
    case 400:
      return {
        title: "入力内容に誤りがあります",
        details: (body.issues as { message: string }[] | undefined)?.map((i) => i.message) ?? [],
      };
    default:
      return { title: "保存できませんでした", details: [`エラーコード ${e.status}`] };
  }
}

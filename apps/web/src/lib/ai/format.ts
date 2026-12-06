import type { AiProposalChange, Reservation } from "@sekipita/shared";
import { STATUS_LABEL } from "../design/status";

export type ChangeLine = {
  key: string;
  kind: "create" | "update" | "delete";
  /** 顧客名 */
  title: string;
  /** 「4名・12/8 19:00–21:00・T3」や「18:00–20:00 → 18:30–20:30」 */
  detail: string;
  date: string;
};

const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
const slot = (r: Reservation) => `${r.startTime}–${r.endTime}`;

/**
 * AI の提案差分を、画面に出す1行ずつの説明にする。
 * 結合予約は卓ごとに差分が来るので、group ごとに1行にまとめる。
 */
export function describeChanges(changes: AiProposalChange[]): ChangeLine[] {
  const groups = new Map<string, AiProposalChange[]>();
  for (const c of changes) {
    const r = c.type === "delete" ? c.before : c.after;
    const key = `${c.type}:${r.groupId ?? r.id}`;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.entries()].map(([key, cs]) => {
    const head = cs[0]!;
    const tables = cs
      .map((c) => (c.type === "delete" ? c.before : c.after).tableId)
      .sort()
      .join("+");
    if (head.type === "create") {
      const r = head.after;
      return { key, kind: "create", title: r.guestName, detail: `${r.partySize}名・${md(r.reservationDate)} ${slot(r)}・${tables}`, date: r.reservationDate };
    }
    if (head.type === "delete") {
      const r = head.before;
      return { key, kind: "delete", title: r.guestName, detail: `${r.partySize}名・${md(r.reservationDate)} ${slot(r)}・${tables}`, date: r.reservationDate };
    }
    const { before: b, after: a } = head;
    const parts: string[] = [];
    if (b.reservationDate !== a.reservationDate) parts.push(`${md(b.reservationDate)} → ${md(a.reservationDate)}`);
    if (slot(b) !== slot(a)) parts.push(`${slot(b)} → ${slot(a)}`);
    if (b.tableId !== a.tableId) parts.push(`${b.tableId} → ${a.tableId}`);
    if (b.partySize !== a.partySize) parts.push(`${b.partySize}名 → ${a.partySize}名`);
    if (b.status !== a.status) parts.push(`${STATUS_LABEL[b.status]} → ${STATUS_LABEL[a.status]}`);
    if (b.guestName !== a.guestName) parts.push(`名前 ${b.guestName} → ${a.guestName}`);
    if (b.notes !== a.notes) parts.push(a.notes ? `備考「${a.notes}」` : "備考を削除");
    return { key, kind: "update", title: a.guestName, detail: `${md(a.reservationDate)} ${tables}・${parts.join("・")}`, date: a.reservationDate };
  });
}

import { findAvailableTables } from "./ai-plan";
import { SERVICE_PERIODS, SLOT_MINUTES } from "./constants";
import type { Reservation, RestaurantTable } from "./schemas";
import { addDays, fromMinutes, isOnSlotBoundary, toMinutes } from "./time";

/** 期間検索で一度に見られる最大日数 */
export const AVAILABILITY_RANGE_MAX_DAYS = 31;
/** 結果に載せる日数の上限（超えた分は「ほか N 日」とだけ返す） */
export const AVAILABILITY_RESULT_MAX_DAYS = 14;
/** 滞在時間の指定がないときの長さ */
const DEFAULT_DURATION = 120;

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
const WEEKDAY_LABEL = ["日", "月", "火", "水", "木", "金", "土"];

export type RangeAvailabilityQuery = {
  dateFrom: string;
  dateTo: string;
  /** 開始時刻の範囲（両端を含む）。null なら営業時間すべて */
  timeFrom: string | null;
  timeTo: string | null;
  partySize: number;
  area: RestaurantTable["area"] | null;
  /** null なら 2 時間（営業終了を超える場合は終了時刻まで） */
  durationMinutes: number | null;
  /** null なら全曜日 */
  weekdays: Weekday[] | null;
};

export type RangeAvailabilitySlot = {
  start: string;
  end: string;
  /** 入れる席。結合席は "T4+T5" */
  options: string[];
};
export type RangeAvailabilityDay = { date: string; slots: RangeAvailabilitySlot[] };

export type RangeAvailabilityResult =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** 実際に調べた範囲（過去の日は除く） */
      dateFrom: string;
      dateTo: string;
      /** 滞在時間（null は既定の 2 時間・営業終了で打ち切り） */
      durationMinutes: number | null;
      /** 調べた日（曜日の絞り込み後）。空きのない日は slots が空 */
      days: RangeAvailabilityDay[];
    };

const weekdayIndex = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * 期間・時間帯・人数で空席を探す（AI の search_availability ツール用）。
 * 判定は 1 日・1 枠ずつ findAvailableTables に任せるので、画面や提案の検証と結果が食い違わない。
 * @param now 店舗の今日と現在時刻（分）。過去の日・過ぎた時刻は対象外にする
 */
export function searchAvailability(
  reservations: Reservation[],
  tables: RestaurantTable[],
  q: RangeAvailabilityQuery,
  now: { today: string; minutes: number },
): RangeAvailabilityResult {
  if (q.dateFrom > q.dateTo) return { ok: false, reason: "date_from は date_to 以前にしてください" };
  if (daysBetween(q.dateFrom, q.dateTo) + 1 > AVAILABILITY_RANGE_MAX_DAYS) {
    return { ok: false, reason: `期間は${AVAILABILITY_RANGE_MAX_DAYS}日以内にしてください` };
  }
  if (q.dateTo < now.today) return { ok: false, reason: "過去の期間は検索できません" };
  const times = [q.timeFrom, q.timeTo].filter((t): t is string => t !== null);
  if (!times.every(isOnSlotBoundary)) return { ok: false, reason: `時刻は${SLOT_MINUTES}分刻みで指定してください` };
  if (q.timeFrom && q.timeTo && q.timeFrom > q.timeTo) return { ok: false, reason: "time_from は time_to 以前にしてください" };
  if (q.durationMinutes !== null && (q.durationMinutes < SLOT_MINUTES || q.durationMinutes % SLOT_MINUTES !== 0)) {
    return { ok: false, reason: `滞在時間は${SLOT_MINUTES}分単位で指定してください` };
  }

  const from = q.dateFrom < now.today ? now.today : q.dateFrom;
  const lo = q.timeFrom ? toMinutes(q.timeFrom) : 0;
  const hi = q.timeTo ? toMinutes(q.timeTo) : 24 * 60;
  const days: RangeAvailabilityDay[] = [];

  for (let date = from; date <= q.dateTo; date = addDays(date, 1)) {
    if (q.weekdays && !q.weekdays.includes(WEEKDAYS[weekdayIndex(date)]!)) continue;
    const slots: RangeAvailabilitySlot[] = [];
    for (const period of SERVICE_PERIODS) {
      const periodEnd = toMinutes(period.end);
      for (let start = toMinutes(period.start); start < periodEnd; start += SLOT_MINUTES) {
        if (start < lo || start > hi) continue;
        if (date === now.today && start <= now.minutes) continue;
        // 指定がなければ 2 時間、ただし営業終了で打ち切る。指定があれば収まらない枠は除く
        const end = q.durationMinutes === null ? Math.min(start + DEFAULT_DURATION, periodEnd) : start + q.durationMinutes;
        if (end > periodEnd) continue;
        const r = findAvailableTables(reservations, tables, {
          date,
          startTime: fromMinutes(start),
          endTime: fromMinutes(end),
          partySize: q.partySize,
          area: q.area,
        });
        if (!r.ok) continue;
        const options = [...r.single.map((t) => t.id), ...r.combined.map((c) => c.tableIds.join("+"))];
        if (options.length > 0) slots.push({ start: fromMinutes(start), end: fromMinutes(end), options });
      }
    }
    days.push({ date, slots });
  }
  return { ok: true, dateFrom: from, dateTo: q.dateTo, durationMinutes: q.durationMinutes, days };
}

/**
 * 検索結果を AI に渡す短いテキストにする。
 * 空きのある日だけ上限まで並べ、空きのない日は日付だけまとめる。
 */
export function formatAvailability(result: Extract<RangeAvailabilityResult, { ok: true }>, maxDays = AVAILABILITY_RESULT_MAX_DAYS): string {
  const label = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}(${WEEKDAY_LABEL[weekdayIndex(date)]})`;
  const open = result.days.filter((d) => d.slots.length > 0);
  const full = result.days.filter((d) => d.slots.length === 0);
  const stay = result.durationMinutes === null ? "2時間（営業終了で打ち切り）" : `${result.durationMinutes}分`;
  const lines = [
    `期間 ${result.dateFrom}〜${result.dateTo}・滞在${stay}: 調べた${result.days.length}日のうち、空きあり${open.length}日`,
    "書式: 日付 開始時刻(の範囲) 入れる席（+ は結合席）",
  ];
  for (const d of open.slice(0, maxDays)) lines.push(`${label(d.date)} ${groupSlots(d.slots).join(" / ")}`);
  if (open.length > maxDays) lines.push(`ほか${open.length - maxDays}日も空きあり（期間を絞ると詳細を出せます）`);
  if (full.length > 0) lines.push(`空きなし: ${full.map((d) => label(d.date)).join(" ")}`);
  return lines.join("\n");
}

/** 連続する開始時刻で入れる席が同じなら「17:00〜18:30 C1,C2」のように 1 つにまとめる */
function groupSlots(slots: RangeAvailabilitySlot[]): string[] {
  const runs: { first: string; last: string; options: string }[] = [];
  for (const s of slots) {
    const options = s.options.join(",");
    const prev = runs.at(-1);
    if (prev && prev.options === options && toMinutes(s.start) - toMinutes(prev.last) === SLOT_MINUTES) prev.last = s.start;
    else runs.push({ first: s.start, last: s.start, options });
  }
  return runs.map((r) => `${r.first === r.last ? r.first : `${r.first}〜${r.last}`} ${r.options}`);
}

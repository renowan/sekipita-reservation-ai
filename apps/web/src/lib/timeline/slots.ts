import { SERVICE_PERIODS, SLOT_MINUTES, fromMinutes, toMinutes } from "@sekipita/shared";

/** 予約の標準滞在時間 */
export const DEFAULT_DURATION_MINUTES = 120;

/** 開始時刻の選択肢（各営業時間帯の 30分刻み。終了の30分前まで） */
export function startTimeOptions(): string[] {
  return SERVICE_PERIODS.flatMap((p) => {
    const out: string[] = [];
    for (let t = toMinutes(p.start); t < toMinutes(p.end); t += SLOT_MINUTES) out.push(fromMinutes(t));
    return out;
  });
}

/** 開始時刻に対する終了時刻の選択肢（同じ営業時間帯の終わりまで） */
export function endTimeOptions(startTime: string): string[] {
  const s = toMinutes(startTime);
  const period = SERVICE_PERIODS.find((p) => s >= toMinutes(p.start) && s < toMinutes(p.end));
  const limit = period ? toMinutes(period.end) : 24 * 60 - SLOT_MINUTES;
  const out: string[] = [];
  for (let t = s + SLOT_MINUTES; t <= limit; t += SLOT_MINUTES) out.push(fromMinutes(t));
  return out;
}

/** 新規作成時の既定の終了時刻（標準滞在時間。営業時間帯の終わりで打ち切り） */
export function defaultEndTime(startTime: string): string {
  const options = endTimeOptions(startTime);
  const wanted = fromMinutes(toMinutes(startTime) + DEFAULT_DURATION_MINUTES);
  return options.includes(wanted) ? wanted : (options.at(-1) ?? wanted);
}

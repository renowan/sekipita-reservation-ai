import { SERVICE_PERIODS, SLOT_MINUTES, fromMinutes, toMinutes, type ServicePeriodId } from "@sekipita/shared";
import type { GridMetrics } from "../design/grid";

export type PeriodFilter = "all" | ServicePeriodId;

type Segment = { start: number; end: number; x: number; width: number };

/**
 * 時刻 ↔ X座標 の変換。
 * 営業時間帯ごとにセグメントを並べ、セグメント間（休憩時間）は細い帯に畳む。
 * 表示とドラッグ計算（fromX）で同じスケールを使う。
 */
export function buildTimeScale(period: PeriodFilter, m: GridMetrics) {
  const periods = SERVICE_PERIODS.filter((p) => period === "all" || p.id === period);
  const segments: Segment[] = [];
  const bands: { x: number; width: number }[] = [];
  let x = 0;
  periods.forEach((p, i) => {
    if (i > 0) {
      bands.push({ x, width: m.breakBandWidth });
      x += m.breakBandWidth;
    }
    const start = toMinutes(p.start);
    const end = toMinutes(p.end);
    const width = ((end - start) / SLOT_MINUTES) * m.slotWidth;
    segments.push({ start, end, x, width });
    x += width;
  });
  const width = x;

  /** 時刻のX座標。セグメント外は直前のセグメント終端（または直後の始端）に寄せる */
  function toX(time: string | number): number {
    const t = typeof time === "string" ? toMinutes(time) : time;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i]!;
      if (t < s.start) return i === 0 ? s.x : segments[i - 1]!.x + segments[i - 1]!.width;
      if (t <= s.end) return s.x + ((t - s.start) / SLOT_MINUTES) * m.slotWidth;
    }
    return width;
  }

  /** X座標 → スロット境界に吸着した時刻（分）。休憩帯は近い側のセグメントへ */
  function fromX(px: number): number {
    const seg =
      segments.find((s) => px <= s.x + s.width) ?? segments[segments.length - 1]!;
    const prev = segments[segments.indexOf(seg) - 1];
    if (prev && px < seg.x) {
      return px - (prev.x + prev.width) < seg.x - px ? prev.end : seg.start;
    }
    const slot = Math.round((Math.max(px, seg.x) - seg.x) / m.slotWidth);
    return Math.min(seg.start + slot * SLOT_MINUTES, seg.end);
  }

  /** X座標を含むスロットの開始時刻（分）。休憩帯・範囲外は null（クリックで新規作成する枠の判定用） */
  function slotAt(px: number): number | null {
    const seg = segments.find((s) => px >= s.x && px < s.x + s.width);
    if (!seg) return null;
    return seg.start + Math.floor((px - seg.x) / m.slotWidth) * SLOT_MINUTES;
  }

  /** 範囲がスケール内に（一部でも）入っているか */
  function isVisible(start: string, end: string): boolean {
    const s = toMinutes(start);
    const e = toMinutes(end);
    return segments.some((seg) => s < seg.end && seg.start < e);
  }

  /** 見出しラベル（各セグメントの始端・終端と毎正時）。端のラベルは内側に揃えて休憩帯をまたいで重ならないようにする */
  const labels = segments.flatMap((s) => {
    const out: { time: string; x: number; align: "start" | "center" | "end" }[] = [];
    for (let t = s.start; t <= s.end; t += SLOT_MINUTES) {
      if (t !== s.start && t !== s.end && t % 60 !== 0) continue;
      const align = t === s.start ? "start" : t === s.end ? "end" : "center";
      // 端のラベルから1スロット以内の正時ラベルは文字が重なるので省く
      if (align === "center" && (t - s.start <= SLOT_MINUTES || s.end - t <= SLOT_MINUTES)) continue;
      out.push({ time: fromMinutes(t), x: toX(t), align });
    }
    return out;
  });

  return { segments, bands, width, toX, fromX, slotAt, isVisible, labels };
}

export type TimeScale = ReturnType<typeof buildTimeScale>;

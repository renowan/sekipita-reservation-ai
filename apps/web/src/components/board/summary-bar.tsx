import { fromMinutes, type DaySummary } from "@sekipita/shared";
import { SummaryTile } from "./summary-tile";

/** 今日の予約状況（件数・ステータス・利用中・次の来店・要確認） */
export function SummaryBar({
  summary,
  tableCount,
  nowMinutes,
}: {
  summary: DaySummary;
  tableCount: number;
  nowMinutes: number | null;
}) {
  const { byStatus, byPeriod, inUse, next, peak, attention } = summary;
  const statusTotal = byStatus.seated + byStatus.confirmed + byStatus.tentative;
  const attentionTotal = attention.tentative + attention.allergy + attention.anniversary;

  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
      <SummaryTile
        label="予約"
        value={`${summary.bookings}件 / ${summary.guests}名`}
        sub={`ランチ ${byPeriod.lunch.bookings}件${byPeriod.lunch.guests}名・ディナー ${byPeriod.dinner.bookings}件${byPeriod.dinner.guests}名`}
      />
      <SummaryTile
        label="ステータス"
        value={`来店済 ${byStatus.seated}・確定 ${byStatus.confirmed}`}
        sub={`仮予約 ${byStatus.tentative}・キャンセル ${byStatus.cancelled}`}
      >
        {statusTotal > 0 && (
          <div aria-hidden className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted">
            <span className="bg-status-seated-border" style={{ flexGrow: byStatus.seated }} />
            <span className="bg-primary" style={{ flexGrow: byStatus.confirmed }} />
            <span className="bg-status-tentative-border" style={{ flexGrow: byStatus.tentative }} />
          </div>
        )}
      </SummaryTile>
      <SummaryTile
        label={nowMinutes !== null ? `いま利用中（${fromMinutes(nowMinutes)}）` : "利用状況"}
        value={inUse ? `${inUse.tables} / ${tableCount}卓・${inUse.guests}名` : "—"}
        sub={peak ? `ピーク ${peak.start}–${peak.end}（${peak.tables}卓）` : "予約なし"}
      />
      <SummaryTile
        label="次の来店"
        value={next ? `${next.startTime} ${next.bookings[0]!.guestName} ${next.bookings[0]!.partySize}名` : "—"}
        sub={
          next
            ? `${next.bookings[0]!.tableIds.join("+")}${next.bookings.length > 1 ? `・他${next.bookings.length - 1}件` : ""}`
            : nowMinutes === null
              ? "今日以外の日付です"
              : "本日の来店予定はありません"
        }
      />
      <SummaryTile
        label="要確認"
        tone={attentionTotal > 0 ? "warning" : "default"}
        value={`仮予約 ${attention.tentative}・アレルギー ${attention.allergy}`}
        sub={`記念日・誕生日 ${attention.anniversary}`}
      />
    </div>
  );
}

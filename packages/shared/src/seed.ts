import type { ReservationStatus } from "./constants";
import type { RestaurantTable } from "./schemas";
import { addDays } from "./time";

/** 席マスタのシード（8卓） */
export const SEED_TABLES: RestaurantTable[] = [
  { id: "T1", name: "T1 窓際ペア席", capacity: 2, area: "window", combinableWith: ["T2"], sortOrder: 1 },
  { id: "T2", name: "T2 窓際ペア席", capacity: 2, area: "window", combinableWith: ["T1"], sortOrder: 2 },
  { id: "T3", name: "T3 窓際テーブル", capacity: 4, area: "window", combinableWith: [], sortOrder: 3 },
  { id: "T4", name: "T4 センターテーブル", capacity: 4, area: "center", combinableWith: ["T5"], sortOrder: 4 },
  { id: "T5", name: "T5 センターテーブル", capacity: 4, area: "center", combinableWith: ["T4"], sortOrder: 5 },
  { id: "P1", name: "P1 個室", capacity: 6, area: "private", combinableWith: [], sortOrder: 6 },
  { id: "C1", name: "C1 カウンター", capacity: 2, area: "counter", combinableWith: ["C2"], sortOrder: 7 },
  { id: "C2", name: "C2 カウンター", capacity: 2, area: "counter", combinableWith: ["C1"], sortOrder: 8 },
];

export type SeedReservation = {
  tableId: string;
  groupId: string | null;
  reservationDate: string;
  startTime: string;
  endTime: string;
  guestName: string;
  partySize: number;
  status: ReservationStatus;
  notes: string;
};

type Template = Omit<SeedReservation, "reservationDate" | "groupId"> & { group?: string };

/** 日付オフセット（0=今日）ごとの予約テンプレート */
const TEMPLATES: Record<number, Template[]> = {
  [-1]: [
    { tableId: "T3", startTime: "12:00", endTime: "13:30", guestName: "小林 美咲", partySize: 3, status: "seated", notes: "" },
    { tableId: "P1", startTime: "18:00", endTime: "20:30", guestName: "株式会社ミナト 様", partySize: 6, status: "seated", notes: "接待・領収書あり" },
    { tableId: "C1", startTime: "19:00", endTime: "20:30", guestName: "加藤 翔", partySize: 1, status: "seated", notes: "" },
    { tableId: "T4", startTime: "19:30", endTime: "21:00", guestName: "吉田 葵", partySize: 4, status: "cancelled", notes: "体調不良のためキャンセル" },
  ],
  0: [
    // ランチ
    { tableId: "T1", startTime: "11:30", endTime: "13:00", guestName: "佐藤 花子", partySize: 2, status: "seated", notes: "" },
    { tableId: "T4", startTime: "12:00", endTime: "13:30", guestName: "鈴木 一郎", partySize: 4, status: "confirmed", notes: "子ども用椅子1脚" },
    { tableId: "C1", startTime: "12:30", endTime: "13:30", guestName: "高橋 誠", partySize: 1, status: "confirmed", notes: "" },
    { tableId: "P1", startTime: "13:00", endTime: "15:00", guestName: "田中 由美", partySize: 5, status: "tentative", notes: "誕生日ケーキ持ち込み希望" },
    // ディナー
    { tableId: "T1", startTime: "18:00", endTime: "20:00", guestName: "伊藤 健太", partySize: 2, status: "confirmed", notes: "記念日（結婚5周年）" },
    { tableId: "T3", startTime: "18:30", endTime: "20:30", guestName: "渡辺 さくら", partySize: 3, status: "confirmed", notes: "えびアレルギー1名" },
    { tableId: "T4", startTime: "19:00", endTime: "21:00", guestName: "山本 大輔", partySize: 6, status: "confirmed", notes: "T4+T5 結合", group: "g1" },
    { tableId: "T5", startTime: "19:00", endTime: "21:00", guestName: "山本 大輔", partySize: 6, status: "confirmed", notes: "T4+T5 結合", group: "g1" },
    { tableId: "P1", startTime: "19:00", endTime: "21:30", guestName: "中村 商事 様", partySize: 6, status: "confirmed", notes: "コース料理・飲み放題" },
    { tableId: "C1", startTime: "19:30", endTime: "21:00", guestName: "松本 亮", partySize: 2, status: "tentative", notes: "" },
    { tableId: "T2", startTime: "20:00", endTime: "21:30", guestName: "井上 真理", partySize: 2, status: "confirmed", notes: "窓際希望" },
    { tableId: "C2", startTime: "20:30", endTime: "22:00", guestName: "木村 拓也", partySize: 1, status: "confirmed", notes: "" },
  ],
  1: [
    { tableId: "T3", startTime: "12:00", endTime: "13:30", guestName: "林 愛", partySize: 4, status: "confirmed", notes: "" },
    { tableId: "T1", startTime: "18:30", endTime: "20:30", guestName: "清水 翼", partySize: 2, status: "confirmed", notes: "プロポーズ予定・花束預かり" },
    { tableId: "P1", startTime: "18:00", endTime: "20:30", guestName: "森 法律事務所 様", partySize: 5, status: "tentative", notes: "人数確定待ち" },
    { tableId: "T4", startTime: "19:00", endTime: "21:00", guestName: "池田 陽菜", partySize: 3, status: "confirmed", notes: "ベジタリアン1名" },
  ],
};

/**
 * 基準日（通常は店舗タイムゾーンの今日）を起点に、前日〜翌日のシード予約を生成する。
 * デモデータリセットでも同じ関数を使う。
 */
export function buildSeedReservations(baseDate: string, uuid: () => string): SeedReservation[] {
  const result: SeedReservation[] = [];
  for (const [offset, templates] of Object.entries(TEMPLATES)) {
    const date = addDays(baseDate, Number(offset));
    const groupIds = new Map<string, string>();
    for (const { group, ...t } of templates) {
      let groupId: string | null = null;
      if (group) {
        groupId = groupIds.get(group) ?? uuid();
        groupIds.set(group, groupId);
      }
      result.push({ ...t, reservationDate: date, groupId });
    }
  }
  return result;
}

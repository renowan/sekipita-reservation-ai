/** 予約ステータス */
export const RESERVATION_STATUSES = ["confirmed", "tentative", "seated", "cancelled"] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];
/** ステータスの表示名（画面と、AI に渡すツール結果で共通） */
export const STATUS_LABEL: Record<ReservationStatus, string> = {
  confirmed: "確定",
  tentative: "仮予約",
  seated: "来店済",
  cancelled: "キャンセル",
};

/** 席エリア */
export const TABLE_AREAS = ["window", "center", "private", "counter"] as const;
export type TableArea = (typeof TABLE_AREAS)[number];

/** 予約の作成元（演出・履歴用） */
export const CREATED_BY = ["manual", "ai"] as const;
export type CreatedBy = (typeof CREATED_BY)[number];

/** グリッドの時間刻み（分） */
export const SLOT_MINUTES = 30;

/** 営業時間帯。予約はいずれかの時間帯に完全に収まっている必要がある */
export const SERVICE_PERIODS = [
  { id: "lunch", label: "ランチ", start: "11:30", end: "15:00" },
  { id: "dinner", label: "ディナー", start: "17:00", end: "23:00" },
] as const;
export type ServicePeriodId = (typeof SERVICE_PERIODS)[number]["id"];

/** 店舗のタイムゾーン（「今日」の判定に使う） */
export const STORE_TIME_ZONE = "Asia/Tokyo";

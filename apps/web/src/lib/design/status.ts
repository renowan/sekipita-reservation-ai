import type { ReservationStatus } from "@sekipita/shared";

export const STATUS_LABEL: Record<ReservationStatus, string> = {
  confirmed: "確定",
  tentative: "仮予約",
  seated: "来店済",
  cancelled: "キャンセル",
};

/** 予約ブロック用（グリッド） */
export const STATUS_BLOCK_CLASS: Record<ReservationStatus, string> = {
  confirmed: "bg-status-confirmed border-status-confirmed-border text-status-confirmed-foreground border-[1.5px]",
  tentative:
    "bg-status-tentative border-status-tentative-border text-status-tentative-foreground border-[1.5px] border-dashed",
  seated: "bg-status-seated border-status-seated-border text-status-seated-foreground",
  cancelled: "bg-status-cancelled border-status-cancelled-border text-status-cancelled-foreground opacity-70",
};

/** バッジ用（一覧・ドロワー） */
export const STATUS_BADGE_CLASS: Record<ReservationStatus, string> = {
  confirmed: "bg-status-confirmed border-status-confirmed-border/40 text-status-confirmed-foreground",
  tentative: "bg-status-tentative border-status-tentative-border border-dashed text-status-tentative-foreground",
  seated: "bg-status-seated border-status-seated-border/60 text-status-seated-foreground",
  cancelled: "bg-status-cancelled border-status-cancelled-border text-status-cancelled-foreground line-through",
};

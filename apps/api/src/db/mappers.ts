import type { Reservation, RestaurantTable } from "@sekipita/shared";
import type { reservations, restaurantTables } from "./schema";

type ReservationRow = typeof reservations.$inferSelect;
type TableRow = typeof restaurantTables.$inferSelect;

/** DB の行 → API/ドメインの型（値の範囲は CHECK 制約で保証済み） */
export function toReservation(row: ReservationRow): Reservation {
  return {
    ...row,
    status: row.status as Reservation["status"],
    createdBy: row.createdBy as Reservation["createdBy"],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toRestaurantTable(row: TableRow): RestaurantTable {
  return { ...row, area: row.area as RestaurantTable["area"] };
}

/** ドメインの型 → INSERT/UPDATE 用の値 */
export function toReservationRow(r: Reservation): ReservationRow {
  return { ...r, createdAt: new Date(r.createdAt), updatedAt: new Date(r.updatedAt) };
}

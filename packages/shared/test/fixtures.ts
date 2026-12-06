import { SEED_TABLES, type Reservation } from "../src";

export const tables = SEED_TABLES;

let seq = 0;
export const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;

export function makeReservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: uuid(),
    tableId: "T1",
    groupId: null,
    reservationDate: "2026-12-06",
    startTime: "18:00",
    endTime: "20:00",
    guestName: "テスト 太郎",
    partySize: 2,
    status: "confirmed",
    notes: "",
    createdBy: "manual",
    version: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

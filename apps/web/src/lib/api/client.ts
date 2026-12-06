import type {
  BulkOperationsRequest,
  ReservationInput,
  Reservation,
  ReservationPatch,
  RestaurantTable,
  ValidationIssue,
} from "@sekipita/shared";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error?: string; [key: string]: unknown },
  ) {
    super(body.error ?? `HTTP ${status}`);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export type WriteResult = { reservations: Reservation[]; deletedIds: string[]; warnings: ValidationIssue[] };

export const api = {
  me: () => request<{ authenticated: boolean }>("/auth/me"),
  login: (passcode: string) => request<{ ok: true }>("/auth/login", { method: "POST", body: JSON.stringify({ passcode }) }),
  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),
  tables: () => request<{ tables: RestaurantTable[] }>("/tables").then((r) => r.tables),
  reservations: (date: string) =>
    request<{ reservations: Reservation[] }>(`/reservations?date=${date}`).then((r) => r.reservations),
  createReservation: (id: string, data: ReservationInput) =>
    request<WriteResult>("/reservations", { method: "POST", body: JSON.stringify({ id, data }) }),
  deleteReservation: (id: string, expectedVersion: number) =>
    request<WriteResult>(`/reservations/${id}?expectedVersion=${expectedVersion}`, { method: "DELETE" }),
  updateReservation: (id: string, expectedVersion: number, patch: ReservationPatch) =>
    request<WriteResult>(`/reservations/${id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion, patch }) }),
  bulk: (body: BulkOperationsRequest) =>
    request<WriteResult>("/reservations/bulk", { method: "POST", body: JSON.stringify(body) }),
  resetDemo: () => request<{ ok: true; baseDate: string }>("/demo/reset", { method: "POST" }),
};

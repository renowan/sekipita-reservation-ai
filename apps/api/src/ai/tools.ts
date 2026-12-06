import type Anthropic from "@anthropic-ai/sdk";
import {
  AVAILABILITY_RANGE_MAX_DAYS,
  RESERVATION_STATUSES,
  STATUS_LABEL,
  TABLE_AREAS,
  WEEKDAYS,
  dateSchema,
  findAvailableTables,
  formatAvailability,
  planAiProposal,
  searchAvailability,
  summarizeDay,
  type AiOperationInput,
  type AiProposal,
  type Reservation,
  type RestaurantTable,
} from "@sekipita/shared";
import { and, asc, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client";
import { toReservation } from "../db/mappers";
import { reservations } from "../db/schema";

const DATE = { type: "string", description: "日付（YYYY-MM-DD）" } as const;
const TIME = { type: "string", description: "時刻（HH:MM、30分刻み）" } as const;
const nullable = <T extends object>(schema: T) => ({ anyOf: [schema, { type: "null" }] });

/**
 * AI に渡すツール。読み取り4つと、変更を「提案」する1つ。
 * AI は予約を直接書き換えられない。propose_changes の結果は画面に提案として表示され、人が確認して適用する。
 */
export const AI_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "list_reservations",
    description:
      "指定日の予約一覧を返す。各予約の id・席・時間・顧客名・人数・ステータス・備考・結合予約の group を含む。予約の変更・削除を提案する前や、特定の予約を探すときに使う。",
    strict: true,
    input_schema: {
      type: "object",
      properties: { date: DATE },
      required: ["date"],
      additionalProperties: false,
    },
  },
  {
    name: "find_available_tables",
    description:
      "指定日時・人数で空いている席を探す。1卓で収まる席（定員の小さい順）と、足りない場合の結合候補を返す。空き状況の質問や、新規予約・席替えの提案前に必ず使う。",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date: DATE,
        start_time: TIME,
        end_time: TIME,
        party_size: { type: "integer", description: "人数" },
        area: { type: "string", enum: ["any", ...TABLE_AREAS], description: "席のエリア。指定がなければ any" },
      },
      required: ["date", "start_time", "end_time", "party_size", "area"],
      additionalProperties: false,
    },
  },
  {
    name: "search_availability",
    description: [
      `期間（最大${AVAILABILITY_RANGE_MAX_DAYS}日）・開始時刻の範囲・人数で空席を探す。空きの判定はサーバーで行い、空きのある日と開始時刻・入れる席だけを短いテキストで返す（空きのない日は日付だけ）。`,
      "「来週の平日夜」「今月中で8名」のように、複数の日にまたがる空き状況の質問に使う。1日の特定の時刻を確認するだけなら find_available_tables を使う。",
      "過去の日・過ぎた時刻・営業時間外は自動で除く。",
    ].join("\n"),
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date_from: DATE,
        date_to: DATE,
        time_from: nullable({ ...TIME, description: "開始時刻の範囲の始め（HH:MM、30分刻み）。null なら営業開始から" }),
        time_to: nullable({ ...TIME, description: "開始時刻の範囲の終わり（この時刻に始まる枠も含む）。null なら営業終了まで" }),
        party_size: { type: "integer", description: "人数" },
        area: { type: "string", enum: ["any", ...TABLE_AREAS], description: "席のエリア。指定がなければ any" },
        duration_minutes: nullable({ type: "integer", description: "滞在時間（分、30分単位）。null なら2時間（営業終了で打ち切り）" }),
        weekdays: nullable({
          type: "array",
          items: { type: "string", enum: [...WEEKDAYS] },
          description: "対象の曜日（例: 平日なら mon〜fri）。null なら全曜日",
        }),
      },
      required: ["date_from", "date_to", "time_from", "time_to", "party_size", "area", "duration_minutes", "weekdays"],
      additionalProperties: false,
    },
  },
  {
    name: "get_day_summary",
    description: "指定日の集計（件数・人数・ステータス別件数・30分ごとの利用卓数・ピーク時間帯・要確認事項）を返す。",
    strict: true,
    input_schema: {
      type: "object",
      properties: { date: DATE },
      required: ["date"],
      additionalProperties: false,
    },
  },
  {
    name: "propose_changes",
    description: [
      "予約の作成・変更・削除をまとめて提案する。この時点では保存されない。",
      "サーバーが重複・営業時間・席の存在を検証し、問題があればエラーと理由を返すので、直して再度呼ぶ。",
      "成功すると提案がスタッフの画面に表示され、スタッフが確認して適用する。",
      "create: table_id・reservation_date・start_time・end_time・guest_name・party_size が必須。複数卓を結合する場合は同じ group_key を付けて卓ごとに create する（party_size は全卓同じ総人数）。",
      "update: id と変える項目だけを指定し、他は null。結合予約の席は変更できない。",
      "delete: id のみ。来店しない予約は削除ではなく status を cancelled にする方がよい。",
      "status の値: confirmed（確定）/ tentative（仮予約）/ seated（来店済）/ cancelled（キャンセル）。",
    ].join("\n"),
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "提案内容の短い要約（例: 林様 4名 19:00 を T3 に追加）" },
        operations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["create", "update", "delete"] },
              id: nullable({ type: "string", description: "update/delete の対象予約 id" }),
              group_key: nullable({ type: "string" }),
              table_id: nullable({ type: "string" }),
              reservation_date: nullable(DATE),
              start_time: nullable(TIME),
              end_time: nullable(TIME),
              guest_name: nullable({ type: "string" }),
              party_size: nullable({ type: "integer" }),
              status: nullable({ type: "string", enum: [...RESERVATION_STATUSES] }),
              notes: nullable({ type: "string" }),
            },
            required: [
              "type",
              "id",
              "group_key",
              "table_id",
              "reservation_date",
              "start_time",
              "end_time",
              "guest_name",
              "party_size",
              "status",
              "notes",
            ],
            additionalProperties: false,
          },
        },
      },
      required: ["summary", "operations"],
      additionalProperties: false,
    },
  },
];

/** 画面に出す「何をしたか」の文言 */
export const TOOL_ACTIVITY: Record<string, string> = {
  list_reservations: "予約一覧を確認",
  find_available_tables: "空き状況を確認",
  search_availability: "期間の空き状況を確認",
  get_day_summary: "集計を確認",
  propose_changes: "変更案を作成",
};

// strict でスキーマどおりの入力が来る前提だが、実行前にもう一度検証する（多層防御）
const dateInput = z.object({ date: dateSchema });
const availabilityInput = z.object({
  date: dateSchema,
  start_time: z.string(),
  end_time: z.string(),
  party_size: z.number().int().min(1).max(30),
  area: z.enum(["any", ...TABLE_AREAS]),
});
const rangeInput = z.object({
  date_from: dateSchema,
  date_to: dateSchema,
  time_from: z.string().nullable(),
  time_to: z.string().nullable(),
  party_size: z.number().int().min(1).max(30),
  area: z.enum(["any", ...TABLE_AREAS]),
  duration_minutes: z.number().int().min(30).max(720).nullable(),
  weekdays: z.array(z.enum(WEEKDAYS)).max(7).nullable(),
});
const opInput = z.object({
  type: z.enum(["create", "update", "delete"]),
  id: z.string().max(64).nullable(),
  group_key: z.string().max(64).nullable(),
  table_id: z.string().max(32).nullable(),
  reservation_date: z.string().max(10).nullable(),
  start_time: z.string().max(5).nullable(),
  end_time: z.string().max(5).nullable(),
  guest_name: z.string().max(100).nullable(),
  party_size: z.number().int().nullable(),
  status: z.enum(RESERVATION_STATUSES).nullable(),
  notes: z.string().max(500).nullable(),
});
const proposeInput = z.object({ summary: z.string().min(1).max(200), operations: z.array(opInput).min(1).max(20) });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ToolContext = {
  db: Db;
  tables: RestaurantTable[];
  /** 店舗の今日（YYYY-MM-DD） */
  today: string;
  nowMinutes: (date: string) => number | null;
};

export type ToolOutcome = { content: string; isError: boolean; proposal?: AiProposal };

async function loadDates(db: Db, dates: string[]): Promise<Reservation[]> {
  if (dates.length === 0) return [];
  const rows = await db
    .select()
    .from(reservations)
    .where(inArray(reservations.reservationDate, dates))
    .orderBy(asc(reservations.startTime), asc(reservations.tableId));
  return rows.map(toReservation);
}

async function loadRange(db: Db, from: string, to: string): Promise<Reservation[]> {
  const rows = await db
    .select()
    .from(reservations)
    .where(and(gte(reservations.reservationDate, from), lte(reservations.reservationDate, to)));
  return rows.map(toReservation);
}

/** AI に返す予約の形（トークン節約のため短いキー・必要な項目だけ） */
function compact(r: Reservation) {
  return {
    id: r.id,
    table: r.tableId,
    group: r.groupId,
    date: r.reservationDate,
    time: `${r.startTime}-${r.endTime}`,
    guest: r.guestName,
    party: r.partySize,
    // AI が回答にそのまま書き写すので、表示名（確定・仮予約など）で渡す
    status: STATUS_LABEL[r.status],
    notes: r.notes,
    by: r.createdBy,
  };
}

export async function executeTool(name: string, rawInput: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const ok = (value: unknown): ToolOutcome => ({ content: JSON.stringify(value), isError: false });
  const fail = (message: string): ToolOutcome => ({ content: message, isError: true });

  switch (name) {
    case "list_reservations": {
      const input = dateInput.safeParse(rawInput);
      if (!input.success) return fail("date は YYYY-MM-DD で指定してください");
      const rs = await loadDates(ctx.db, [input.data.date]);
      return ok({ date: input.data.date, reservations: rs.map(compact) });
    }
    case "find_available_tables": {
      const input = availabilityInput.safeParse(rawInput);
      if (!input.success) return fail(`入力が不正です: ${input.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      const q = input.data;
      const rs = await loadDates(ctx.db, [q.date]);
      const result = findAvailableTables(rs, ctx.tables, {
        date: q.date,
        startTime: q.start_time,
        endTime: q.end_time,
        partySize: q.party_size,
        area: q.area === "any" ? null : q.area,
      });
      if (!result.ok) return fail(result.reason);
      return ok({
        single: result.single.map((t) => ({ id: t.id, name: t.name, capacity: t.capacity, area: t.area })),
        combined: result.combined,
      });
    }
    case "search_availability": {
      const input = rangeInput.safeParse(rawInput);
      if (!input.success) return fail(`入力が不正です: ${input.error.issues.map((i) => i.path.join(".")).join(", ")}`);
      const q = input.data;
      // 期間チェックより先に DB を読まないよう、検索条件は先に検証する
      const query = {
        dateFrom: q.date_from,
        dateTo: q.date_to,
        timeFrom: q.time_from,
        timeTo: q.time_to,
        partySize: q.party_size,
        area: q.area === "any" ? null : q.area,
        durationMinutes: q.duration_minutes,
        weekdays: q.weekdays,
      };
      const now = { today: ctx.today, minutes: ctx.nowMinutes(ctx.today) ?? 0 };
      const precheck = searchAvailability([], ctx.tables, query, now);
      if (!precheck.ok) return fail(precheck.reason);
      const rs = await loadRange(ctx.db, precheck.dateFrom, precheck.dateTo);
      const result = searchAvailability(rs, ctx.tables, query, now);
      if (!result.ok) return fail(result.reason);
      return { content: formatAvailability(result), isError: false };
    }
    case "get_day_summary": {
      const input = dateInput.safeParse(rawInput);
      if (!input.success) return fail("date は YYYY-MM-DD で指定してください");
      const rs = await loadDates(ctx.db, [input.data.date]);
      const s = summarizeDay(rs, ctx.nowMinutes(input.data.date));
      return ok({
        bookings: s.bookings,
        guests: s.guests,
        byPeriod: s.byPeriod,
        byStatus: Object.fromEntries(Object.entries(s.byStatus).map(([k, n]) => [STATUS_LABEL[k as keyof typeof STATUS_LABEL], n])),
        peak: s.peak,
        occupancy: s.occupancy.filter((o) => o.tables > 0),
        inUse: s.inUse,
        attention: s.attention,
      });
    }
    case "propose_changes": {
      const input = proposeInput.safeParse(rawInput);
      if (!input.success) return fail(`入力が不正です: ${input.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(" / ")}`);
      const ops: AiOperationInput[] = input.data.operations;
      // 対象の予約と、関係する日付の予約をまとめて読む（重複チェックに必要）
      const ids = ops.flatMap((o) => (o.id && UUID.test(o.id) ? [o.id] : []));
      const targets = ids.length ? (await ctx.db.select().from(reservations).where(inArray(reservations.id, ids))).map(toReservation) : [];
      const dates = new Set([
        ...targets.map((r) => r.reservationDate),
        ...ops.flatMap((o) => (o.reservation_date && dateSchema.safeParse(o.reservation_date).success ? [o.reservation_date] : [])),
      ]);
      const current = await loadDates(ctx.db, [...dates]);
      const plan = planAiProposal(current, ctx.tables, input.data.summary, ops, {
        now: new Date().toISOString(),
        newId: () => crypto.randomUUID(),
      });
      if (!plan.ok) return fail(`提案を受け付けられませんでした。次の点を直して再度 propose_changes を呼んでください:\n- ${plan.problems.join("\n- ")}`);
      const warnings = plan.proposal.warnings.map((w) => w.kind);
      return {
        content: JSON.stringify({
          status: "proposed",
          message: "提案をスタッフの画面に表示しました。まだ保存されていません。スタッフが確認して適用します。",
          changes: plan.proposal.changes.length,
          warnings,
        }),
        isError: false,
        proposal: plan.proposal,
      };
    }
    default:
      return fail(`不明なツール: ${name}`);
  }
}

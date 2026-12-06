"use client";

import {
  RESERVATION_STATUSES,
  applyOperations,
  reservationInputSchema,
  validateChanges,
  type Reservation,
  type ReservationOperation,
  type ReservationPatch,
  type ReservationStatus,
  type RestaurantTable,
  type ValidationIssue,
} from "@sekipita/shared";
import { AlertTriangle, Ban, Link2, Loader2, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { describeApiError, ISSUE_TEXT } from "@/lib/api/errors";
import { useReservationOps, useReservations } from "@/lib/api/queries";
import { useNotifyDone } from "@/lib/board/use-undo";
import { STATUS_LABEL } from "@/lib/design/status";
import { useBoardStore } from "@/lib/store/board";
import { defaultEndTime, endTimeOptions, startTimeOptions } from "@/lib/timeline/slots";
import { cn } from "@/lib/utils";

type FormState = {
  guestName: string;
  partySize: string;
  reservationDate: string;
  startTime: string;
  endTime: string;
  tableId: string;
  status: ReservationStatus;
  notes: string;
};

const FIELD_KEYS = ["guestName", "partySize", "reservationDate", "startTime", "endTime", "tableId", "status", "notes"] as const;

/** ボード全体で1つだけ置く予約エディタ。開閉と対象はストアで管理する */
export function ReservationEditor({ tables, reservations }: { tables: RestaurantTable[]; reservations: Reservation[] }) {
  const editor = useBoardStore((s) => s.editor);
  const closeEditor = useBoardStore((s) => s.closeEditor);

  // 楽観的更新で一覧から消えても（削除中・別日に移動中）フォームは保存中の内容を表示し続ける
  const [kept, setKept] = useState<{ target: Reservation; group: Reservation[] } | null>(null);
  const found = editor?.mode === "edit" ? reservations.find((r) => r.id === editor.reservationId) : undefined;
  if (found && found !== kept?.target) {
    setKept({ target: found, group: found.groupId ? reservations.filter((r) => r.groupId === found.groupId) : [found] });
  }
  const snapshot = editor?.mode === "edit" && kept?.target.id === editor.reservationId ? kept : null;
  const target = snapshot?.target;
  // フォームの初期化は開いた対象ごとに1回（key で作り直す）
  const formKey = editor ? (editor.mode === "edit" ? `edit:${editor.reservationId}` : `create:${JSON.stringify(editor.defaults)}`) : "closed";

  return (
    <Sheet open={editor !== null} onOpenChange={(open) => !open && closeEditor()}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        {editor?.mode === "edit" && !target ? (
          <>
            <SheetHeader>
              <SheetTitle>予約が見つかりません</SheetTitle>
              <SheetDescription>削除されたか、別の日付に移動された可能性があります。</SheetDescription>
            </SheetHeader>
            <SheetFooter>
              <Button variant="outline" onClick={closeEditor}>
                閉じる
              </Button>
            </SheetFooter>
          </>
        ) : editor ? (
          <EditorForm
            key={formKey}
            tables={tables}
            target={target}
            group={snapshot?.group ?? []}
            initial={
              target
                ? {
                    guestName: target.guestName,
                    partySize: String(target.partySize),
                    reservationDate: target.reservationDate,
                    startTime: target.startTime,
                    endTime: target.endTime,
                    tableId: target.tableId,
                    status: target.status,
                    notes: target.notes,
                  }
                : (() => {
                    const d = editor.mode === "create" ? editor.defaults : { reservationDate: "" };
                    const start = d.startTime ?? "19:00";
                    return {
                      guestName: "",
                      partySize: "2",
                      reservationDate: d.reservationDate,
                      startTime: start,
                      endTime: defaultEndTime(start),
                      tableId: d.tableId ?? tables[0]?.id ?? "",
                      status: "confirmed" as const,
                      notes: "",
                    };
                  })()
            }
            onDone={closeEditor}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function EditorForm({
  tables,
  target,
  group,
  initial,
  onDone,
}: {
  tables: RestaurantTable[];
  target: Reservation | undefined;
  group: Reservation[];
  initial: FormState;
  onDone: () => void;
}) {
  const isEdit = Boolean(target);
  const isGroup = group.length > 1;
  const [form, setForm] = useState<FormState>(initial);
  const [newId] = useState(() => crypto.randomUUID());
  const [serverError, setServerError] = useState<{ title: string; details: string[] } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // 入力エラーは触った項目だけに出す（開いた直後の空欄を責めない）
  const [touched, setTouched] = useState<ReadonlySet<keyof FormState>>(new Set());
  const setDate = useBoardStore((s) => s.setDate);

  const ops = useReservationOps();
  const notifyDone = useNotifyDone();
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const saving = pending !== null;

  // 入力中の日付の予約（別の日に移す場合もその日の空きで検証する）
  const dayQuery = useReservations(form.reservationDate);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => {
      const next = { ...f, [key]: value };
      // 開始を変えたら終了が範囲外にならないよう補正
      if (key === "startTime" && !endTimeOptions(next.startTime).includes(next.endTime)) {
        next.endTime = defaultEndTime(next.startTime);
      }
      return next;
    });
    setTouched((t) => (t.has(key) ? t : new Set(t).add(key)));
    setServerError(null);
  };

  const patch: ReservationPatch = useMemo(
    () => (target ? patchOf({ ...form, partySize: Number(form.partySize) }, target, isGroup) : {}),
    [form, target, isGroup],
  );

  // --- 入力チェック（形式）と業務ルール（重複・営業時間・定員）をサーバーと同じロジックで ---
  const check = useMemo(() => {
    const parsed = reservationInputSchema.safeParse({ ...form, partySize: Number(form.partySize), groupId: target?.groupId ?? null });
    if (!parsed.success) {
      const fieldErrors: Partial<Record<keyof FormState, string>> = {};
      for (const i of parsed.error.issues) fieldErrors[i.path[0] as keyof FormState] ??= i.message;
      return { fieldErrors, blocking: [] as ValidationIssue[], warnings: [] as ValidationIssue[], alternatives: [] as RestaurantTable[] };
    }
    const base = dedupe([...(dayQuery.data ?? []), ...group]);
    const evaluate = (data: typeof parsed.data) => {
      const op: ReservationOperation = target
        ? { type: "update", id: target.id, expectedVersion: target.version, patch: patchOf(data, target, isGroup) }
        : { type: "create", id: newId, data };
      const applied = applyOperations(base, [op], { now: new Date().toISOString(), newId: () => newId, checkVersion: false });
      const touched = [...applied.created, ...applied.updated].map((r) => r.id);
      return validateChanges(applied.next, tables, touched);
    };
    const { blocking, warnings } = evaluate(parsed.data);
    // 保存できない・定員オーバーなら、そのまま入れられる別の席を提案
    const alternatives =
      !isGroup && (blocking.length || warnings.length)
        ? tables.filter((t) => {
            if (t.id === parsed.data.tableId || t.capacity < parsed.data.partySize) return false;
            const r = evaluate({ ...parsed.data, tableId: t.id });
            return r.blocking.length === 0 && r.warnings.length === 0;
          })
        : [];
    return { fieldErrors: {}, blocking, warnings, alternatives: alternatives.slice(0, 4) };
  }, [form, target, group, isGroup, dayQuery.data, tables, newId]);

  const errorOf = (key: keyof FormState) => (touched.has(key) ? check.fieldErrors[key] : undefined);
  const hasFieldErrors = Object.keys(check.fieldErrors).length > 0;
  const unchanged = isEdit && Object.keys(patch).length === 0;
  const canSave = !hasFieldErrors && check.blocking.length === 0 && !unchanged && !saving && !dayQuery.isPending;

  const save = async () => {
    setPending("save");
    try {
      if (target) {
        const res = await ops.mutateAsync({
          operations: [{ type: "update", id: target.id, expectedVersion: target.version, patch }],
          label: `${target.guestName} 様の予約を編集`,
        });
        notifyDone("予約を更新しました", res, `${form.guestName} 様`);
      } else {
        const res = await ops.mutateAsync({
          operations: [{ type: "create", id: newId, data: { ...form, partySize: Number(form.partySize), groupId: null } }],
          label: `${form.guestName} 様の予約を作成`,
        });
        notifyDone("予約を作成しました", res, `${form.guestName} 様 ${form.startTime}–${form.endTime}`);
      }
      if (form.reservationDate !== initial.reservationDate) setDate(form.reservationDate);
      onDone();
    } catch (e) {
      setServerError(describeApiError(e));
    } finally {
      setPending(null);
    }
  };

  const doDelete = async () => {
    if (!target) return;
    setPending("delete");
    try {
      const res = await ops.mutateAsync({
        operations: [{ type: "delete", id: target.id, expectedVersion: target.version }],
        label: `${target.guestName} 様の予約を削除`,
      });
      notifyDone("予約を削除しました", res, `${target.guestName} 様${isGroup ? `（${group.length}卓分）` : ""}`);
      setPending(null);
      onDone();
    } catch (e) {
      setPending(null);
      setConfirmDelete(false);
      setServerError(describeApiError(e));
    }
  };

  const issues = [...check.blocking, ...check.warnings];

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void save();
      }}
    >
      <SheetHeader className="border-b">
        <SheetTitle>{isEdit ? "予約を編集" : "予約を作成"}</SheetTitle>
        <SheetDescription>
          {isEdit ? `${target!.guestName} 様` : "空き状況はリアルタイムにチェックされます"}
          {target?.createdBy === "ai" && <span className="ml-2 rounded bg-ai-subtle px-1.5 py-0.5 text-[11px] text-ai-foreground">AIが作成</span>}
        </SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="顧客名" htmlFor="guestName" error={errorOf("guestName")}>
            <Input id="guestName" autoFocus={!isEdit} value={form.guestName} onChange={(e) => set("guestName", e.target.value)} placeholder="山田 太郎" />
          </Field>
          <Field label="人数" htmlFor="partySize" error={errorOf("partySize")}>
            <Input id="partySize" type="number" min={1} max={30} inputMode="numeric" value={form.partySize} onChange={(e) => set("partySize", e.target.value)} />
          </Field>
        </div>

        <Field label="日付" htmlFor="reservationDate" error={errorOf("reservationDate")}>
          <Input id="reservationDate" type="date" value={form.reservationDate} onChange={(e) => set("reservationDate", e.target.value)} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="開始" htmlFor="startTime">
            <Select value={form.startTime} onValueChange={(v) => set("startTime", v)}>
              <SelectTrigger id="startTime" className="tabular w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {startTimeOptions().map((t) => (
                  <SelectItem key={t} value={t} className="tabular">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="終了" htmlFor="endTime" error={errorOf("endTime")}>
            <Select value={form.endTime} onValueChange={(v) => set("endTime", v)}>
              <SelectTrigger id="endTime" className="tabular w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {endTimeOptions(form.startTime).map((t) => (
                  <SelectItem key={t} value={t} className="tabular">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        <Field label="席" htmlFor="tableId">
          {isGroup ? (
            <div className="flex h-8 items-center gap-1.5 rounded-lg border bg-muted px-2.5 text-sm">
              <Link2 className="size-4 text-muted-foreground" />
              {group.map((g) => g.tableId).sort().join(" + ")}（結合予約）
            </div>
          ) : (
            <Select value={form.tableId} onValueChange={(v) => set("tableId", v)}>
              <SelectTrigger id="tableId" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tables.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}（{t.capacity}名）
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {isGroup && <p className="text-[11px] text-muted-foreground">時間・人数などの変更は結合している全卓に反映されます</p>}
        </Field>

        <Field label="ステータス">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={form.status}
            onValueChange={(v) => v && set("status", v as ReservationStatus)}
            className="w-full"
          >
            {RESERVATION_STATUSES.map((s) => (
              <ToggleGroupItem key={s} value={s} className="flex-1">
                {STATUS_LABEL[s]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>

        <Field label="備考" htmlFor="notes" error={errorOf("notes")}>
          <Textarea id="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="アレルギー・記念日・席の希望など" />
        </Field>

        {issues.length > 0 && (
          <div
            role="alert"
            className={cn(
              "space-y-1 rounded-lg border p-3 text-sm",
              check.blocking.length ? "border-conflict-border bg-conflict text-conflict-foreground" : "border-warning-border bg-warning text-warning-foreground",
            )}
          >
            {[...new Set(issues.map((i) => i.kind))].map((kind) => (
              <p key={kind} className="flex items-center gap-1.5 font-medium">
                {check.blocking.some((b) => b.kind === kind) ? <Ban className="size-4" /> : <AlertTriangle className="size-4" />}
                {ISSUE_TEXT[kind]}
                {kind === "over_capacity" && "（警告のみ・保存できます）"}
              </p>
            ))}
            {check.alternatives.length > 0 && (
              <div className="pt-1">
                <p className="mb-1.5 text-xs">この時間に空いている席：</p>
                <div className="flex flex-wrap gap-1.5">
                  {check.alternatives.map((t) => (
                    <Button key={t.id} type="button" variant="outline" size="xs" className="bg-background text-foreground" onClick={() => set("tableId", t.id)}>
                      {t.name}（{t.capacity}名）
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {serverError && (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
            <p className="font-semibold">{serverError.title}</p>
            {serverError.details.map((d) => (
              <p key={d}>{d}</p>
            ))}
          </div>
        )}
      </div>

      <SheetFooter className="flex-row items-center border-t">
        {isEdit && (
          <Button type="button" variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={saving}>
            <Trash2 /> 削除
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onDone} className={cn(!isEdit && "ml-auto")}>
          閉じる
        </Button>
        <Button type="submit" disabled={!canSave}>
          {pending === "save" && <Loader2 className="animate-spin" />}
          {isEdit ? "保存" : "作成"}
        </Button>
      </SheetFooter>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>予約を削除しますか？</DialogTitle>
            <DialogDescription>
              {target?.guestName} 様（{target?.startTime}–{target?.endTime}）の予約を削除します。
              {isGroup && `結合している${group.length}卓分がまとめて削除されます。`}
              来店しない場合は「キャンセル」ステータスにすると履歴が残ります。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">やめる</Button>
            </DialogClose>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDelete(false);
                set("status", "cancelled");
              }}
            >
              キャンセル扱いにする
            </Button>
            <Button variant="destructive" onClick={doDelete} disabled={saving}>
              {pending === "delete" && <Loader2 className="animate-spin" />}
              削除する
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function Field({ label, htmlFor, error, children }: { label: string; htmlFor?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** 変更されたフィールドだけを PATCH にする（結合予約の席は個別に変えられないので除外） */
function patchOf(data: Pick<Reservation, (typeof FIELD_KEYS)[number]>, target: Reservation, isGroup: boolean): ReservationPatch {
  const p: Record<string, unknown> = {};
  for (const k of FIELD_KEYS) if (data[k] !== target[k]) p[k] = data[k];
  if (isGroup) delete p.tableId;
  return p as ReservationPatch;
}

function dedupe(rs: Reservation[]) {
  return [...new Map(rs.map((r) => [r.id, r])).values()];
}

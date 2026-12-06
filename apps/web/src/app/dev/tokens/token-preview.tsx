"use client";

import { RESERVATION_STATUSES } from "@sekipita/shared";
import { Plus, RotateCcw, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ReservationBlock } from "@/components/board/reservation-block";
import { StatusBadge } from "@/components/board/status-badge";
import { SummaryTile } from "@/components/board/summary-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { GRID_DENSITY, gridCssVars } from "@/lib/design/grid";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Swatch({ className, name, note }: { className: string; name: string; note?: string }) {
  return (
    <div className="space-y-1">
      <div className={`h-12 rounded-md border ${className}`} />
      <div className="font-mono text-[11px] leading-tight">{name}</div>
      {note && <div className="text-[11px] text-muted-foreground">{note}</div>}
    </div>
  );
}

const SEMANTIC = [
  { c: "bg-background", n: "background" },
  { c: "bg-foreground", n: "foreground" },
  { c: "bg-primary", n: "primary", note: "藍" },
  { c: "bg-secondary", n: "secondary" },
  { c: "bg-muted", n: "muted" },
  { c: "bg-muted-foreground", n: "muted-foreground" },
  { c: "bg-border", n: "border" },
  { c: "bg-ring", n: "ring" },
  { c: "bg-destructive", n: "destructive" },
];

const DOMAIN = [
  { c: "bg-status-confirmed border-status-confirmed-border", n: "status-confirmed", note: "確定" },
  { c: "bg-status-tentative border-status-tentative-border border-dashed", n: "status-tentative", note: "仮予約" },
  { c: "bg-status-seated border-status-seated-border", n: "status-seated", note: "来店済" },
  { c: "bg-status-cancelled border-status-cancelled-border", n: "status-cancelled", note: "キャンセル" },
  { c: "bg-conflict border-conflict-border", n: "conflict", note: "重複・時間外" },
  { c: "bg-warning border-warning-border", n: "warning", note: "定員超過" },
  { c: "bg-ai", n: "ai", note: "AI操作" },
  { c: "bg-ai-subtle border-ai-highlight", n: "ai-subtle", note: "AI提案の背景" },
  { c: "bg-now-line", n: "now-line", note: "現在時刻" },
];

/** トークン確認用のミニタイムライン（実装予定のグリッドの縮小版） */
function MiniTimeline() {
  const m = GRID_DENSITY.compact;
  const x = (slot: number) => slot * m.slotWidth;
  const rows = [
    { name: "T1 窓際ペア", meta: "2名・窓際", blocks: [{ s: 0, e: 3, el: <ReservationBlock guestName="佐藤 花子" partySize={2} status="seated" /> }, { s: 9, e: 13, el: <ReservationBlock guestName="伊藤 健太" partySize={2} status="confirmed" markers={["anniversary"]} /> }] },
    { name: "T2 窓際ペア", meta: "2名・窓際", blocks: [{ s: 13, e: 16, el: <ReservationBlock guestName="井上 真理" partySize={2} status="confirmed" /> }, { s: 14, e: 17, el: <ReservationBlock guestName="松本 亮" partySize={2} status="tentative" validation="conflict" ghost /> }] },
    { name: "P1 個室", meta: "6名・個室", blocks: [{ s: 2, e: 6, el: <ReservationBlock guestName="田中 由美" partySize={5} status="tentative" markers={["note"]} /> }, { s: 11, e: 16, el: <ReservationBlock guestName="中村 商事 様" partySize={7} status="confirmed" validation="warning" createdByAi /> }] },
  ];
  const lunchSlots = 7; // 11:30–15:00
  const bandLeft = x(lunchSlots);
  const dinnerLeft = bandLeft + m.breakBandWidth;
  const pos = (slot: number) => (slot < lunchSlots ? x(slot) : dinnerLeft + x(slot - lunchSlots));
  const nowLeft = dinnerLeft + x(3.5); // 18:45

  return (
    <div className="overflow-x-auto rounded-lg border" style={gridCssVars("compact")}>
      <div className="relative w-max">
        {rows.map((row) => (
          <div key={row.name} className="flex border-b last:border-b-0" style={{ height: "var(--row-height)" }}>
            <div className="flex shrink-0 flex-col justify-center border-r px-3" style={{ width: "var(--table-column-width)" }}>
              <span className="text-sm font-semibold">{row.name}</span>
              <span className="text-[11px] text-muted-foreground">{row.meta}</span>
            </div>
            <div className="relative" style={{ width: dinnerLeft + x(12) }}>
              <div
                aria-hidden
                className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,var(--break-band)_0_4px,transparent_4px_8px)] bg-break-band/40"
                style={{ left: bandLeft, width: "var(--break-band-width)" }}
              />
              {row.blocks.map((b, i) => (
                <div key={i} className="absolute inset-y-1" style={{ left: pos(b.s) + 2, width: pos(b.e) - pos(b.s) - 4 }}>
                  {b.el}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-now-line"
          style={{ left: `calc(var(--table-column-width) + ${nowLeft}px)` }}
        />
      </div>
    </div>
  );
}

export function TokenPreview() {
  const [highlightKey, setHighlightKey] = useState(0);

  return (
    <div className="space-y-10">
      <Section title="カラー：セマンティック" description="shadcn/ui のトークン。ベース Zinc / Primary 藍">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
          {SEMANTIC.map((s) => (
            <Swatch key={s.n} className={s.c} name={s.n} note={s.note} />
          ))}
        </div>
      </Section>

      <Section title="カラー：ドメイン" description="予約ステータス・検証・AI・グリッド。業務上の意味を持つ色は必ずここ経由で使う">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
          {DOMAIN.map((s) => (
            <Swatch key={s.n} className={s.c} name={s.n} note={s.note} />
          ))}
        </div>
      </Section>

      <Section title="タイポグラフィ" description="Inter（英数字）+ Noto Sans JP。時刻・人数は tabular-nums で桁揃え">
        <div className="space-y-2 rounded-lg border p-4">
          <p className="text-2xl font-bold">SekiPita 予約ボード 24px Bold</p>
          <p className="text-lg font-bold">セクション見出し 18px Bold</p>
          <p className="text-sm">本文 14px：本日のディナーは 7件・22名のご予約です。</p>
          <p className="text-xs text-muted-foreground">補足 12px：最終更新 18:45</p>
          <p className="tabular text-sm">
            tabular: 11:30–13:00 / 19:00–21:30 / 2名 / 12名
          </p>
        </div>
      </Section>

      <Section title="予約ブロック" description="グリッドの主役。ステータス・マーカー・検証・選択・AI の各状態">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {RESERVATION_STATUSES.map((s) => (
            <div key={s} className="h-12">
              <ReservationBlock guestName="伊藤 健太" partySize={2} status={s} timeLabel="18:00–20:00" />
            </div>
          ))}
          <div className="h-12">
            <ReservationBlock guestName="渡辺 さくら" partySize={3} status="confirmed" markers={["allergy", "note"]} />
          </div>
          <div className="h-12">
            <ReservationBlock guestName="山本 大輔" partySize={6} status="confirmed" markers={["group"]} />
          </div>
          <div className="h-12">
            <ReservationBlock guestName="井上 真理" partySize={2} status="confirmed" selected />
          </div>
          <div className="h-12">
            <ReservationBlock guestName="松本 亮" partySize={2} status="tentative" validation="conflict" ghost timeLabel="重複" />
          </div>
          <div className="h-12">
            <ReservationBlock guestName="中村 商事 様" partySize={7} status="confirmed" validation="warning" timeLabel="定員超過" />
          </div>
          <div className="h-12">
            <ReservationBlock key={highlightKey} guestName="森 法律事務所 様" partySize={5} status="tentative" createdByAi aiHighlight />
          </div>
          <div className="col-span-2 flex items-center">
            <Button variant="outline" size="sm" onClick={() => setHighlightKey((k) => k + 1)}>
              <RotateCcw /> AI適用ハイライトを再生
            </Button>
          </div>
        </div>
      </Section>

      <Section title="ミニタイムライン" description="グリッド寸法トークン（スロット幅 44px / 行高 52px / 休憩帯 24px）・現在時刻ライン">
        <MiniTimeline />
      </Section>

      <Section title="サマリー" description="今日の予約状況">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          <SummaryTile label="本日の予約" value="11件 / 34名" sub="ランチ 4件・ディナー 7件" />
          <SummaryTile label="ステータス" value="来店済 6・確定 4" sub="仮予約 1・キャンセル 0">
            <div aria-hidden className="mt-1.5 flex h-1.5 overflow-hidden rounded-full">
              <span className="flex-6 bg-status-seated-border" />
              <span className="flex-4 bg-primary" />
              <span className="flex-1 bg-status-tentative-border" />
            </div>
          </SummaryTile>
          <SummaryTile label="いま利用中（18:45）" value="2 / 8卓" sub="ピーク 19:30–21:00" />
          <SummaryTile label="次の来店" value="19:00 山本 6名" sub="T4+T5 結合・他1件" />
          <SummaryTile label="要確認" value="仮予約 1・アレルギー 1" sub="記念日・誕生日 2" tone="warning" />
        </div>
      </Section>

      <Section title="コントロール" description="shadcn/ui コンポーネント（nova プリセット）">
        <div className="space-y-4 rounded-lg border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button>
              <Plus /> 予約を追加
            </Button>
            <Button variant="secondary">セカンダリ</Button>
            <Button variant="outline">アウトライン</Button>
            <Button variant="ghost">ゴースト</Button>
            <Button variant="destructive">一括キャンセル</Button>
            <Button className="bg-ai text-white hover:bg-ai/90">適用（AI提案）</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>デフォルト</Badge>
            <Badge variant="secondary">セカンダリ</Badge>
            <Badge variant="outline">アウトライン</Badge>
            <Badge className="bg-ai-subtle text-ai-foreground">AI作成</Badge>
            {RESERVATION_STATUSES.map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="guest">顧客名</Label>
              <Input id="guest" placeholder="山田 太郎" className="w-48" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="search">検索</Label>
              <div className="relative">
                <Search className="absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="search" placeholder="顧客名・備考" className="w-56 pl-8" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>ステータス</Label>
              <Select defaultValue="active">
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">キャンセル以外</SelectItem>
                  <SelectItem value="all">すべて</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2 pb-2">
              <Checkbox id="done" defaultChecked />
              <Label htmlFor="done">終了した予約も表示</Label>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <ToggleGroup type="single" defaultValue="all" variant="outline">
              <ToggleGroupItem value="all">すべて</ToggleGroupItem>
              <ToggleGroupItem value="lunch">ランチ</ToggleGroupItem>
              <ToggleGroupItem value="dinner">ディナー</ToggleGroupItem>
            </ToggleGroup>
            <Tabs defaultValue="timeline">
              <TabsList>
                <TabsTrigger value="timeline">タイムライン</TabsTrigger>
                <TabsTrigger value="list">一覧</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>
      </Section>

      <Section title="トースト" description="保存成功時の Undo / 失敗時のリトライ導線">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() =>
              toast.success("予約を移動しました", {
                description: "伊藤 健太 様 → T1 18:00",
                action: { label: "元に戻す", onClick: () => toast("元に戻しました") },
              })
            }
          >
            成功 + 元に戻す
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.error("保存できませんでした", {
                description: "他の操作で更新されています。最新の状態を読み込み直しました。",
                action: { label: "再試行", onClick: () => {} },
              })
            }
          >
            競合エラー + 再試行
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast("AIの提案を適用しました（2件）", {
                icon: <span className="size-2 rounded-full bg-ai" />,
                action: { label: "元に戻す", onClick: () => {} },
              })
            }
          >
            AI適用
          </Button>
        </div>
      </Section>
    </div>
  );
}

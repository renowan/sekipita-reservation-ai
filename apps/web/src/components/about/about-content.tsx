"use client";

import { ArrowLeft, ArrowRight, ExternalLink, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const REPO_URL = "https://github.com/renowan/sekipita-reservation-ai";

const STACK = [
  {
    layer: "フロントエンド",
    tech: "Next.js 16（App Router）・React 19",
    why: "画面は予約ボードと、このページの2つ。/api/* を API へ転送して同じオリジンに見せ、HttpOnly Cookie でログインを保つ",
  },
  {
    layer: "UI",
    tech: "Tailwind CSS v4・shadcn/ui（Radix）",
    why: "アクセシブルな部品を土台に、色や余白はデザイントークンで統一。キーボードだけでも予約を操作できる",
  },
  {
    layer: "状態管理",
    tech: "TanStack Query・Zustand",
    why: "サーバーのデータ（予約・席）は TanStack Query でキャッシュし、楽観的更新とロールバックを行う。選択・ドラッグ・AI の会話など画面の状態は Zustand",
  },
  {
    layer: "API",
    tech: "Hono on Cloudflare Workers",
    why: "軽量で、エッジで動く。入力は zod で検証し、AI の利用回数は Workers の Rate Limiting で制限する",
  },
  {
    layer: "データベース",
    tech: "Neon（Postgres）・Drizzle ORM",
    why: "サーバーレスの Postgres。開発用と本番用をブランチで分けている。クエリとマイグレーションは Drizzle で型付き",
  },
  {
    layer: "AI",
    tech: "Claude API（Tool Use）・@anthropic-ai/sdk",
    why: "モデルがツールで予約台帳を確かめてから答える。API キーは Workers のシークレットにだけ置き、ブラウザからは呼ばない",
  },
  {
    layer: "共有ロジック",
    tech: "packages/shared（zod・純粋関数）",
    why: "予約操作の適用・検証・Undo の生成・集計・空席検索を、web と API で同じコードで動かす",
  },
  {
    layer: "テスト・品質",
    tech: "Vitest・TypeScript・ESLint",
    why: "共有ロジックと画面のロジックを単体テストで確かめる。pnpm のモノレポで、型チェックは全体を通す",
  },
  {
    layer: "ホスティング",
    tech: "Vercel（Web）・Cloudflare Workers（API）",
    why: "Next の新しい機能をそのまま使える Vercel と、エッジで動く Workers の組み合わせ",
  },
];

const AI_TOOLS = [
  { name: "list_reservations", desc: "指定日の予約一覧" },
  { name: "find_available_tables", desc: "日時・人数で空いている席（結合席の候補も）" },
  { name: "search_availability", desc: "最大31日の期間で空席をまとめて検索。判定はサーバーで行い、結果だけを返す" },
  { name: "get_day_summary", desc: "件数・ピーク時間帯・要確認事項などの集計" },
  { name: "propose_changes", desc: "予約の作成・変更・削除を提案する（保存はしない）" },
];

const AI_FLOW = [
  "スタッフの依頼を、表示中の日付と一緒に API へ送る",
  "API がログイン・入力・利用回数を確かめ、Claude にツールの一覧と依頼を渡す",
  "Claude が「どのツールを呼ぶか」を返し、API が DB を読んで結果を返す。これを答えが出るまで繰り返す（1回の依頼で最大6回）",
  "予約を変える依頼なら、Claude は propose_changes で変更案を作る。API が重複・営業時間・席の存在を検証し、問題があれば作り直させる",
  "変更案は盤面に点線でプレビューされ、スタッフが「適用」したときに初めて保存される",
];

const AI_POINTS = [
  { title: "AI は書き込めない", body: "変更は提案だけ。保存はスタッフの「適用」で、手動の操作と同じ API を通る。誤った提案や、予約の備考に紛れた指示に AI が従ってしまっても、予約が勝手に変わることはない" },
  { title: "事実はツールで確かめる", body: "空き状況や予約の有無は、記憶や推測ではなく必ずツールで確かめてから答えるよう指示している。期間の空席検索のように重い判定はサーバーで行い、AI には結果だけを渡す" },
  { title: "聞かれた範囲だけに答える", body: "忙しい営業中に一目で読めるよう、頼まれていない一覧や補足は出さない" },
  { title: "コストと濫用の防止", body: "セッションごと・全体の短時間の回数制限と、1日のリクエスト数・トークン数の上限を設けている。システムプロンプトとツール定義はプロンプトキャッシュで再利用する" },
];

const DATA_POINTS = [
  { title: "書き込みは1つの API に集約", body: "手動の操作、まとめての操作、AI の提案、Undo は、すべて同じ「操作の配列」として POST /api/reservations/bulk に送る。サーバーは全操作を適用した結果をまとめて検証し、1つのトランザクションで保存する" },
  { title: "楽観的更新とロールバック", body: "操作はすぐ画面に反映し、保存に失敗したら元に戻す。ドラッグ中も、重複や営業時間外をその場で判定して表示する" },
  { title: "楽観ロック", body: "各予約は version を持つ。ほかの画面や AI の提案のあとで予約が変わっていたら、保存を止めて（409）知らせる" },
  { title: "共有の検証ロジック", body: "検証は packages/shared の同じコードを、ブラウザとサーバーの両方で使う。ドラッグ中の判定と保存時の判定が食い違わない" },
  { title: "Undo", body: "保存した操作ごとに逆の操作を作っておき、⌘Z・トースト・ヘッダーのボタンから戻せる。AI の提案を適用したあとも同じように戻せる" },
];

/** 技術スタック・設計の紹介ページ */
export function AboutContent() {
  // 認証の確認が終わってから描画されるため、URL の #ai などへのスクロールをここで行う
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div className="flex-1 bg-muted/40">
      <header className="sticky top-0 z-10 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-6">
          <p className="text-lg font-bold">SekiPita</p>
          <Button asChild variant="outline" size="sm">
            <Link href="/">
              <ArrowLeft /> 予約ボードに戻る
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-12 px-6 py-10">
        <section className="space-y-3">
          <h1 className="text-2xl font-bold">技術スタック・設計</h1>
          <p className="leading-relaxed text-muted-foreground">
            SekiPita は、レストランの席予約をタイムラインで管理する予約台帳です。右側の AI
            アシスタントに話し言葉で依頼すると、空き状況の確認や混雑の把握、電話メモからの予約登録ができます。AI
            は予約を直接書き換えず、変更はスタッフが確認して適用する「提案」として返します。
          </p>
        </section>

        <Section id="architecture" title="構成">
          <div className="grid items-stretch gap-2 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
            <Node title="ブラウザ" sub="予約ボード" />
            <Arrow />
            <Node title="Vercel" sub="Next.js" note="/api/* を転送" />
            <Arrow />
            <Node title="Cloudflare Workers" sub="Hono" note="認証・検証・利用制限" highlight />
            <Arrow />
            <div className="grid gap-2">
              <Node title="Neon" sub="Postgres" />
              <Node title="Claude API" sub="Tool Use" ai />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            ブラウザは API キーにも DB にも直接触れません。Claude API を呼ぶのは Workers だけです。
          </p>
        </Section>

        <Section id="stack" title="技術スタック">
          <div className="overflow-hidden rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-32 px-4 py-2 font-medium whitespace-nowrap">領域</th>
                  <th className="w-64 px-4 py-2 font-medium">技術</th>
                  <th className="px-4 py-2 font-medium">選んだ理由・使い方</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {STACK.map((s) => (
                  <tr key={s.layer} className="align-top">
                    <td className="px-4 py-3 font-medium whitespace-nowrap">{s.layer}</td>
                    <td className="px-4 py-3">{s.tech}</td>
                    <td className="px-4 py-3 leading-relaxed text-muted-foreground">{s.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="ai" title="AI の設計" icon={<Sparkles className="size-5 text-ai" />}>
          <ol className="space-y-2 rounded-lg border bg-card p-4 text-sm">
            {AI_FLOW.map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ai-subtle text-xs font-semibold text-ai-foreground">
                  {i + 1}
                </span>
                <span className="leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>
          <div>
            <h3 className="mb-2 text-sm font-semibold">AI が使えるツール</h3>
            <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
              {AI_TOOLS.map((t) => (
                <li key={t.name} className="rounded-md border bg-card px-3 py-2">
                  <code className="font-mono text-xs text-ai-foreground">{t.name}</code>
                  <p className="mt-0.5 text-muted-foreground">{t.desc}</p>
                </li>
              ))}
            </ul>
          </div>
          <Points items={AI_POINTS} />
        </Section>

        <Section id="data" title="予約データの扱い">
          <Points items={DATA_POINTS} />
        </Section>

        <Section id="links" title="リンク">
          <ul className="space-y-1.5 text-sm">
            <li>
              <ExtLink href={REPO_URL}>GitHub リポジトリ</ExtLink>
            </li>
            <li>
              <ExtLink href={`${REPO_URL}/wiki`}>Wiki（設計メモ・大規模な商用サービスへの転用）</ExtLink>
            </li>
          </ul>
        </Section>
      </main>
    </div>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Node({ title, sub, note, highlight, ai }: { title: string; sub: string; note?: string; highlight?: boolean; ai?: boolean }) {
  return (
    <div className={cn("flex flex-col justify-center rounded-lg border bg-card px-3 py-2.5 text-center", highlight && "border-primary/40", ai && "border-ai/40 bg-ai-subtle/40")}>
      <p className="text-sm font-semibold">{title}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
      {note && <p className="mt-1 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}

function Arrow() {
  return (
    <div aria-hidden className="flex items-center justify-center text-muted-foreground">
      <ArrowRight className="size-4 rotate-90 md:rotate-0" />
    </div>
  );
}

function Points({ items }: { items: { title: string; body: string }[] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {items.map((p) => (
        <div key={p.title} className="rounded-lg border bg-card p-4">
          <dt className="text-sm font-semibold">{p.title}</dt>
          <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.body}</dd>
        </div>
      ))}
    </dl>
  );
}

function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
      {children}
      <ExternalLink className="size-3.5" />
    </a>
  );
}

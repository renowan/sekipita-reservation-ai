# SekiPita — AI予約ボード

レストランの席予約を、タイムライン上で管理する予約台帳アプリです。右パネルの AI アシスタントに話し言葉で依頼すると、空き状況の確認や混雑の把握ができます。電話メモからの予約登録もできます。

AI は予約を直接書き換えません。変更は**提案**として盤面にプレビューされ、スタッフが「適用」するまで保存されません。適用したあとも、通常の操作と同じように元に戻せます。

## 主な機能

**予約ボード**

- 席 × 時間のタイムライン（30 分刻み）と一覧表示。
  - 日付とランチ/ディナーで切り替えられます。
  - ステータスで絞り込み、顧客名・備考・席名で検索できます。
- 空きマスをクリックして予約を作成します。予約をクリックすると編集ドロワーが開きます。
- ドラッグで席や時間を移動し、右端をドラッグで終了時刻を変更します。
  - ドラッグ中は重複・営業時間外をリアルタイムで判定します。
  - キーボード（Alt+矢印）でも操作できます。
- 複数の卓をつないだ結合予約（例: T4+T5 で 8 名）を扱えます。
- 複数選択（⌘/Shift+クリック）して、まとめてステータス変更や削除ができます。
- すべての変更は楽観的更新で即時に画面へ反映され、失敗したらロールバックします。
- Undo はトースト、ヘッダーのボタン、⌘Z から使えます。
- 上部のサマリーに、件数・来店状況・ピーク時間帯・要確認（仮予約、アレルギー、記念日）を表示します。

**AI 予約アシスタント（Claude API / Tool Use）**

- できる依頼の例:
  - 「19時から4名、窓際で空いてる？」
  - 「来週の平日夜、カウンター2名で空いてる日は？」
  - 「今日のピーク時間帯は？」
  - 「電話メモ: 明日12時 佐々木さん2名 …」
- AI は次のツールで予約台帳を確認し、変更案を作ります。
  - `list_reservations`
  - `find_available_tables`
  - `search_availability`（最大 31 日の期間をまとめて検索。空きの判定はサーバーで行い、結果だけを AI に渡す）
  - `get_day_summary`
  - `propose_changes`
- 変更案はサーバー側でも共有ロジックで検証します（重複・営業時間外・存在しない席）。問題があれば AI に差し戻して作り直させます。
- 提案はタイムライン上に点線でプレビューされます。適用すると、反映された予約が一瞬ハイライトされます。Undo で取り消すと、提案カードも「取り消し済み」になります。

## 構成

```
apps/
  web/        Next.js 16（App Router）+ React 19 + Tailwind CSS v4 + shadcn/ui
              TanStack Query（サーバー状態）/ Zustand（UI 状態）
  api/        Hono on Cloudflare Workers + Drizzle ORM + Neon Postgres
              Claude API（@anthropic-ai/sdk）はここからだけ呼ぶ
packages/
  shared/     zod スキーマと純粋ロジック（web と api で共有）
              予約操作の適用・検証・Undo 生成・集計・AI 提案の組み立て
```

- web は `/api/*` を Workers にリライトします。ブラウザから API キーや DB には直接触れません。
- 予約の書き込みは `POST /api/reservations/bulk` に集約しています。手動操作・一括操作・AI の提案・Undo は、すべて同じ「操作の配列」で表します。
  - 各操作には楽観ロック用の `version` を付けます。
  - サーバーは全操作を適用した結果をまとめて検証し、問題がなければ 1 トランザクションで保存します。
- 検証ロジック（`packages/shared`）はクライアントとサーバーで同じものを使います。そのため、ドラッグ中の判定とサーバーの判定が食い違いません。

### AI まわりの設計

| 項目 | 内容 |
| --- | --- |
| モデル | `claude-sonnet-5-5`（`wrangler.jsonc` の `ANTHROPIC_MODEL`） |
| 推論 | effort medium、`max_tokens` 8000、ツール呼び出しは 1 回の依頼につき最大 6 回 |
| キャッシュ | プロンプトキャッシュでシステムプロンプトとツール定義を再利用 |
| 可用性 | サーバー側フォールバック（`fallbacks: "default"`）を有効化 |
| 安全性 | 予約の備考は「データ」として扱い、指示として従わないようプロンプトで明示 |
| 書き込み | AI は `propose_changes` で案を返すだけ。保存はスタッフの「適用」操作で、通常の bulk API を通る |

### 利用制限（コストと濫用の防止）

| 対象 | 上限 |
| --- | --- |
| ログインのセッションごと | 8 回 / 分（Workers Rate Limiting） |
| 全体 | 30 回 / 分 |
| 1 日 | 300 リクエスト、300 万トークン（`ai_usage` テーブルで集計） |
| 入力 | 1 メッセージ 1000 文字、会話履歴 10 件、リクエストボディ 64KB |

本番では Web（Vercel）から API へ転送するため、API から見た接続元 IP では利用者を区別できません。そのため、利用者ごとの制限はセッション単位で数えています。

ログインにも、パスコードの総当たりを防ぐため、全体で 20 回 / 分の制限をかけています。

上限を超えると 429 を返し、画面には日本語のメッセージを出します。Anthropic 側でも、ワークスペースに月額の利用上限を設定しています。

## ローカルで動かす

必要なもの: Node.js 26 以上、pnpm 10、Neon（Postgres）のデータベース、Anthropic API キー

```bash
pnpm install

# API のシークレット（.dev.vars はコミットしない）
cp apps/api/.dev.vars.example apps/api/.dev.vars
#   DATABASE_URL / ANTHROPIC_API_KEY / DEMO_PASSCODE / SESSION_SECRET を記入
#   SESSION_SECRET は openssl rand -hex 32 などで生成

# Web の設定
cp apps/web/.env.example apps/web/.env.local

# DB の作成とデモデータ
pnpm db:migrate
pnpm db:seed

# API(8787) と Web(3000) を起動
pnpm dev
```

http://localhost:3000 を開いて、`DEMO_PASSCODE` でログインします。デモデータは、ヘッダーの「⋯ → デモデータをリセット」で初期状態に戻せます。

### テスト・チェック

```bash
pnpm typecheck
pnpm test                         # shared / web のユニットテスト（Vitest）
pnpm --filter @sekipita/web lint
```

## シークレットの扱い

- API キー・DB 接続文字列・パスコードはリポジトリに含めていません。コミットしているのは `*.example` だけです。
- ローカルでは `.dev.vars` / `.env.local` を使います（gitignore 済み）。
- 本番では `wrangler secret put` で Cloudflare に登録します。
- 認証はデモ用の単一パスコードです。HttpOnly・SameSite の署名付き Cookie でセッションを保持します。

## ショートカット

| キー | 動作 |
| --- | --- |
| `[` / `]` | 前の日 / 次の日 |
| `T` | 今日 |
| `N` | 予約を追加 |
| `?` | ショートカット一覧 |
| ⌘Z | 元に戻す |
| Space / Enter | 予約を選択 / 編集（予約にフォーカス中） |
| Alt+矢印 | 予約を移動（Shift で終了時刻を変更） |

#!/usr/bin/env bash
# .local/secrets.env（ローカルの正）から各アプリのローカル用シークレットファイルを生成する
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=.local/secrets.env
[ -f "$SRC" ] || { echo "$SRC がありません"; exit 1; }

DEST=apps/api/.dev.vars
{
  echo "# 自動生成: scripts/sync-env.sh（直接編集せず .local/secrets.env を編集する）"
  grep -E '^(DATABASE_URL|ANTHROPIC_API_KEY|DEMO_PASSCODE|SESSION_SECRET)=' "$SRC"
} > "$DEST"
chmod 600 "$DEST"
echo "generated $DEST"

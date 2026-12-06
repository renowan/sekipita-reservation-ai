"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const GROUPS: { title: string; items: [keys: string[], label: string][] }[] = [
  {
    title: "全体",
    items: [
      [["⌘ / Ctrl", "Z"], "元に戻す"],
      [["["], "前日"],
      [["]"], "翌日"],
      [["T"], "今日に戻る"],
      [["N"], "予約を追加"],
      [["Esc"], "選択解除・ドラッグ中止"],
      [["?"], "この一覧を表示"],
    ],
  },
  {
    title: "予約ブロック（フォーカス中）",
    items: [
      [["Enter"], "編集"],
      [["Space"], "選択 / 選択解除"],
      [["Alt", "← / →"], "30分ずらす"],
      [["Alt", "↑ / ↓"], "席を移動"],
      [["Alt", "Shift", "← / →"], "終了時刻を変更"],
    ],
  },
  {
    title: "マウス",
    items: [
      [["ドラッグ"], "時間・席を移動"],
      [["右端をドラッグ"], "終了時刻を変更"],
      [["⌘ / Shift", "クリック"], "複数選択"],
      [["空きマスをクリック"], "その席・時刻で予約を追加"],
    ],
  },
];

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>キーボードショートカット・操作</DialogTitle>
          <DialogDescription>入力欄の編集中は無効です。</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">{g.title}</h3>
              <dl className="grid grid-cols-[11rem_1fr] gap-x-4 gap-y-1.5 text-sm">
                {g.items.map(([keys, label]) => (
                  <div key={label} className="contents">
                    <dt className="flex items-center gap-1">
                      {keys.map((k) => (
                        <kbd key={k} className="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium whitespace-nowrap">
                          {k}
                        </kbd>
                      ))}
                    </dt>
                    <dd>{label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

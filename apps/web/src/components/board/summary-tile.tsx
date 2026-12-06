import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function SummaryTile({
  label,
  value,
  sub,
  tone = "default",
  children,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "default" | "warning";
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border bg-card px-3 py-2",
        tone === "warning" && "border-warning-border bg-warning",
      )}
    >
      <div className={cn("text-[11px] text-muted-foreground", tone === "warning" && "text-warning-foreground")}>
        {label}
      </div>
      <div className="tabular truncate text-base font-bold">{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
      {children}
    </div>
  );
}

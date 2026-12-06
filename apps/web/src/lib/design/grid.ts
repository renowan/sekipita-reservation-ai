import type { CSSProperties } from "react";

/**
 * タイムライングリッドの寸法トークン。
 * ドラッグ時の座標→時刻計算でも使うため TS を正とし、グリッドのルート要素に CSS 変数として注入する。
 */
export const GRID_DENSITY = {
  compact: { slotWidth: 44, rowHeight: 52, breakBandWidth: 24, tableColumnWidth: 168, headerHeight: 32 },
  comfortable: { slotWidth: 56, rowHeight: 64, breakBandWidth: 32, tableColumnWidth: 192, headerHeight: 36 },
} as const;

export type GridDensity = keyof typeof GRID_DENSITY;
export type GridMetrics = (typeof GRID_DENSITY)[GridDensity];

export function gridCssVars(density: GridDensity = "compact"): CSSProperties {
  const m = GRID_DENSITY[density];
  return {
    "--slot-width": `${m.slotWidth}px`,
    "--row-height": `${m.rowHeight}px`,
    "--break-band-width": `${m.breakBandWidth}px`,
    "--table-column-width": `${m.tableColumnWidth}px`,
    "--grid-header-height": `${m.headerHeight}px`,
  } as CSSProperties;
}

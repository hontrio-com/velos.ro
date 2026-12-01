"use client";

import dynamic from "next/dynamic";

/**
 * Graficele din panou (recharts, ~100 KB gzip) se încarcă după pagină, nu în
 * JavaScript-ul inițial (PERF-08). Ele se desenează oricum doar în browser
 * (ResponsiveContainer măsoară elementul); până atunci, un loc rezervat de aceeași
 * înălțime, ca pagina să nu sară.
 */
export const GraficLunarLazy = dynamic(() => import("./grafic-lunar").then((m) => m.GraficLunar), {
  ssr: false,
  loading: () => <div className="h-[292px] rounded-xl border border-[#E5E7EB] bg-white" aria-hidden />,
});

export const SmartPageWidgetLazy = dynamic(() => import("./smart-page-widget").then((m) => m.SmartPageWidget), {
  ssr: false,
  loading: () => <div className="h-[168px] rounded-xl border border-[#E5E7EB] bg-white" aria-hidden />,
});

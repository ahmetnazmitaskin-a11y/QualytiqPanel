"use client";

import { LineChart } from "echarts/charts";
import {
  GridComponent,
  MarkLineComponent,
  TooltipComponent,
} from "echarts/components";
import { init, use as registerECharts } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { QUALYTIQ_THEME_CHANGE_EVENT } from "@/lib/theme";

registerECharts([
  LineChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

type ScorePoint = { label: string; value: number; volume: number };

const score = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Noktalar aralık ortalamalarıdır; dönem ortalaması (Analizler bandındaki puan) kesikli çizgiyle gösterilir.
 * Böylece "puan düştü" başlığı ile yükselen son nokta birbiriyle çelişmiş gibi okunmaz.
 */
export default function OverviewEChart({ data, period, average }: { data: ScorePoint[]; period: string; average?: number }) {
  const chartRoot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartRoot.current) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const chart = init(chartRoot.current, undefined, { renderer: "canvas" });
    const uiFont = getComputedStyle(document.body).fontFamily;
    const cssColor = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
    // Eksen dönemin en düşük puanından başlar (0,2 adımlı alt sınır); hedef çizgisi (4,5) her zaman görünür kalır.
    const values = data.filter((item) => item.volume).map((item) => item.value);
    const axisMin = Math.max(0, Math.floor((Math.min(4.5, ...values) - 0.1) * 5) / 5);
    const applyChartTheme = (animate = !reducedMotion) => chart.setOption({
      animation: animate,
      animationDuration: animate ? 900 : 0,
      animationEasing: "cubicOut",
      grid: { top: 22, right: 18, bottom: 30, left: 34, containLabel: true },
      tooltip: {
        trigger: "axis",
        backgroundColor: cssColor("--ink", "#18181b"),
        borderWidth: 0,
        padding: [9, 11],
        textStyle: { color: cssColor("--paper", "#ffffff"), fontFamily: uiFont, fontSize: 12 },
        axisPointer: { type: "line", lineStyle: { color: cssColor("--tone-ocean-line", "#d3e2f4"), width: 1 } },
        formatter: (params: unknown) => {
          const point = (params as Array<{ dataIndex: number }>)[0];
          const item = data[point?.dataIndex ?? 0];
          if (!item) return "";
          return item.volume ? `<div><strong>${item.label}</strong><span style="margin-left:12px">${item.value.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} · ${item.volume} yorum</span></div>` : `<div><strong>${item.label}</strong><span style="margin-left:12px">Yorum yok</span></div>`;
        },
      },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: data.map((item) => item.label),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: cssColor("--muted", "#6b6b74"), fontFamily: uiFont, fontSize: 12, margin: 12 },
      },
      yAxis: {
        type: "value",
        min: axisMin,
        max: 5,
        splitNumber: 4,
        axisLabel: { color: cssColor("--muted", "#6b6b74"), fontFamily: uiFont, fontSize: 12, formatter: (value: number) => value.toLocaleString("tr-TR", { maximumFractionDigits: 1 }) },
        splitLine: { lineStyle: { color: cssColor("--line", "#e4e4e7"), width: 1 } },
      },
      series: [
        {
          name: "İtibar puanı",
          type: "line",
          // Yorumsuz aralık boşluk olarak kalır (taşınan değer çizgisi veri varmış gibi göstermesin); aradaki boşluklar birleştirilir.
          data: data.map((item) => (item.volume ? item.value : null)),
          connectNulls: true,
          smooth: 0.34,
          showSymbol: false,
          symbol: "circle",
          symbolSize: 7,
          lineStyle: { color: cssColor("--tone-ocean-ink", "#2f64ab"), width: 2.5 },
          itemStyle: { color: cssColor("--tone-ocean-ink", "#2f64ab") },
          areaStyle: { color: cssColor("--tone-ocean-line", "#d3e2f4"), opacity: 0.6 },
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: cssColor("--line-strong", "#d4d4d8"), type: "dashed", width: 1 },
            label: {
              show: true,
              position: "insideEndTop",
              color: cssColor("--ink-2", "#52525b"),
              fontFamily: uiFont,
              fontSize: 12,
            },
            data: [
              { yAxis: 4.5, label: { formatter: "Hedef 4,50" } },
              ...(average ? [{ yAxis: average, lineStyle: { color: cssColor("--tone-ocean-ink", "#2f64ab"), type: "dashed" as const, width: 1, opacity: 0.7 }, label: { formatter: `Dönem ort. ${score(average)}`, position: "insideStartTop" as const, color: cssColor("--tone-ocean-ink", "#2f64ab") } }] : []),
            ],
          },
          endLabel: { show: true, formatter: (params: { value: number }) => Number(params.value).toLocaleString("tr-TR", { minimumFractionDigits: 2 }), color: cssColor("--tone-ocean-ink", "#2f64ab"), fontFamily: uiFont, fontSize: 12, fontWeight: 400 },
          emphasis: { focus: "series", scale: 1.08 },
        },
      ],
    });
    applyChartTheme();

    const resize = () => chart.resize();
    const syncTheme = () => applyChartTheme(false);
    window.addEventListener("resize", resize, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => resize());
    if (chartRoot.current) observer?.observe(chartRoot.current);
    document.addEventListener(QUALYTIQ_THEME_CHANGE_EVENT, syncTheme);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener(QUALYTIQ_THEME_CHANGE_EVENT, syncTheme);
      chart.dispose();
    };
  }, [data, period, average]);

  const values = data.filter((item) => item.volume).map((item) => item.value);
  const last = data[data.length - 1]?.value ?? 0;
  const summary = values.length
    ? `${average ? `Dönem ortalaması ${score(average)}. ` : ""}Aralık ortalamaları ${score(Math.min(...values))} ile ${score(Math.max(...values))} arasında; son aralık ${score(last)}.`
    : "Bu dönemde puan verisi yok.";
  return (
    <div className="qov-echart-shell">
      <div ref={chartRoot} className="qov-echart" role="img" aria-label={`Puan trendi grafiği. ${summary}`} />
      {values.length ? null : <p className="qov-echart-empty" aria-hidden="true">Bu dönemde puan verisi yok</p>}
    </div>
  );
}

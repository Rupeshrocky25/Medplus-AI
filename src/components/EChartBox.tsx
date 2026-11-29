import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';
import { CHART_FOOTNOTE } from '../lib/api';

interface EChartBoxProps {
  title: string;
  subtitle?: string;
  unit?: string;
  period?: string;
  option: EChartsOption;
  height?: number;
  footnote?: string;
  rightSlot?: React.ReactNode;
}

export function EChartBox({
  title,
  subtitle,
  unit,
  period,
  option,
  height = 290,
  footnote = CHART_FOOTNOTE,
  rightSlot,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const instance = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = instance;

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(
      {
        textStyle: {
          fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
          color: '#334155',
        },
        tooltip: {
          backgroundColor: '#0F172A',
          borderColor: '#1E293B',
          borderWidth: 1,
          textStyle: { color: '#F8FAFC', fontSize: 12 },
          padding: [8, 12],
          ...(typeof option.tooltip === 'object' && !Array.isArray(option.tooltip)
            ? option.tooltip
            : {}),
        },
        ...option,
      },
      { notMerge: true },
    );
  }, [option]);

  return (
    <section className="bg-white border border-slate-200/80 rounded-xl p-5 flex flex-col print-break-inside-avoid">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-slate-900 tracking-tight leading-snug">
            {title}
          </h3>
          {(subtitle || unit || period) && (
            <p className="text-[12px] text-slate-500 mt-0.5 leading-relaxed">
              {subtitle}
              {unit ? `${subtitle ? ' · ' : ''}Unit: ${unit}` : ''}
              {period ? ` · ${period}` : ''}
            </p>
          )}
        </div>
        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>

      <div ref={containerRef} style={{ width: '100%', height }} aria-label={title} />

      <div className="mt-3 pt-2.5 border-t border-slate-100 text-[10.5px] text-slate-400 leading-relaxed">
        {footnote}
      </div>
    </section>
  );
}

import React, { useMemo, useState } from 'react';
import { Transaction } from '../../types/banking';
import { formatINR } from '../../utils/formatters';

interface MonthlyActivityChartProps {
  transactions: Transaction[];
  height?: number;
}

interface MonthBucket {
  key: string;
  label: string;
  fullLabel: string;
  credits: number;
  debits: number;
}

export const MonthlyActivityChart: React.FC<MonthlyActivityChartProps> = ({
  transactions,
  height = 228,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = useMemo<MonthBucket[]>(() => {
    const months: MonthBucket[] = [];
    const anchor = new Date('2026-12-15T00:00:00Z');
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      months.push({
        key,
        label: d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }),
        fullLabel: d.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
        credits: 0,
        debits: 0,
      });
    }

    const map = new Map(months.map((m) => [m.key, m]));
    for (const tx of transactions) {
      if (tx.status !== 'completed') continue;
      const d = new Date(tx.timestamp);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (!bucket) continue;
      if (tx.type === 'credit') bucket.credits += tx.amount;
      else bucket.debits += tx.amount;
    }

    return months;
  }, [transactions]);

  const maxValue = useMemo(() => {
    const peak = Math.max(
      10000,
      ...buckets.flatMap((b) => [b.credits, b.debits])
    );
    return Math.ceil(peak / 20000) * 20000;
  }, [buckets]);

  const vbWidth = 600;
  const vbHeight = height;
  const padLeft = 58;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 32;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const groupW = plotW / buckets.length;
  const barW = Math.min(20, groupW * 0.24);
  const barGap = 5;

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-5 text-xs text-[var(--nb-muted)]">
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--nb-success)] inline-block" />
            <span>Credits Received</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--nb-chart-debit)] inline-block" />
            <span>Debits & Transfers</span>
          </span>
        </div>

        <div className="text-xs font-mono tabular-nums text-[var(--nb-ink)] min-h-[18px]">
          {activeBucket ? (
            <span>
              <span className="text-[var(--nb-muted)] font-sans mr-2">{activeBucket.fullLabel}:</span>
              <span className="text-[var(--nb-success)] mr-3">+{formatINR(activeBucket.credits)}</span>
              <span className="text-[var(--nb-error)]">-{formatINR(activeBucket.debits)}</span>
            </span>
          ) : (
            <span className="text-[var(--nb-muted)] font-sans">Hover a month to inspect cashflow</span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        className="w-full h-auto overflow-visible select-none"
        role="img"
        aria-label="Monthly credits and debits activity chart"
      >
        {/* Gridlines & Y-axis labels */}
        {ticks.map((ratio) => {
          const y = padTop + plotH - ratio * plotH;
          const val = maxValue * ratio;
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                x2={vbWidth - padRight}
                y1={y}
                y2={y}
                stroke="var(--nb-border)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                className="fill-[var(--nb-muted)] text-[10px] font-mono tabular-nums"
              >
                {formatINR(val, { compact: true })}
              </text>
            </g>
          );
        })}

        {/* Grouped Bars */}
        {buckets.map((bucket, idx) => {
          const centerX = padLeft + idx * groupW + groupW / 2;
          const creditH = Math.max(bucket.credits > 0 ? 3 : 0, (bucket.credits / maxValue) * plotH);
          const debitH = Math.max(bucket.debits > 0 ? 3 : 0, (bucket.debits / maxValue) * plotH);
          const isHovered = hoveredIdx === idx;

          return (
            <g
              key={bucket.key}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={padLeft + idx * groupW + 4}
                y={padTop}
                width={groupW - 8}
                height={plotH}
                rx="4"
                fill={isHovered ? 'var(--nb-surface-subtle)' : 'transparent'}
              />

              {/* Credits bar */}
              <rect
                x={centerX - barW - barGap / 2}
                y={padTop + plotH - creditH}
                width={barW}
                height={creditH}
                rx="2"
                fill="var(--nb-success)"
                opacity={hoveredIdx === null || isHovered ? 0.92 : 0.45}
              />

              {/* Debits bar */}
              <rect
                x={centerX + barGap / 2}
                y={padTop + plotH - debitH}
                width={barW}
                height={debitH}
                rx="2"
                fill="var(--nb-chart-debit)"
                opacity={hoveredIdx === null || isHovered ? 0.92 : 0.45}
              />

              {/* Month label */}
              <text
                x={centerX}
                y={vbHeight - 10}
                textAnchor="middle"
                className={`text-[11px] font-medium ${
                  isHovered ? 'fill-[var(--nb-brand-text)]' : 'fill-[var(--nb-muted)]'
                }`}
              >
                {bucket.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

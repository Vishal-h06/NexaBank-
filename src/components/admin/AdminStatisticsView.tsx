import React, { useMemo } from 'react';
import { useBanking } from '../../context/BankingContext';
import { formatINR } from '../../utils/formatters';
import { MonthlyActivityChart } from '../shared/MonthlyActivityChart';

export const AdminStatisticsView: React.FC = () => {
  const { store } = useBanking();

  const stats = useMemo(() => {
    const all = store.transactions;
    const completed = all.filter((t) => t.status === 'completed');
    const failed = all.filter((t) => t.status === 'failed');
    const totalCredits = completed
      .filter((t) => t.type === 'credit')
      .reduce((s, t) => s + t.amount, 0);
    const totalDebits = completed
      .filter((t) => t.type === 'debit')
      .reduce((s, t) => s + t.amount, 0);
    const totalVolume = totalCredits + totalDebits;
    const avgTicket = completed.length > 0 ? totalVolume / completed.length : 0;
    const successRate = all.length > 0 ? (completed.length / all.length) * 100 : 100;

    const railMap = new Map<string, { count: number; volume: number }>();
    const catMap = new Map<string, { count: number; volume: number }>();

    for (const tx of completed) {
      const r = railMap.get(tx.rail) ?? { count: 0, volume: 0 };
      r.count += 1;
      r.volume += tx.amount;
      railMap.set(tx.rail, r);

      const c = catMap.get(tx.category) ?? { count: 0, volume: 0 };
      c.count += 1;
      c.volume += tx.amount;
      catMap.set(tx.category, c);
    }

    const rails = Array.from(railMap.entries())
      .map(([rail, data]) => ({ rail, ...data }))
      .sort((a, b) => b.volume - a.volume);

    const categories = Array.from(catMap.entries())
      .map(([category, data]) => ({ category, ...data }))
      .sort((a, b) => b.volume - a.volume);

    return {
      totalCount: all.length,
      completedCount: completed.length,
      failedCount: failed.length,
      totalCredits,
      totalDebits,
      totalVolume,
      avgTicket,
      successRate,
      rails,
      categories,
    };
  }, [store.transactions]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">Transaction Statistics</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Settlement success ratios, payment rail distribution, and category-level volume across NexaBank.
        </p>
      </div>

      {/* KPI Strip */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--nb-border)]">
          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Settlement Success Rate</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-success)] mt-1">
              {stats.successRate.toFixed(1)}%
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1">
              {stats.completedCount} settled · {stats.failedCount} failed
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Average Ticket Size</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-brand-text)] mt-1">
              {formatINR(stats.avgTicket)}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1">Per completed transaction</p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Aggregate Credits</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-success)] mt-1">
              +{formatINR(stats.totalCredits, { compact: true })}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1 font-mono tabular-nums">
              {formatINR(stats.totalCredits)}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs text-[var(--nb-muted)]">Aggregate Debits</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[var(--nb-error)] mt-1">
              -{formatINR(stats.totalDebits, { compact: true })}
            </p>
            <p className="text-[11px] text-[var(--nb-muted)] mt-1 font-mono tabular-nums">
              {formatINR(stats.totalDebits)}
            </p>
          </div>
        </div>
      </section>

      {/* Monthly Trend */}
      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6">
        <h3 className="text-[15px] font-bold text-[var(--nb-ink)] mb-1">Six-Month Settlement Volume</h3>
        <p className="text-xs text-[var(--nb-muted)] mb-4">
          Combined monthly inflows and outflows processed across all retail ledgers
        </p>
        <MonthlyActivityChart transactions={store.transactions} height={240} />
      </section>

      {/* Rail & Category Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6">
          <h3 className="text-sm font-bold text-[var(--nb-ink)] mb-4">Volume by Payment Rail</h3>
          <div className="space-y-4">
            {stats.rails.map((item) => {
              const pct = stats.totalVolume > 0 ? (item.volume / stats.totalVolume) * 100 : 0;
              return (
                <div key={item.rail}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-[var(--nb-ink)]">
                      {item.rail}{' '}
                      <span className="font-normal text-[var(--nb-muted)]">({item.count} txns)</span>
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                      {formatINR(item.volume)}{' '}
                      <span className="text-[var(--nb-muted)] font-normal">({pct.toFixed(1)}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[var(--nb-surface-subtle)] rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[var(--nb-primary)] rounded-sm"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--nb-border)]">
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">Volume by Category</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                  <th className="py-2.5 pl-6 pr-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Count</th>
                  <th className="py-2.5 px-3 text-right">Volume (INR)</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nb-border)]">
                {stats.categories.map((cat) => {
                  const share = stats.totalVolume > 0 ? (cat.volume / stats.totalVolume) * 100 : 0;
                  return (
                    <tr key={cat.category}>
                      <td className="py-3 pl-6 pr-3 font-medium text-[var(--nb-ink)]">{cat.category}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[var(--nb-muted)]">
                        {cat.count}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[var(--nb-ink)]">
                        {formatINR(cat.volume)}
                      </td>
                      <td className="py-3 pl-3 pr-6 text-right font-mono tabular-nums text-[var(--nb-muted)]">
                        {share.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};

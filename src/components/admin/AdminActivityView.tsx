import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { formatDateTime } from '../../utils/formatters';

export const AdminActivityView: React.FC = () => {
  const { store } = useBanking();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'admin'>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warning' | 'critical'>('all');

  const logs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return store.auditLogs.filter((log) => {
      if (roleFilter !== 'all' && log.actorRole !== roleFilter) return false;
      if (severityFilter !== 'all' && log.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [store.auditLogs, search, roleFilter, severityFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">User Activity & Audit Trail</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Chronological audit log of customer sign-ins, transfers, security updates, and administrative actions.
        </p>
      </div>

      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[var(--nb-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[var(--nb-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, event, target..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] rounded-md focus:bg-[var(--nb-input)]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | 'customer' | 'admin')}
              className="px-3 py-1.5 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
            >
              <option value="all">All Roles</option>
              <option value="customer">Customers</option>
              <option value="admin">Administrators</option>
            </select>

            <select
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(e.target.value as 'all' | 'info' | 'warning' | 'critical')
              }
              className="px-3 py-1.5 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
            >
              <option value="all">All Severities</option>
              <option value="info">Standard</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--nb-border)] bg-[var(--nb-surface-subtle)] text-[11px] font-semibold text-[var(--nb-muted)]">
                <th className="py-2.5 pl-6 pr-3">Timestamp</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Event</th>
                <th className="py-2.5 px-3">Target</th>
                <th className="py-2.5 px-3">Details</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Severity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nb-border)]">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-[var(--nb-surface-hover)]">
                  <td className="py-3 pl-6 pr-3 font-mono tabular-nums text-[var(--nb-muted)] whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="font-semibold text-[var(--nb-ink)]">{log.actorName}</span>
                    <span className="text-[var(--nb-muted)] ml-1.5 capitalize">· {log.actorRole}</span>
                  </td>
                  <td className="py-3 px-3 font-mono text-[var(--nb-link)] whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-3 px-3 font-mono text-[var(--nb-ink)] whitespace-nowrap">
                    {log.target}
                  </td>
                  <td className="py-3 px-3 text-[var(--nb-muted)] max-w-[340px]">{log.details}</td>
                  <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap font-semibold capitalize">
                    <span
                      className={
                        log.severity === 'critical'
                          ? 'text-[var(--nb-error)]'
                          : log.severity === 'warning'
                          ? 'text-[var(--nb-warning)]'
                          : 'text-[var(--nb-success)]'
                      }
                    >
                      {log.severity}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

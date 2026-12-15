import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCheck,
  FileText,
  Info,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { NotificationCategory } from '../../types/banking';
import { formatDateTime } from '../../utils/formatters';

type FilterTab = 'all' | 'unread' | NotificationCategory;

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  transfer_success: { label: 'Transfer Completed', colorClass: 'text-[var(--nb-brand-text)]', Icon: ArrowUpRight },
  money_received: { label: 'Money Received', colorClass: 'text-[var(--nb-success)]', Icon: ArrowDownLeft },
  transaction_failed: { label: 'Failed Transaction', colorClass: 'text-[var(--nb-error)]', Icon: AlertTriangle },
  security: { label: 'Security Alert', colorClass: 'text-[var(--nb-warning)]', Icon: ShieldAlert },
  account_activity: { label: 'Account Activity', colorClass: 'text-[var(--nb-link)]', Icon: Info },
  system: { label: 'Bank Notice', colorClass: 'text-[var(--nb-link)]', Icon: Bell },
};

export const NotificationsView: React.FC = () => {
  const {
    userNotifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    userTransactions,
    setSelectedReceiptTx,
  } = useBanking();

  const [tab, setTab] = useState<FilterTab>('all');

  const filtered = useMemo(() => {
    return userNotifications.filter((n) => {
      if (tab === 'all') return true;
      if (tab === 'unread') return !n.read;
      return n.category === tab;
    });
  }, [userNotifications, tab]);

  const tabs: { id: FilterTab; label: string }[] = [
    { id: 'all', label: `All (${userNotifications.length})` },
    { id: 'unread', label: `Unread (${unreadNotificationCount})` },
    { id: 'transfer_success', label: 'Transfers' },
    { id: 'money_received', label: 'Received' },
    { id: 'transaction_failed', label: 'Failed' },
    { id: 'security', label: 'Security' },
    { id: 'account_activity', label: 'Activity' },
  ];

  const handleOpenRelatedTx = (txId?: string) => {
    if (!txId) return;
    const found = userTransactions.find((t) => t.id === txId);
    if (found) setSelectedReceiptTx(found);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--nb-ink)]">Notification Center</h2>
          <p className="text-xs text-[var(--nb-muted)] mt-1">
            Real-time alerts for transfers, incoming credits, failed attempts, security changes, and bank notices.
          </p>
        </div>

        {unreadNotificationCount > 0 && (
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--nb-brand-text)] bg-[var(--nb-surface)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-hover)] rounded-md self-start sm:self-auto whitespace-nowrap"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark All as Read</span>
          </button>
        )}
      </div>

      <section className="bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
        {/* Category Tabs */}
        <div className="px-4 py-3 border-b border-[var(--nb-border)] flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-[var(--nb-primary)] text-white'
                  : 'text-[var(--nb-muted)] hover:text-[var(--nb-ink)] hover:bg-[var(--nb-surface-hover)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[var(--nb-ink)]">No notifications in this category</p>
            <p className="text-xs text-[var(--nb-muted)] mt-1">
              Alerts appear automatically whenever transfers, deposits, or security events occur.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--nb-border)]">
            {filtered.map((n) => {
              const meta = CATEGORY_META[n.category] ?? CATEGORY_META.system;
              const Icon = meta.Icon;
              return (
                <div
                  key={n.id}
                  className={`px-6 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors ${
                    !n.read ? 'bg-[var(--nb-surface-subtle)]' : 'bg-[var(--nb-surface)]'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-[var(--nb-surface-subtle)] border border-[var(--nb-border)] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className={`w-4 h-4 ${meta.colorClass}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <h3
                          className={`text-sm ${
                            !n.read ? 'font-bold text-[var(--nb-brand-text)]' : 'font-semibold text-[var(--nb-ink)]'
                          }`}
                        >
                          {n.title}
                        </h3>
                        <span className="text-[11px] text-[var(--nb-muted)]">
                          · {meta.label}
                          {!n.read ? ' · Unread' : ''}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--nb-ink)]/85 mt-1 leading-relaxed">{n.message}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-[var(--nb-muted)]">
                        <span className="font-mono tabular-nums">{formatDateTime(n.timestamp)}</span>
                        {n.relatedTransactionId && (
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationRead(n.id);
                              handleOpenRelatedTx(n.relatedTransactionId);
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-[var(--nb-link)] hover:text-[var(--nb-brand-text)]"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Inspect Receipt ({n.relatedTransactionId})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--nb-brand-text)] bg-[var(--nb-surface)] border border-[var(--nb-border)] hover:bg-[var(--nb-surface-hover)] rounded whitespace-nowrap"
                      >
                        Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteNotification(n.id)}
                      className="p-1.5 text-[var(--nb-muted)] hover:text-[var(--nb-error)] rounded"
                      aria-label="Delete notification"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

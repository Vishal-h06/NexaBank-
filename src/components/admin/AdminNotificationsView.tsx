import React, { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';
import { NotificationCategory } from '../../types/banking';
import { formatDateTime } from '../../utils/formatters';

export const AdminNotificationsView: React.FC = () => {
  const { store, adminSendNotification } = useBanking();
  const [targetUserId, setTargetUserId] = useState<string>('ALL');
  const [category, setCategory] = useState<NotificationCategory>('system');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customers = useMemo(
    () => store.users.filter((u) => u.role === 'customer'),
    [store.users]
  );

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await adminSendNotification({ targetUserId, category, title, message });
      if (!res.ok) {
        setError(res.error ?? 'Failed to dispatch notification.');
        return;
      }
      setTitle('');
      setMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--nb-ink)]">Notification Management</h2>
        <p className="text-xs text-[var(--nb-muted)] mt-1">
          Broadcast system announcements or dispatch targeted security notices directly to customer Notification Centers.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Dispatch Composer */}
        <form
          onSubmit={handleDispatch}
          className="lg:col-span-5 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-[var(--nb-ink)] pb-3 border-b border-[var(--nb-border)]">
            Compose Bank Notification
          </h3>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Recipient Scope</label>
            <select
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
            >
              <option value="ALL">All Retail Customers ({customers.length})</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.customerId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Alert Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as NotificationCategory)}
              className="w-full px-3 py-2 text-xs bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md"
            >
              <option value="system">Bank Notice / Maintenance</option>
              <option value="security">Security Advisory</option>
              <option value="account_activity">Account Activity Update</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Headline</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Scheduled NEFT Maintenance Window"
              className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--nb-ink)] mb-1">Message Body</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write a clear, concise banking notification..."
              className="w-full px-3 py-2 text-sm border border-[var(--nb-border)] rounded-md resize-none"
            />
          </div>

          {error && <p className="text-xs text-[var(--nb-error)]">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] disabled:opacity-60 rounded-md"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{submitting ? 'Dispatching...' : 'Dispatch Notification'}</span>
          </button>
        </form>

        {/* Dispatched Notification History */}
        <section className="lg:col-span-7 bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--nb-border)]">
            <h3 className="text-sm font-bold text-[var(--nb-ink)]">
              Recent Customer Notifications ({store.notifications.length})
            </h3>
          </div>

          <div className="divide-y divide-[var(--nb-border)] max-h-[540px] overflow-y-auto">
            {store.notifications.slice(0, 20).map((n) => {
              const target = store.users.find((u) => u.id === n.userId);
              return (
                <div key={n.id} className="px-6 py-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--nb-ink)]">{n.title}</span>
                      <span className="text-[var(--nb-muted)]">
                        · To {target?.fullName ?? 'Customer'}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-[var(--nb-muted)]">
                      {formatDateTime(n.timestamp)}
                    </span>
                  </div>
                  <p className="text-[var(--nb-muted)] mt-1 leading-relaxed">{n.message}</p>
                  <p className="text-[11px] text-[var(--nb-muted)] mt-1">
                    Status:{' '}
                    <span className={n.read ? 'text-[var(--nb-success)] font-medium' : 'text-[var(--nb-warning)] font-medium'}>
                      {n.read ? 'Read by customer' : 'Unread'}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

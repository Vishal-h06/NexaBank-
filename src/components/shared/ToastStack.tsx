import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useBanking } from '../../context/BankingContext';

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useBanking();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-4 right-4 left-4 sm:left-auto sm:top-5 sm:right-5 z-50 flex flex-col gap-2.5 sm:w-full sm:max-w-sm pointer-events-none no-print"
      aria-live="polite"
    >
      {[...toasts].reverse().map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error' || toast.type === 'warning'
            ? AlertCircle
            : Info;
        const iconColor =
          toast.type === 'success'
            ? 'text-[var(--nb-success)]'
            : toast.type === 'error'
            ? 'text-[var(--nb-error)]'
            : toast.type === 'warning'
            ? 'text-[var(--nb-warning)]'
            : 'text-[var(--nb-link)]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-md shadow-sm px-4 py-3 flex items-start gap-3 transition-all duration-150"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[var(--nb-ink)]">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-[var(--nb-muted)] mt-0.5 leading-snug">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="text-[var(--nb-muted)] hover:text-[var(--nb-ink)] p-0.5"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

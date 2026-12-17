import React from 'react';
import { AlertCircle, CheckCircle2, Clock, Lock, ShieldAlert } from 'lucide-react';

type SemanticStatus =
  | 'completed'
  | 'pending'
  | 'failed'
  | 'active'
  | 'inactive'
  | 'frozen'
  | 'suspended'
  | 'open'
  | 'in_review'
  | 'resolved';

interface StatusTextProps {
  status: SemanticStatus;
}

const CONFIG: Record<
  SemanticStatus,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  completed: { label: 'Completed', colorClass: 'text-[var(--nb-success)]', Icon: CheckCircle2 },
  active: { label: 'Active', colorClass: 'text-[var(--nb-success)]', Icon: CheckCircle2 },
  inactive: { label: 'Inactive', colorClass: 'text-[var(--nb-muted)]', Icon: AlertCircle },
  resolved: { label: 'Resolved', colorClass: 'text-[var(--nb-success)]', Icon: CheckCircle2 },
  pending: { label: 'Pending', colorClass: 'text-[var(--nb-warning)]', Icon: Clock },
  in_review: { label: 'In Review', colorClass: 'text-[var(--nb-warning)]', Icon: Clock },
  open: { label: 'Open', colorClass: 'text-[var(--nb-link)]', Icon: AlertCircle },
  failed: { label: 'Failed', colorClass: 'text-[var(--nb-error)]', Icon: AlertCircle },
  frozen: { label: 'Frozen', colorClass: 'text-[var(--nb-error)]', Icon: Lock },
  suspended: { label: 'Suspended', colorClass: 'text-[var(--nb-error)]', Icon: ShieldAlert },
};

export const StatusText: React.FC<StatusTextProps> = ({ status }) => {
  const { label, colorClass, Icon } = CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};

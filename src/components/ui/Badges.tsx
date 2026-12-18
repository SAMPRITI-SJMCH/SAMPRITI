import React from 'react';
import type {
  CustomRoleDefinition,
  EventStatus,
  TaskPriority,
  TaskWorkflowStatus,
  UserRole,
} from '@/types/domain';

export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'secretary':
      return 'Secretary';
    default:
      return 'Member';
  }
}

export const CustomRoleBadge: React.FC<{
  name: string;
  color?: CustomRoleDefinition['badgeColor'] | null;
}> = ({ name, color = 'indigo' }) => {
  const clsMap: Record<CustomRoleDefinition['badgeColor'], string> = {
    navy: 'bg-navy-100 text-navy-900 border-navy-200',
    beige: 'bg-beige-100 text-navy-900 border-beige-300',
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    amber: 'bg-amber-50 text-amber-900 border-amber-200',
    rose: 'bg-rose-50 text-rose-800 border-rose-200',
    indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        clsMap[color || 'indigo']
      }`}
    >
      {name}
    </span>
  );
};

export const RoleBadge: React.FC<{ role: UserRole; variant?: 'default' | 'sidebar' }> = ({
  role,
  variant = 'default',
}) => {
  const styles: Record<UserRole, string> =
    variant === 'sidebar'
      ? {
          super_admin: 'bg-beige-200 text-navy-950 border-beige-300',
          secretary: 'bg-amber-100 text-navy-950 border-amber-300',
          member: 'bg-white/15 text-white border-white/30',
        }
      : {
          super_admin: 'bg-navy-900 text-beige-100 border-navy-900',
          secretary: 'bg-beige-200 text-navy-900 border-beige-400',
          member: 'bg-slate-100 text-slate-700 border-slate-200',
        };
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${styles[role]}`}
    >
      {formatRoleLabel(role)}
    </span>
  );
};

export const TaskStatusBadge: React.FC<{
  status: TaskWorkflowStatus;
  overdue?: boolean;
  customLabel?: string;
}> = ({ status, overdue, customLabel }) => {
  if (overdue && status !== 'approved' && status !== 'submitted' && status !== 'under_review') {
    return (
      <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
        Overdue
      </span>
    );
  }
  const map: Record<TaskWorkflowStatus, { label: string; cls: string }> = {
    assigned: { label: 'Assigned', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    in_progress: { label: 'In Progress', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
    submitted: { label: 'Submitted', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
    under_review: { label: 'Under Review', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    revision_required: {
      label: 'Revision Required',
      cls: 'bg-orange-50 text-orange-800 border-orange-200',
    },
    rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.cls}`}>
      {customLabel || cfg.label}
    </span>
  );
};

export const PriorityBadge: React.FC<{ priority: TaskPriority }> = ({ priority }) => {
  const map: Record<TaskPriority, string> = {
    low: 'bg-slate-100 text-slate-600',
    medium: 'bg-navy-50 text-navy-700',
    high: 'bg-amber-100 text-amber-900',
    urgent: 'bg-rose-100 text-rose-800',
  };
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${map[priority]}`}>
      {priority}
    </span>
  );
};

export const EventStatusBadge: React.FC<{ status: EventStatus }> = ({ status }) => {
  const map: Record<EventStatus, { label: string; cls: string }> = {
    upcoming: { label: 'Upcoming', cls: 'bg-navy-50 text-navy-800 border-navy-200' },
    ongoing: { label: 'Ongoing', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
    completed: { label: 'Completed', cls: 'bg-beige-200 text-navy-800 border-beige-300' },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
};

export const MemberAvatar: React.FC<{
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ name, avatarUrl, size = 'md', className = '' }) => {
  const sizeCls = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-14 w-14 text-lg',
    xl: 'h-24 w-24 text-2xl',
  }[size];

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeCls} rounded-full border border-beige-300 object-cover bg-beige-100 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeCls} flex items-center justify-center rounded-full border border-beige-300/40 bg-navy-800 font-semibold text-beige-100 ${className}`}
    >
      {initials || 'S'}
    </div>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accent?: 'navy' | 'beige' | 'emerald' | 'amber' | 'rose';
}> = ({ label, value, sublabel, icon, accent = 'navy' }) => {
  const iconCls = {
    navy: 'bg-navy-50 text-navy-800 border-navy-100',
    beige: 'bg-beige-200 text-navy-900 border-beige-300',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    rose: 'bg-rose-50 text-rose-700 border-rose-100',
  }[accent];

  return (
    <div className="portal-card p-5 transition hover:shadow-elevated">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-navy-900">{value}</p>
          {sublabel && <p className="mt-1 text-xs text-slate-500">{sublabel}</p>}
        </div>
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${iconCls}`}>
          {icon}
        </div>
      </div>
    </div>
  );
};

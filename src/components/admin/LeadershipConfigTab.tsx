import React from 'react';
import { ArrowDown, ArrowUp, BarChart3, ShieldCheck } from 'lucide-react';
import { DEFAULT_LEADERSHIP_CONFIG } from '@/config/defaultPortalConfig';
import type {
  DraftPortalConfiguration,
  LeadershipConfigSettings,
  LeadershipReportingPeriod,
} from '@/types/domain';

interface LeadershipConfigTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

const QUICK_ACTION_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'create_project', label: 'Create Project' },
  { id: 'assign_task', label: 'Assign Task' },
  { id: 'schedule_meeting', label: 'Schedule Meeting' },
  { id: 'create_event', label: 'Create Event' },
  { id: 'publish_announcement', label: 'Publish Announcement' },
  { id: 'review_submissions', label: 'Review Submissions' },
  { id: 'inspect_workload', label: 'Inspect Team Workload' },
  { id: 'send_reminder', label: 'Send Follow-up Reminder' },
];

export const LeadershipConfigTab: React.FC<LeadershipConfigTabProps> = ({
  draft,
  onChangeDraft,
}) => {
  const cfg: LeadershipConfigSettings = draft.leadershipConfig || DEFAULT_LEADERSHIP_CONFIG;

  const patch = (next: Partial<LeadershipConfigSettings>) => {
    onChangeDraft(
      (prev) => ({
        ...prev,
        leadershipConfig: {
          ...(prev.leadershipConfig || DEFAULT_LEADERSHIP_CONFIG),
          ...next,
        },
      }),
      'leadership',
    );
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const ordered = [...cfg.sections].sort((a, b) => a.sortOrder - b.sortOrder);
    const target = index + delta;
    if (target < 0 || target >= ordered.length) return;
    const copy = [...ordered];
    const tmp = copy[index];
    copy[index] = copy[target];
    copy[target] = tmp;
    patch({
      sections: copy.map((s, i) => ({ ...s, sortOrder: i + 1 })),
    });
  };

  const toggleQuickAction = (id: string) => {
    const has = cfg.enabledQuickActions.includes(id);
    patch({
      enabledQuickActions: has
        ? cfg.enabledQuickActions.filter((a) => a !== id)
        : [...cfg.enabledQuickActions, id],
    });
  };

  const orderedSections = [...cfg.sections].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-6 text-xs">
      <div className="portal-card p-6 space-y-2">
        <h2 className="font-serif text-2xl font-bold text-navy-900 flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-navy-800" />
          Leadership &amp; Operational Intelligence Settings
        </h2>
        <p className="text-slate-600">
          Configure dashboard sections, reporting periods, risk thresholds, review escalation hours, workload indicators, reminder cooldowns, and scoped coordinator/team-leader access. Uses the standard Draft &rarr; Preview &rarr; Publish &rarr; Rollback workflow.
        </p>
        <div className="rounded-xl border border-navy-200 bg-navy-50/60 p-3 flex items-start gap-2 text-navy-900">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
          <span>
            Configuration changes never weaken Firestore security rules or grant <code>tasks.view_all</code>, executive meeting visibility, or private contact access.
          </span>
        </div>
      </div>

      {/* General & Scoped Access */}
      <div className="portal-card p-6 space-y-4">
        <h3 className="font-serif text-lg font-bold text-navy-900">Reporting Period, Reminder Cooldown &amp; Scoped Access</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="space-y-1">
            <span className="font-semibold text-navy-800">Default Reporting Period</span>
            <select
              value={cfg.defaultPeriod}
              onChange={(e) => patch({ defaultPeriod: e.target.value as LeadershipReportingPeriod })}
              className="input-field"
            >
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="this_month">This Month</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="current_session">Current Academic Session</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-semibold text-navy-800">Reminder Cooldown (minutes)</span>
            <input
              type="number"
              min={5}
              max={1440}
              value={cfg.reminderCooldownMinutes}
              onChange={(e) => patch({ reminderCooldownMinutes: Math.max(5, Number(e.target.value) || 60) })}
              className="input-field"
            />
          </label>
          <label className="flex items-center gap-2 pt-5">
            <input
              type="checkbox"
              checked={cfg.allowCoordinatorScopedView}
              onChange={(e) => patch({ allowCoordinatorScopedView: e.target.checked })}
            />
            <span>Allow Project Coordinators scoped view</span>
          </label>
          <label className="flex items-center gap-2 pt-5">
            <input
              type="checkbox"
              checked={cfg.allowTeamLeaderScopedView}
              onChange={(e) => patch({ allowTeamLeaderScopedView: e.target.checked })}
            />
            <span>Allow Team Leaders scoped view</span>
          </label>
        </div>
      </div>

      {/* Thresholds */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="portal-card p-5 space-y-3">
          <h3 className="font-serif text-lg font-bold text-navy-900">Project Risk Thresholds</h3>
          <label className="block space-y-1">
            <span className="font-semibold">Delayed (days past deadline)</span>
            <input
              type="number"
              min={1}
              max={30}
              value={cfg.projectRiskThresholds.delayedDaysPastDeadline}
              onChange={(e) =>
                patch({
                  projectRiskThresholds: {
                    ...cfg.projectRiskThresholds,
                    delayedDaysPastDeadline: Math.max(1, Number(e.target.value) || 1),
                  },
                })
              }
              className="input-field"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold">At Risk (schedule gap %)</span>
            <input
              type="number"
              min={5}
              max={90}
              value={cfg.projectRiskThresholds.atRiskProgressGapPct}
              onChange={(e) =>
                patch({
                  projectRiskThresholds: {
                    ...cfg.projectRiskThresholds,
                    atRiskProgressGapPct: Math.max(5, Number(e.target.value) || 25),
                  },
                })
              }
              className="input-field"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold">Attention (blocked tasks)</span>
            <input
              type="number"
              min={1}
              max={20}
              value={cfg.projectRiskThresholds.attentionBlockedTasks}
              onChange={(e) =>
                patch({
                  projectRiskThresholds: {
                    ...cfg.projectRiskThresholds,
                    attentionBlockedTasks: Math.max(1, Number(e.target.value) || 1),
                  },
                })
              }
              className="input-field"
            />
          </label>
        </div>

        <div className="portal-card p-5 space-y-3">
          <h3 className="font-serif text-lg font-bold text-navy-900">Review Escalation</h3>
          <label className="block space-y-1">
            <span className="font-semibold">Delayed Review (hours)</span>
            <input
              type="number"
              min={6}
              max={720}
              value={cfg.reviewEscalationThresholds.delayedReviewHours}
              onChange={(e) =>
                patch({
                  reviewEscalationThresholds: {
                    ...cfg.reviewEscalationThresholds,
                    delayedReviewHours: Math.max(6, Number(e.target.value) || 72),
                  },
                })
              }
              className="input-field"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold">High Queue Alert (pending count)</span>
            <input
              type="number"
              min={2}
              max={50}
              value={cfg.reviewEscalationThresholds.highReviewerQueueCount}
              onChange={(e) =>
                patch({
                  reviewEscalationThresholds: {
                    ...cfg.reviewEscalationThresholds,
                    highReviewerQueueCount: Math.max(2, Number(e.target.value) || 5),
                  },
                })
              }
              className="input-field"
            />
          </label>
        </div>

        <div className="portal-card p-5 space-y-3">
          <h3 className="font-serif text-lg font-bold text-navy-900">Workload Thresholds</h3>
          <label className="block space-y-1">
            <span className="font-semibold">Moderate Active Tasks</span>
            <input
              type="number"
              min={1}
              max={20}
              value={cfg.workloadThresholds.moderateActiveTaskCount}
              onChange={(e) =>
                patch({
                  workloadThresholds: {
                    ...cfg.workloadThresholds,
                    moderateActiveTaskCount: Math.max(1, Number(e.target.value) || 3),
                  },
                })
              }
              className="input-field"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-semibold">Heavy Active Tasks</span>
            <input
              type="number"
              min={2}
              max={40}
              value={cfg.workloadThresholds.heavyActiveTaskCount}
              onChange={(e) =>
                patch({
                  workloadThresholds: {
                    ...cfg.workloadThresholds,
                    heavyActiveTaskCount: Math.max(2, Number(e.target.value) || 6),
                  },
                })
              }
              className="input-field"
            />
          </label>
        </div>
      </div>

      {/* Sections Order & Visibility */}
      <div className="portal-card p-6 space-y-3">
        <h3 className="font-serif text-lg font-bold text-navy-900">Dashboard Sections &amp; Order</h3>
        <div className="divide-y divide-beige-100">
          {orderedSections.map((s, idx) => (
            <div key={s.id} className="py-2 flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 font-semibold text-navy-900">
                <input
                  type="checkbox"
                  checked={s.visible}
                  onChange={(e) =>
                    patch({
                      sections: orderedSections.map((item) =>
                        item.id === s.id ? { ...item, visible: e.target.checked } : item,
                      ),
                    })
                  }
                />
                <span>{s.label}</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveSection(idx, -1)}
                  className="btn-secondary p-1 disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === orderedSections.length - 1}
                  onClick={() => moveSection(idx, 1)}
                  className="btn-secondary p-1 disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Enabled Charts & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="portal-card p-5 space-y-2">
          <h3 className="font-serif text-lg font-bold text-navy-900">Enabled Charts</h3>
          {(Object.keys(cfg.enabledCharts) as Array<keyof LeadershipConfigSettings['enabledCharts']>).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={cfg.enabledCharts[k]}
                onChange={(e) =>
                  patch({
                    enabledCharts: { ...cfg.enabledCharts, [k]: e.target.checked },
                  })
                }
              />
              <span className="capitalize">{k.replace(/([A-Z])/g, ' $1')}</span>
            </label>
          ))}
        </div>

        <div className="portal-card p-5 space-y-2">
          <h3 className="font-serif text-lg font-bold text-navy-900">Enabled Quick Actions</h3>
          {QUICK_ACTION_OPTIONS.map((opt) => (
            <label key={opt.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={cfg.enabledQuickActions.includes(opt.id)}
                onChange={() => toggleQuickAction(opt.id)}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};

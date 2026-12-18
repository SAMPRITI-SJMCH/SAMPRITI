import React, { useState } from 'react';
import { CalendarDays, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { DEFAULT_CALENDAR_CONFIG } from '@/config/defaultPortalConfig';
import { ALLOWED_REMINDER_INTERVALS } from '@/utils/calendarEngine';
import type {
  AcademicPolicyKind,
  AcademicRestrictionPolicy,
  CalendarConfigSettings,
  CalendarEventVisibility,
  CalendarViewMode,
  DraftPortalConfiguration,
} from '@/types/domain';

interface CalendarConfigTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (
    updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration,
    section: string,
  ) => void;
}

export const CalendarConfigTab: React.FC<CalendarConfigTabProps> = ({
  draft,
  onChangeDraft,
}) => {
  const calCfg: CalendarConfigSettings = {
    ...DEFAULT_CALENDAR_CONFIG,
    ...(draft.calendarConfig || {}),
    categories:
      draft.calendarConfig?.categories?.length
        ? draft.calendarConfig.categories
        : DEFAULT_CALENDAR_CONFIG.categories,
    locations:
      draft.calendarConfig?.locations?.length
        ? draft.calendarConfig.locations
        : DEFAULT_CALENDAR_CONFIG.locations,
    academicPolicies: draft.calendarConfig?.academicPolicies || [],
  };

  const [newLocation, setNewLocation] = useState('');
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatColor, setNewCatColor] = useState('#1d4ed8');
  const [polTitle, setPolTitle] = useState('');
  const [polKind, setPolKind] = useState<AcademicPolicyKind>('exam_period');
  const [polSeverity, setPolSeverity] = useState<'advisory' | 'restricted'>('restricted');
  const [polStart, setPolStart] = useState('');
  const [polEnd, setPolEnd] = useState('');
  const [polBatches, setPolBatches] = useState('');
  const [polNotes, setPolNotes] = useState('');

  const updateCalendar = (updater: (cur: CalendarConfigSettings) => CalendarConfigSettings) => {
    onChangeDraft(
      (prev) => ({
        ...prev,
        calendarConfig: updater({
          ...DEFAULT_CALENDAR_CONFIG,
          ...(prev.calendarConfig || {}),
          categories:
            prev.calendarConfig?.categories?.length
              ? prev.calendarConfig.categories
              : DEFAULT_CALENDAR_CONFIG.categories,
          locations:
            prev.calendarConfig?.locations?.length
              ? prev.calendarConfig.locations
              : DEFAULT_CALENDAR_CONFIG.locations,
          academicPolicies: prev.calendarConfig?.academicPolicies || [],
        }),
      }),
      'calendarConfig',
    );
  };

  const toggleInterval = (mins: number) => {
    updateCalendar((cur) => {
      const exists = cur.defaultReminderIntervals.includes(mins);
      const next = exists
        ? cur.defaultReminderIntervals.filter((x) => x !== mins)
        : [...cur.defaultReminderIntervals, mins].sort((a, b) => b - a);
      return { ...cur, defaultReminderIntervals: next.length > 0 ? next : [1440] };
    });
  };

  const addPolicy = () => {
    if (!polTitle.trim() || !polStart || !polEnd) return;
    const id = `pol_${Date.now()}`;
    const newPol: AcademicRestrictionPolicy = {
      id,
      title: polTitle.trim(),
      kind: polKind,
      severity: polSeverity,
      startDate: polStart,
      endDate: polEnd,
      targetBatches: polBatches
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      notes: polNotes.trim() || undefined,
      enabled: true,
    };
    updateCalendar((cur) => ({
      ...cur,
      academicPolicies: [...cur.academicPolicies, newPol],
    }));
    setPolTitle('');
    setPolStart('');
    setPolEnd('');
    setPolBatches('');
    setPolNotes('');
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="portal-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-navy-800" />
          <div>
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Calendar Defaults, Permissions &amp; Reminder Policy
            </h2>
            <p className="text-slate-600">
              Configure society-wide calendar defaults, scheduling authority, locations, and category colors live without redeployment.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="font-semibold uppercase text-navy-800">Default View</label>
            <select
              value={calCfg.defaultView}
              onChange={(e) =>
                updateCalendar((cur) => ({
                  ...cur,
                  defaultView: e.target.value as CalendarViewMode,
                }))
              }
              className="input-field mt-1"
            >
              <option value="month">Month View</option>
              <option value="week">Week View</option>
              <option value="day">Day View</option>
              <option value="agenda">Agenda View</option>
            </select>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">First Day of Week</label>
            <select
              value={calCfg.firstDayOfWeek}
              onChange={(e) =>
                updateCalendar((cur) => ({
                  ...cur,
                  firstDayOfWeek: Number(e.target.value) === 0 ? 0 : 1,
                }))
              }
              className="input-field mt-1"
            >
              <option value={1}>Monday</option>
              <option value={0}>Sunday</option>
            </select>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Default Visibility</label>
            <select
              value={calCfg.defaultVisibility}
              onChange={(e) =>
                updateCalendar((cur) => ({
                  ...cur,
                  defaultVisibility: e.target.value as CalendarEventVisibility,
                }))
              }
              className="input-field mt-1"
            >
              <option value="all_members">All Active Members</option>
              <option value="team_and_project">Team / Project Participants</option>
              <option value="leadership_only">Leadership Only</option>
              <option value="selected_participants">Selected Participants</option>
            </select>
          </div>
          <div className="flex items-end">
            <label className="flex items-start gap-2 rounded-xl border border-beige-200 bg-beige-50 p-2.5 w-full">
              <input
                type="checkbox"
                checked={calCfg.allowCoordinatorProjectScheduling}
                onChange={(e) =>
                  updateCalendar((cur) => ({
                    ...cur,
                    allowCoordinatorProjectScheduling: e.target.checked,
                  }))
                }
                className="mt-0.5"
              />
              <span>
                <strong className="block text-navy-900">Coordinator Project Scheduling</strong>
                <span className="text-[11px] text-slate-600">Allow coordinators to schedule team/project entries</span>
              </span>
            </label>
          </div>
        </div>

        <div>
          <p className="font-semibold uppercase text-navy-800 mb-2">
            Default Reminder Intervals (In-App Live Alerts)
          </p>
          <div className="flex flex-wrap gap-2">
            {ALLOWED_REMINDER_INTERVALS.map((opt) => {
              const checked = calCfg.defaultReminderIntervals.includes(opt.minutes);
              return (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => toggleInterval(opt.minutes)}
                  className={`rounded-full px-3 py-1 font-semibold border transition ${
                    checked
                      ? 'bg-navy-900 border-navy-900 text-white'
                      : 'bg-white border-beige-300 text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Calendar Categories & Colors + Registered Locations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="portal-card p-6 space-y-4">
          <h3 className="font-serif text-lg font-bold text-navy-900">
            Calendar Categories &amp; Colors
          </h3>
          <div className="space-y-2">
            {calCfg.categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-beige-200 bg-beige-50/70 px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="color"
                    value={cat.color}
                    onChange={(e) =>
                      updateCalendar((cur) => ({
                        ...cur,
                        categories: cur.categories.map((c) =>
                          c.id === cat.id ? { ...c, color: e.target.value } : c,
                        ),
                      }))
                    }
                    className="h-7 w-9 rounded border border-beige-300 cursor-pointer shrink-0"
                  />
                  <span className="font-semibold text-navy-900 truncate">{cat.label}</span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                  <input
                    type="checkbox"
                    checked={cat.enabled}
                    onChange={(e) =>
                      updateCalendar((cur) => ({
                        ...cur,
                        categories: cur.categories.map((c) =>
                          c.id === cat.id ? { ...c, enabled: e.target.checked } : c,
                        ),
                      }))
                    }
                  />
                  Enabled
                </label>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-beige-200">
            <input
              type="color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value)}
              className="h-9 w-10 rounded border border-beige-300"
            />
            <input
              value={newCatLabel}
              onChange={(e) => setNewCatLabel(e.target.value)}
              placeholder="New category label..."
              className="input-field flex-1"
            />
            <button
              type="button"
              onClick={() => {
                if (!newCatLabel.trim()) return;
                const id = newCatLabel
                  .trim()
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '_');
                updateCalendar((cur) => ({
                  ...cur,
                  categories: [
                    ...cur.categories,
                    {
                      id,
                      label: newCatLabel.trim(),
                      color: newCatColor,
                      enabled: true,
                      sortOrder: cur.categories.length + 1,
                    },
                  ],
                }));
                setNewCatLabel('');
              }}
              className="btn-secondary shrink-0"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>

        <div className="portal-card p-6 space-y-4">
          <h3 className="font-serif text-lg font-bold text-navy-900">
            Available Society Rooms &amp; Venues
          </h3>
          <p className="text-[11px] text-slate-600">
            Overlap checks raise advisory warnings when two timed schedules select the same location (hard database room locking is not claimed on Spark).
          </p>
          <div className="flex flex-wrap gap-2">
            {calCfg.locations.map((loc) => (
              <span
                key={loc}
                className="inline-flex items-center gap-1.5 rounded-full border border-beige-300 bg-beige-100 px-3 py-1 font-semibold text-navy-900"
              >
                {loc}
                <button
                  type="button"
                  onClick={() =>
                    updateCalendar((cur) => ({
                      ...cur,
                      locations: cur.locations.filter((x) => x !== loc),
                    }))
                  }
                  className="text-rose-700 hover:text-rose-900"
                  aria-label={`Remove ${loc}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-beige-200">
            <input
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="Add room or hall name..."
              className="input-field flex-1"
            />
            <button
              type="button"
              onClick={() => {
                if (!newLocation.trim()) return;
                updateCalendar((cur) => ({
                  ...cur,
                  locations: Array.from(new Set([...cur.locations, newLocation.trim()])),
                }));
                setNewLocation('');
              }}
              className="btn-secondary shrink-0"
            >
              <Plus className="h-3.5 w-3.5" /> Add Room
            </button>
          </div>
        </div>
      </div>

      {/* Academic Planning & Restricted Windows */}
      <div className="portal-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-rose-700" />
          <div>
            <h3 className="font-serif text-lg font-bold text-navy-900">
              Academic Planning, Examination Periods &amp; Restricted Windows
            </h3>
            <p className="text-slate-600">
              Define exam schedules, college holidays, and publication windows dynamically. Schedules overlapping restricted periods trigger clear conflict warnings.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 rounded-xl border border-beige-200 bg-beige-50/70 p-4">
          <div className="lg:col-span-2">
            <label className="font-semibold uppercase text-navy-800">Policy Title</label>
            <input
              value={polTitle}
              onChange={(e) => setPolTitle(e.target.value)}
              placeholder="e.g., 2nd Prof University Exam Period"
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Kind</label>
            <select
              value={polKind}
              onChange={(e) => setPolKind(e.target.value as AcademicPolicyKind)}
              className="input-field mt-1"
            >
              <option value="exam_period">Examination Period</option>
              <option value="holiday">Holiday</option>
              <option value="college_event">College Event</option>
              <option value="restricted_window">Restricted Activity Period</option>
              <option value="publication_window">Publication Planning Window</option>
            </select>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Severity</label>
            <select
              value={polSeverity}
              onChange={(e) => setPolSeverity(e.target.value as 'advisory' | 'restricted')}
              className="input-field mt-1"
            >
              <option value="restricted">Restricted (Strong Warning)</option>
              <option value="advisory">Advisory Notice</option>
            </select>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Start Date</label>
            <input
              type="date"
              value={polStart}
              onChange={(e) => setPolStart(e.target.value)}
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">End Date</label>
            <input
              type="date"
              value={polEnd}
              onChange={(e) => setPolEnd(e.target.value)}
              className="input-field mt-1"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="font-semibold uppercase text-navy-800">Target Batches / Departments (Optional CSV)</label>
            <input
              value={polBatches}
              onChange={(e) => setPolBatches(e.target.value)}
              placeholder="e.g., 2024, 2025 MBBS (leave blank for all)"
              className="input-field mt-1"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="font-semibold uppercase text-navy-800">Notes</label>
            <input
              value={polNotes}
              onChange={(e) => setPolNotes(e.target.value)}
              placeholder="Optional planning guidance"
              className="input-field mt-1"
            />
          </div>
          <div className="flex items-end">
            <button type="button" onClick={addPolicy} className="btn-primary w-full">
              <Plus className="h-3.5 w-3.5" /> Add Window
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {calCfg.academicPolicies.map((pol) => (
            <div
              key={pol.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-beige-200 bg-white px-4 py-3"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      pol.severity === 'restricted'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {pol.kind.replace(/_/g, ' ')}
                  </span>
                  <strong className="text-navy-900">{pol.title}</strong>
                  <span className="font-mono text-[11px] text-slate-500">
                    {pol.startDate} → {pol.endDate}
                  </span>
                  {pol.targetBatches.length > 0 && (
                    <span className="rounded-full bg-beige-100 px-2 py-0.5 text-[10px] text-navy-800">
                      Batches: {pol.targetBatches.join(', ')}
                    </span>
                  )}
                </div>
                {pol.notes && <p className="text-[11px] text-slate-600 mt-0.5">{pol.notes}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1 font-semibold">
                  <input
                    type="checkbox"
                    checked={pol.enabled}
                    onChange={(e) =>
                      updateCalendar((cur) => ({
                        ...cur,
                        academicPolicies: cur.academicPolicies.map((x) =>
                          x.id === pol.id ? { ...x, enabled: e.target.checked } : x,
                        ),
                      }))
                    }
                  />
                  Active
                </label>
                <button
                  type="button"
                  onClick={() =>
                    updateCalendar((cur) => ({
                      ...cur,
                      academicPolicies: cur.academicPolicies.filter((x) => x.id !== pol.id),
                    }))
                  }
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                  aria-label={`Delete ${pol.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {calCfg.academicPolicies.length === 0 && (
            <p className="text-slate-500">No academic restriction policies configured yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};

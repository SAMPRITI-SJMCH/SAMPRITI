import React, { useState } from 'react';
import { Award, Info, Lock, Plus, Sliders, Trash2, Trophy } from 'lucide-react';
import type { AchievementMilestoneConfig, DraftPortalConfiguration } from '@/types/domain';

interface PolicyLeaderboardTabProps {
  draft: DraftPortalConfiguration;
  isSuperAdmin: boolean;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

export const PolicyLeaderboardTab: React.FC<PolicyLeaderboardTabProps> = ({
  draft,
  isSuperAdmin,
  onChangeDraft,
}) => {
  const { session, workflowAndCredits } = draft;
  const [badgeTitle, setBadgeTitle] = useState('');
  const [badgeDesc, setBadgeDesc] = useState('');
  const [badgeCredits, setBadgeCredits] = useState('50');

  const addMilestone = () => {
    const title = badgeTitle.trim();
    if (!title) return;
    const badgeCode = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const nextItem: AchievementMilestoneConfig = {
      badgeCode: badgeCode || `badge_${Date.now()}`,
      title,
      description: badgeDesc.trim() || `Unlocked ${title}`,
      minCredits: Math.max(1, Number(badgeCredits) || 50),
      enabled: true,
    };
    onChangeDraft(
      (prev) => ({
        ...prev,
        workflowAndCredits: {
          ...prev.workflowAndCredits,
          achievementMilestones: [...prev.workflowAndCredits.achievementMilestones, nextItem],
        },
      }),
      'milestones',
    );
    setBadgeTitle('');
    setBadgeDesc('');
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex items-start gap-3 text-xs text-navy-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
        <p className="leading-relaxed">
          Configure enrollment access mode, task credit presets, secretary reward limits, achievement
          badges, and leaderboard rules. Security-sensitive limits are strictly enforced in database
          rules and may only be changed by a Super Admin.
        </p>
      </div>

      <div className="portal-card p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Credit Policy, Access Mode &amp; Limits
            </h2>
          </div>
          {!isSuperAdmin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-semibold text-amber-800">
              <Lock className="h-3 w-3" />
              Security fields locked to Super Admin
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-semibold uppercase text-navy-800">
              Fallback Cycle Label (If No Session Active)
            </label>
            <input
              disabled={!isSuperAdmin}
              value={session.academicCycle}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, session: { ...prev.session, academicCycle: e.target.value } }),
                  'session',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Member Registration Mode</label>
            <select
              disabled={!isSuperAdmin}
              value={session.registrationMode}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    session: {
                      ...prev.session,
                      registrationMode: e.target.value as 'invite_only' | 'open',
                    },
                  }),
                  'session',
                )
              }
              className="input-field mt-1"
            >
              <option value="invite_only">Invite-Only (Recommended)</option>
              <option value="open">Open Enrollment Window</option>
            </select>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Secretary Max Credit Award</label>
            <input
              type="number"
              disabled={!isSuperAdmin}
              value={workflowAndCredits.secretaryMaxAwardPerAction}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    workflowAndCredits: {
                      ...prev.workflowAndCredits,
                      secretaryMaxAwardPerAction: Number(e.target.value),
                    },
                  }),
                  'credits',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Deadline Reminder (Hours)</label>
            <input
              type="number"
              value={workflowAndCredits.deadlineReminderHoursBefore}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    workflowAndCredits: {
                      ...prev.workflowAndCredits,
                      deadlineReminderHoursBefore: Number(e.target.value),
                    },
                  }),
                  'credits',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Default Low / Medium Credits</label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <input
                type="number"
                value={workflowAndCredits.defaultLowPriorityCredits}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      workflowAndCredits: {
                        ...prev.workflowAndCredits,
                        defaultLowPriorityCredits: Number(e.target.value),
                      },
                    }),
                    'credits',
                  )
                }
                className="input-field"
                title="Low"
              />
              <input
                type="number"
                value={workflowAndCredits.defaultMediumPriorityCredits}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      workflowAndCredits: {
                        ...prev.workflowAndCredits,
                        defaultMediumPriorityCredits: Number(e.target.value),
                      },
                    }),
                    'credits',
                  )
                }
                className="input-field"
                title="Medium"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Default High / Urgent Credits</label>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <input
                type="number"
                value={workflowAndCredits.defaultHighPriorityCredits}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      workflowAndCredits: {
                        ...prev.workflowAndCredits,
                        defaultHighPriorityCredits: Number(e.target.value),
                      },
                    }),
                    'credits',
                  )
                }
                className="input-field"
                title="High"
              />
              <input
                type="number"
                value={workflowAndCredits.defaultUrgentPriorityCredits}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      workflowAndCredits: {
                        ...prev.workflowAndCredits,
                        defaultUrgentPriorityCredits: Number(e.target.value),
                      },
                    }),
                    'credits',
                  )
                }
                className="input-field"
                title="Urgent"
              />
            </div>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy-800">
          <input
            type="checkbox"
            disabled={!isSuperAdmin}
            checked={session.allowSelfProfileEdit}
            onChange={(e) =>
              onChangeDraft(
                (prev) => ({
                  ...prev,
                  session: { ...prev.session, allowSelfProfileEdit: e.target.checked },
                }),
                'session',
              )
            }
          />
          Allow members to update their own profile bio, designation, and avatar
        </label>
      </div>

      <div className="portal-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-navy-800" />
          <h2 className="font-serif text-xl font-bold text-navy-900">Leaderboard Presentation</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <label className="inline-flex items-center gap-2 font-semibold text-navy-800 pt-2">
            <input
              type="checkbox"
              checked={workflowAndCredits.leaderboard.enabled}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    workflowAndCredits: {
                      ...prev.workflowAndCredits,
                      leaderboard: {
                        ...prev.workflowAndCredits.leaderboard,
                        enabled: e.target.checked,
                      },
                    },
                  }),
                  'leaderboard',
                )
              }
            />
            Display Society Leaderboard
          </label>
          <div>
            <label className="font-semibold uppercase text-navy-800">Top Podium Count (1–10)</label>
            <input
              type="number"
              min={1}
              max={10}
              value={workflowAndCredits.leaderboard.podiumSize}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    workflowAndCredits: {
                      ...prev.workflowAndCredits,
                      leaderboard: {
                        ...prev.workflowAndCredits.leaderboard,
                        podiumSize: Number(e.target.value),
                      },
                    },
                  }),
                  'leaderboard',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Tie-Breaker Rule</label>
            <select
              value={workflowAndCredits.leaderboard.tieBreaker}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    workflowAndCredits: {
                      ...prev.workflowAndCredits,
                      leaderboard: {
                        ...prev.workflowAndCredits.leaderboard,
                        tieBreaker: e.target.value as 'completed_tasks' | 'earliest_joined',
                      },
                    },
                  }),
                  'leaderboard',
                )
              }
              className="input-field mt-1"
            >
              <option value="completed_tasks">Most Completed Tasks</option>
              <option value="earliest_joined">Earliest Joined Member</option>
            </select>
          </div>
        </div>
      </div>

      <div className="portal-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-navy-800" />
          <h2 className="font-serif text-xl font-bold text-navy-900">Achievement Milestones</h2>
        </div>
        <div className="space-y-2 text-xs">
          {workflowAndCredits.achievementMilestones.map((m) => (
            <div
              key={m.badgeCode}
              className="flex items-center justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50 px-3.5 py-2.5"
            >
              <div>
                <p className="font-semibold text-navy-900">{m.title}</p>
                <p className="text-slate-600">{m.description}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      workflowAndCredits: {
                        ...prev.workflowAndCredits,
                        achievementMilestones: prev.workflowAndCredits.achievementMilestones.filter(
                          (x) => x.badgeCode !== m.badgeCode,
                        ),
                      },
                    }),
                    'milestones',
                  )
                }
                className="text-slate-400 hover:text-rose-700"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
          <input
            value={badgeTitle}
            onChange={(e) => setBadgeTitle(e.target.value)}
            placeholder="Badge title"
            className="input-field"
          />
          <input
            value={badgeDesc}
            onChange={(e) => setBadgeDesc(e.target.value)}
            placeholder="Milestone description"
            className="input-field sm:col-span-2"
          />
          <div className="flex gap-2">
            <input
              type="number"
              value={badgeCredits}
              onChange={(e) => setBadgeCredits(e.target.value)}
              placeholder="Min credits"
              className="input-field w-24"
            />
            <button type="button" onClick={addMilestone} className="btn-secondary shrink-0">
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

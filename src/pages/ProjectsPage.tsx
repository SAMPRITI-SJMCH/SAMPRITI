import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  FolderKanban,
  Layers,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { BUILTIN_PROJECT_TEMPLATES } from '@/config/defaultProjectTemplates';
import { computeProjectProgress } from '@/services/db/projects.repo';
import { backendApi } from '@/services/functions/backendApi';
import type { SaveFeedbackMessage } from '@/components/ui/SaveFeedback';
import { ProjectStatusBadge } from '@/components/projects/ProjectWorkspaceTabs';
import { formatDisplayDate } from '@/utils/dateFormat';
import { formatFriendlyError, type FormattedErrorDetail } from '@/utils/errorMessages';
import type { ProjectLifecycleStatus, ProjectTeamAllocation } from '@/types/domain';

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const { identity } = useAuth();
  const {
    scopedProjects: projects,
    scopedTasks: tasks,
    projectTemplates,
    members,
    hasPermission,
    isViewingHistoricalSession,
    selectedSession,
  } = usePortalData();

  const uid = identity?.uid || '';
  const canManageProjects = hasPermission('projects.manage');
  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);

  const availableTemplates = useMemo(() => {
    const merged = new Map<string, (typeof BUILTIN_PROJECT_TEMPLATES)[number]>();
    for (const tpl of BUILTIN_PROJECT_TEMPLATES) merged.set(tpl.id, tpl);
    for (const tpl of projectTemplates) {
      if (tpl.status === 'published' || canManageProjects) merged.set(tpl.id, tpl);
    }
    return Array.from(merged.values());
  }, [projectTemplates, canManageProjects]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectLifecycleStatus>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'coordinating' | 'participating'>('all');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<'template' | 'blank'>('template');
  const [selectedTemplateId, setSelectedTemplateId] = useState(BUILTIN_PROJECT_TEMPLATES[0].id);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Publications & Newsletter');
  const [objectivesText, setObjectivesText] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deadline, setDeadline] = useState(() => new Date(Date.now() + 24 * 86_400_000).toISOString().slice(0, 10));
  const [coordinatorUids, setCoordinatorUids] = useState<string[]>(() => (uid ? [uid] : []));
  const [blankTeams, setBlankTeams] = useState<ProjectTeamAllocation[]>([]);
  const [templateAssignments, setTemplateAssignments] = useState<
    Record<string, { leaderUid: string; memberUids: string[] }>
  >({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormattedErrorDetail | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedTemplate = useMemo(
    () => availableTemplates.find((t) => t.id === selectedTemplateId) || availableTemplates[0],
    [availableTemplates, selectedTemplateId],
  );

  const openWizard = (mode: 'template' | 'blank') => {
    setError(null);
    setCreateMode(mode);
    const tpl = BUILTIN_PROJECT_TEMPLATES[0];
    setSelectedTemplateId(tpl.id);
    if (mode === 'template') {
      setTitle('Winter Edition Newsletter 2026');
      setDescription(tpl.description);
    } else {
      setTitle('');
      setDescription('');
      setCategory(tpl.category);
      setObjectivesText('');
      setBlankTeams([{
        teamId: 'pteam_1',
        teamName: 'Core Execution Team',
        roleDescription: 'Handles primary project milestones.',
        leaderUid: uid,
        memberUids: uid ? [uid] : [],
      }]);
    }
    setStartDate(new Date().toISOString().slice(0, 10));
    setDeadline(new Date(Date.now() + 24 * 86_400_000).toISOString().slice(0, 10));
    setCoordinatorUids(uid ? [uid] : []);
    const initAssign: Record<string, { leaderUid: string; memberUids: string[] }> = {};
    for (const tb of tpl.teamBlueprints) {
      initAssign[tb.key] = { leaderUid: uid, memberUids: uid ? [uid] : [] };
    }
    setTemplateAssignments(initAssign);
    setShowCreateModal(true);
  };

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = availableTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    setDescription(tpl.description);
    const next: Record<string, { leaderUid: string; memberUids: string[] }> = {};
    for (const tb of tpl.teamBlueprints) {
      next[tb.key] = { leaderUid: uid, memberUids: uid ? [uid] : [] };
    }
    setTemplateAssignments(next);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let result: Awaited<ReturnType<typeof backendApi.createOrUpdateProject>>;
      if (createMode === 'template' && selectedTemplate) {
        result = await backendApi.launchProjectFromTemplate({
          templateId: selectedTemplate.id,
          title,
          description,
          startDate,
          deadline,
          coordinatorUids,
          teamAssignments: selectedTemplate.teamBlueprints.map((tb) => {
            const a = templateAssignments[tb.key] || { leaderUid: uid, memberUids: uid ? [uid] : [] };
            return {
              blueprintKey: tb.key,
              teamName: tb.name,
              leaderUid: a.leaderUid || uid,
              memberUids: a.memberUids.length > 0 ? a.memberUids : [a.leaderUid || uid],
            };
          }),
        });
      } else {
        result = await backendApi.createOrUpdateProject({
          title,
          description,
          objectives: objectivesText.split('\n').map((s) => s.trim()).filter(Boolean),
          category,
          status: 'planned',
          startDate,
          deadline,
          coordinatorUids,
          teams: blankTeams,
        });
      }
      setShowCreateModal(false);
      const projectSaveFeedback: SaveFeedbackMessage = {
        message: 'Project created successfully.',
        warnings: result.warnings,
      };
      navigate(`/projects/${result.projectId}`, { state: { projectSaveFeedback } });
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to create project.', 'ProjectsPage'));
    } finally {
      setBusy(false);
    }
  };

  const filteredProjects = useMemo(
    () =>
      projects.filter((p) => {
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (scopeFilter === 'coordinating' && !p.coordinatorUids.includes(uid)) return false;
        if (scopeFilter === 'participating' && !p.participantMemberUids.includes(uid)) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          const match =
            p.title.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.teams.some((t) => t.teamName.toLowerCase().includes(q));
          if (!match) return false;
        }
        return true;
      }),
    [projects, statusFilter, scopeFilter, search, uid],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="scroll-mt-28 font-serif text-3xl font-bold text-navy-900">Projects &amp; Editions</h1>
          <p className="text-sm text-slate-600">
            Coordinate multi-team society initiatives with milestones, sequential/parallel workflows, and credits
            {selectedSession ? ` (${selectedSession.label})` : ''}.
          </p>
        </div>

        {canManageProjects && !isViewingHistoricalSession && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const res = await backendApi.initializeDefaultProjectTemplates();
                  setNotice(`Synced ${res.count} reusable project blueprints.`);
                } catch (err) {
                  setError(formatFriendlyError(err, 'Unable to sync blueprints.', 'ProjectsPage'));
                } finally {
                  setBusy(false);
                }
              }}
              className="btn-secondary text-xs"
            >
              <Layers className="h-3.5 w-3.5" />
              Save Blueprints to Portal
            </button>
            <button type="button" onClick={() => openWizard('template')} className="btn-secondary text-xs">
              <Sparkles className="h-3.5 w-3.5" />
              Launch from Template
            </button>
            <button type="button" onClick={() => openWizard('blank')} className="btn-primary text-xs">
              <Plus className="h-4 w-4" />
              New Blank Project
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="font-semibold">{error.friendlyMessage}</p>
            <details className="text-[11px] text-rose-700">
              <summary className="cursor-pointer font-medium hover:underline">Developer details</summary>
              <p className="mt-1 font-mono break-all">{error.technicalDetails}</p>
            </details>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="btn-secondary py-1 px-2.5 text-xs shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="portal-card p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Accessible Projects</p>
          <p className="mt-1 font-serif text-2xl font-bold text-navy-900">{projects.length}</p>
        </div>
        <div className="portal-card p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Active</p>
          <p className="mt-1 font-serif text-2xl font-bold text-emerald-700">
            {projects.filter((p) => p.status === 'active').length}
          </p>
        </div>
        <div className="portal-card p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Final Review / Done</p>
          <p className="mt-1 font-serif text-2xl font-bold text-navy-900">
            {projects.filter((p) => p.status === 'under_final_review' || p.status === 'completed').length}
          </p>
        </div>
        <div className="portal-card p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Project Templates</p>
          <p className="mt-1 font-serif text-2xl font-bold text-navy-900">{availableTemplates.length}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="portal-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects, categories, teams..."
            className="input-field pl-9 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectLifecycleStatus)}
          className="input-field text-xs"
          aria-label="Filter by project status"
        >
          <option value="all">All Lifecycle States</option>
          <option value="draft">Draft</option>
          <option value="planned">Planned</option>
          <option value="active">Active</option>
          <option value="on_hold">On Hold</option>
          <option value="under_final_review">Under Final Review</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </select>
        <select
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value as 'all' | 'coordinating' | 'participating')}
          className="input-field text-xs"
          aria-label="Filter by involvement"
        >
          <option value="all">All Visible Projects</option>
          <option value="coordinating">Coordinating</option>
          <option value="participating">My Teams</option>
        </select>
      </div>

      {/* Project Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredProjects.map((project) => {
          const projTasks = tasks.filter((t) => t.projectId === project.id);
          const canViewAllProjectTasks =
            hasPermission('projects.manage') ||
            hasPermission('tasks.manage') ||
            project.coordinatorUids.includes(uid);
          const progress = computeProjectProgress(project, projTasks, [], [], {
            canViewAllProjectTasks,
            viewerUid: uid,
          });
          return (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className="portal-card p-6 hover:shadow-elevated transition flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ProjectStatusBadge status={project.status} />
                  <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-[11px] font-semibold text-navy-900">
                    {project.category}
                  </span>
                </div>
                <h2 className="font-serif text-2xl font-bold text-navy-900">{project.title}</h2>
                <p className="text-xs text-slate-600 line-clamp-2">{project.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  {project.teams.map((t) => (
                    <span
                      key={t.teamId}
                      className="rounded-full border border-navy-100 bg-navy-50 px-2.5 py-0.5 text-[11px] font-semibold text-navy-800"
                    >
                      {t.teamName}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-beige-200 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-navy-900 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    {progress.overallAvailable
                      ? `Overall: ${progress.overallCompletedRequiredCount} of ${progress.overallRequiredCount} required tasks`
                      : 'Overall: Aggregate pending sync'}
                  </span>
                  <span className="font-mono font-bold text-navy-900">
                    {progress.overallAvailable ? `${progress.overallPercent}%` : 'Scoped'}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-beige-200 overflow-hidden">
                  <div
                    className="h-full bg-navy-800"
                    style={{ width: `${progress.overallAvailable ? progress.overallPercent : 0}%` }}
                  />
                </div>
                {progress.myWork.assignedCount > 0 && (
                  <p className="text-[11px] font-medium text-emerald-800">
                    My assigned work: {progress.myWork.completedCount} of {progress.myWork.assignedCount} approved ({progress.myWork.percent}%)
                  </p>
                )}
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {project.participantMemberUids.length} members
                  </span>
                  <span>Due {formatDisplayDate(project.deadline)}</span>
                </div>
              </div>
            </Link>
          );
        })}

        {filteredProjects.length === 0 && (
          <div className="portal-card p-10 text-center col-span-full space-y-2">
            <FolderKanban className="h-8 w-8 text-navy-400 mx-auto" />
            <p className="text-sm font-semibold text-navy-900">No projects match this filter.</p>
            <p className="text-xs text-slate-500">
              Authorized administrators can launch a Newsletter or Journal initiative from a reusable blueprint above.
            </p>
          </div>
        )}
      </div>

      {/* Create Project Wizard Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-navy-950/60 p-4 py-8">
          <form
            onSubmit={handleCreateSubmit}
            className="portal-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {createMode === 'template' ? 'Launch Multi-Team Project from Blueprint' : 'Create Blank Project'}
              </h2>
              <button
                type="button"
                aria-label="Close project wizard"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createMode === 'template' && (
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Select Project Blueprint</label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => handleSelectTemplate(e.target.value)}
                  className="input-field mt-1 text-xs"
                >
                  {availableTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.teamBlueprints.length} teams • {tpl.taskBlueprints.length} starter tasks)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs font-bold uppercase text-navy-800">Project Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input-field mt-1"
                  placeholder="e.g., Winter Edition Newsletter 2026"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-bold uppercase text-navy-800">Description &amp; Scope</label>
                <textarea
                  required
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="input-field mt-1 text-xs"
                />
              </div>
              {createMode === 'blank' && (
                <>
                  <div>
                    <label className="text-xs font-bold uppercase text-navy-800">Category</label>
                    <input
                      required
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="input-field mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold uppercase text-navy-800">Objectives (One per line)</label>
                    <textarea
                      rows={2}
                      value={objectivesText}
                      onChange={(e) => setObjectivesText(e.target.value)}
                      className="input-field mt-1 text-xs"
                    />
                  </div>
                </>
              )}
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Start Date</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-field mt-1 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Target Deadline</label>
                <input
                  type="date"
                  required
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="input-field mt-1 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-navy-800">
                Appoint Project Coordinators ({coordinatorUids.length} selected)
              </label>
              <div className="mt-1 max-h-28 overflow-y-auto rounded-xl border border-beige-200 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                {activeMembers.map((m) => (
                  <label key={m.uid} className="flex items-center gap-2 p-1 rounded hover:bg-beige-50">
                    <input
                      type="checkbox"
                      checked={coordinatorUids.includes(m.uid)}
                      onChange={() =>
                        setCoordinatorUids((prev) =>
                          prev.includes(m.uid) ? prev.filter((id) => id !== m.uid) : [...prev, m.uid],
                        )
                      }
                    />
                    <span className="truncate">{m.name} ({m.designation})</span>
                  </label>
                ))}
              </div>
            </div>

            {createMode === 'template' && selectedTemplate && (
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase text-navy-800">
                  Assign Team Leaders &amp; Members for Blueprint Teams
                </p>
                {selectedTemplate.teamBlueprints.map((tb) => {
                  const cur = templateAssignments[tb.key] || { leaderUid: uid, memberUids: uid ? [uid] : [] };
                  return (
                    <div key={tb.key} className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-2 text-xs">
                      <p className="font-bold text-navy-900">{tb.name}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold uppercase text-amber-900">Team Leader</label>
                          <select
                            value={cur.leaderUid}
                            onChange={(e) =>
                              setTemplateAssignments((prev) => ({
                                ...prev,
                                [tb.key]: {
                                  leaderUid: e.target.value,
                                  memberUids: Array.from(new Set([e.target.value, ...cur.memberUids])),
                                },
                              }))
                            }
                            className="input-field mt-1 text-xs"
                          >
                            {activeMembers.map((m) => (
                              <option key={m.uid} value={m.uid}>
                                {m.name} — {m.designation}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold uppercase text-slate-500">
                            Members ({cur.memberUids.length})
                          </label>
                          <div className="mt-1 max-h-20 overflow-y-auto bg-white border border-beige-200 rounded-lg p-1.5 space-y-1">
                            {activeMembers.map((m) => (
                              <label key={m.uid} className="flex items-center gap-1.5 text-[11px]">
                                <input
                                  type="checkbox"
                                  disabled={m.uid === cur.leaderUid}
                                  checked={m.uid === cur.leaderUid || cur.memberUids.includes(m.uid)}
                                  onChange={() =>
                                    setTemplateAssignments((prev) => ({
                                      ...prev,
                                      [tb.key]: {
                                        ...cur,
                                        memberUids: cur.memberUids.includes(m.uid)
                                          ? cur.memberUids.filter((id) => id !== m.uid)
                                          : [...cur.memberUids, m.uid],
                                      },
                                    }))
                                  }
                                />
                                <span className="truncate">{m.name}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {createMode === 'blank' && (
              <div className="space-y-2 rounded-xl border border-beige-200 bg-beige-50/60 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase text-navy-800">Initial Team</span>
                  <button
                    type="button"
                    onClick={() =>
                      setBlankTeams((prev) => [
                        ...prev,
                        {
                          teamId: `pteam_${prev.length + 1}`,
                          teamName: `Team ${prev.length + 1}`,
                          leaderUid: uid,
                          memberUids: uid ? [uid] : [],
                        },
                      ])
                    }
                    className="text-xs font-semibold text-navy-800 hover:underline"
                  >
                    + Add Another Team
                  </button>
                </div>
                {blankTeams.map((t, idx) => (
                  <div key={t.teamId} className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-beige-200 pt-2">
                    <input
                      value={t.teamName}
                      onChange={(e) =>
                        setBlankTeams((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, teamName: e.target.value } : x)),
                        )
                      }
                      className="input-field text-xs"
                      placeholder="Team name"
                    />
                    <select
                      value={t.leaderUid}
                      onChange={(e) =>
                        setBlankTeams((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  leaderUid: e.target.value,
                                  memberUids: Array.from(new Set([e.target.value, ...x.memberUids])),
                                }
                              : x,
                          ),
                        )
                      }
                      className="input-field text-xs"
                    >
                      {activeMembers.map((m) => (
                        <option key={m.uid} value={m.uid}>
                          Lead: {m.name}
                        </option>
                      ))}
                    </select>
                    <fieldset className="sm:col-span-2 min-w-0">
                      <legend className="text-[10px] font-bold uppercase text-slate-600">
                        Members for {t.teamName || 'this team'}
                      </legend>
                      <div className="max-h-24 overflow-y-auto rounded-lg border border-beige-200 bg-white p-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
                        {activeMembers.map((member) => (
                          <label key={member.uid} className="flex items-center gap-1.5 text-[11px]">
                            <input
                              type="checkbox"
                              disabled={member.uid === t.leaderUid}
                              checked={member.uid === t.leaderUid || t.memberUids.includes(member.uid)}
                              onChange={(event) => {
                                const checked = event.target.checked;
                                setBlankTeams((teams) => teams.map((team) => team.teamId !== t.teamId ? team : {
                                  ...team,
                                  memberUids: checked
                                    ? [...team.memberUids, member.uid]
                                    : team.memberUids.filter((uid) => uid !== member.uid),
                                }));
                              }}
                            />
                            <span className="truncate">{member.name}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? 'Creating...' : createMode === 'template' ? 'Launch Project' : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

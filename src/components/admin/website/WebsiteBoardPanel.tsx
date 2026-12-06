import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Lock, Plus, Save, Trash2, UserPlus, Users } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import type {
  AcademicSession,
  CmsPublishStatus,
  EditorialBoard,
  EditorialBoardGroupType,
  MediaAsset,
  MemberProfile,
  PublicBoardMemberEntry,
} from '@/types/domain';

interface WebsiteBoardPanelProps {
  boards: EditorialBoard[];
  members: MemberProfile[];
  mediaAssets: MediaAsset[];
  sessions: AcademicSession[];
  activeSessionId?: string;
  canManageBoard: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

const GROUP_OPTIONS: Array<{ id: EditorialBoardGroupType; label: string }> = [
  { id: 'faculty_advisors', label: 'Faculty Advisors' },
  { id: 'office_bearers', label: 'Office Bearers' },
  { id: 'editorial_committee', label: 'Editorial Committee' },
  { id: 'student_editors', label: 'Student Editors' },
  { id: 'custom', label: 'Custom Group' },
];

export const WebsiteBoardPanel: React.FC<WebsiteBoardPanelProps> = ({
  boards,
  members,
  mediaAssets,
  sessions,
  activeSessionId,
  canManageBoard,
  busy,
  runAction,
}) => {
  const [editingId, setEditingId] = useState<string | undefined>(boards[0]?.id);
  const [title, setTitle] = useState(boards[0]?.title || 'Editorial Board 2026–2027');
  const [sessionId, setSessionId] = useState(boards[0]?.sessionId || activeSessionId || '2026-2027');
  const [isCurrentBoard, setIsCurrentBoard] = useState(boards[0]?.isCurrentBoard ?? true);
  const [boardMembers, setBoardMembers] = useState<PublicBoardMemberEntry[]>(boards[0]?.members || []);
  const [importMemberUid, setImportMemberUid] = useState('');

  const activePortalMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);
  const selectedSessionObj = sessions.find((s) => s.id === sessionId);
  const isArchivedSession = selectedSessionObj?.status === 'archived';
  const portraitAssets = mediaAssets.filter((m) => m.status !== 'archived' && m.assetType !== 'publication_pdf');

  const loadBoard = (b: EditorialBoard) => {
    setEditingId(b.id);
    setTitle(b.title);
    setSessionId(b.sessionId);
    setIsCurrentBoard(b.isCurrentBoard);
    setBoardMembers(structuredClone(b.members || []));
  };

  // Imports ONLY selected public display attributes — never reads or copies private phone/credentials
  const handleSafeImportMember = () => {
    const picked = activePortalMembers.find((m) => m.uid === importMemberUid);
    if (!picked) return;
    setBoardMembers((prev) => [
      ...prev,
      {
        id: `bm_${picked.uid}_${Date.now().toString(36).slice(-3)}`,
        importedFromUid: picked.uid,
        displayName: picked.name,
        publicDesignation: picked.designation || 'Editorial Member',
        departmentOrBatch: picked.batchOrDepartment || '',
        groupType: 'office_bearers',
        groupLabel: 'Office Bearers',
        bio: picked.bio || '',
        sortOrder: prev.length + 1,
        approvedForPublicDisplay: false, // Requires explicit checkbox review before public display
      },
    ]);
    setImportMemberUid('');
  };

  const moveRow = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= boardMembers.length) return;
    const copy = [...boardMembers];
    const [picked] = copy.splice(idx, 1);
    copy.splice(target, 0, picked);
    setBoardMembers(copy.map((r, i) => ({ ...r, sortOrder: i + 1 })));
  };

  const handleSave = (nextStatus: CmsPublishStatus) => {
    void runAction(async () => {
      const res = await backendApi.saveEditorialBoard({
        boardId: editingId,
        title,
        sessionId,
        sessionLabel: selectedSessionObj?.label || sessionId,
        isCurrentBoard,
        status: nextStatus,
        members: boardMembers,
      });
      setEditingId(res.boardId);
      return `Saved editorial board "${title}" (${nextStatus}).`;
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Left: Session Boards */}
      <div className="xl:col-span-4 rounded-2xl border border-beige-300 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
            <Users className="h-4 w-4" /> Editorial Boards ({boards.length})
          </h3>
          {canManageBoard && (
            <button
              type="button"
              onClick={() => {
                setEditingId(undefined);
                setTitle(`Editorial Board (${activeSessionId || 'New Session'})`);
                setSessionId(activeSessionId || '2026-2027');
                setIsCurrentBoard(false);
                setBoardMembers([]);
              }}
              className="text-xs font-semibold text-navy-800 hover:underline"
            >
              + New Session Board
            </button>
          )}
        </div>

        <div className="space-y-2">
          {boards.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => loadBoard(b)}
              className={`w-full text-left rounded-xl border p-3 transition ${
                editingId === b.id ? 'border-navy-900 bg-navy-50/70' : 'border-beige-200 bg-beige-50/50'
              }`}
            >
              <p className="text-xs font-bold text-navy-900">{b.title}</p>
              <p className="text-[11px] text-slate-600">
                {b.sessionLabel} • {b.members.filter((m) => m.approvedForPublicDisplay).length} public profiles • {b.status}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Board Profiles & Safe Member Import */}
      <div className="xl:col-span-8 rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
          <div>
            <h4 className="font-serif text-base font-bold text-navy-900">
              Editorial Board &amp; Advisors Roster
            </h4>
            <p className="text-[11px] text-slate-500">
              Snapshots are isolated by Academic Session. Updating a current member&apos;s designation never alters historical published boards.
            </p>
          </div>
          {canManageBoard && !isArchivedSession && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => handleSave('draft')} className="btn-secondary py-1.5 px-3 text-xs">
                <Save className="h-3.5 w-3.5" /> Save Draft
              </button>
              <button type="button" disabled={busy} onClick={() => handleSave('published')} className="btn-primary py-1.5 px-3 text-xs">
                Publish Board
              </button>
            </div>
          )}
        </div>

        {isArchivedSession && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <Lock className="inline h-3.5 w-3.5 mr-1.5" />
            <strong>Archived Session Snapshot:</strong> This historical editorial board is locked to preserve institutional records.
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Board Title</label>
            <input value={title} disabled={isArchivedSession} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Academic Session</label>
            <select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.label} ({s.status})</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
              <input type="checkbox" disabled={isArchivedSession} checked={isCurrentBoard} onChange={(e) => setIsCurrentBoard(e.target.checked)} />
              Set as Primary Current Academic Session Board
            </label>
          </div>
        </div>

        {/* Safe Opt-In Import */}
        {canManageBoard && !isArchivedSession && (
          <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 flex flex-wrap items-center gap-2 text-xs">
            <select
              value={importMemberUid}
              onChange={(e) => setImportMemberUid(e.target.value)}
              className="flex-1 min-w-[200px] rounded-xl border border-beige-300 bg-white px-3 py-1.5"
            >
              <option value="">Import public display profile from Member Directory...</option>
              {activePortalMembers.map((m) => (
                <option key={m.uid} value={m.uid}>{m.name} ({m.designation})</option>
              ))}
            </select>
            <button type="button" onClick={handleSafeImportMember} disabled={!importMemberUid} className="btn-secondary py-1.5 px-3 text-xs disabled:opacity-50">
              <UserPlus className="h-3.5 w-3.5" /> Import Profile (Private Fields Excluded)
            </button>
            <button
              type="button"
              onClick={() =>
                setBoardMembers((prev) => [
                  ...prev,
                  {
                    id: `bm_ext_${Date.now().toString(36)}`,
                    displayName: '',
                    publicDesignation: 'Faculty Advisor',
                    groupType: 'faculty_advisors',
                    groupLabel: 'Faculty Advisors',
                    bio: '',
                    sortOrder: prev.length + 1,
                    approvedForPublicDisplay: false,
                  },
                ])
              }
              className="rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="inline h-3.5 w-3.5 mr-1" /> Add Advisor / External Entry
            </button>
          </div>
        )}

        {/* Member Cards List */}
        <div className="space-y-3">
          {boardMembers.map((bm, idx) => (
            <div key={bm.id} className="rounded-xl border border-beige-300 bg-beige-50/40 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 font-bold text-navy-900">
                  <input
                    type="checkbox"
                    disabled={isArchivedSession}
                    checked={bm.approvedForPublicDisplay}
                    onChange={(e) =>
                      setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, approvedForPublicDisplay: e.target.checked } : x))
                    }
                  />
                  Approved for Public Website Display
                </label>
                {!isArchivedSession && (
                  <div className="flex items-center gap-1">
                    <button type="button" disabled={idx === 0} onClick={() => moveRow(idx, -1)} className="rounded p-1 hover:bg-white disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" disabled={idx === boardMembers.length - 1} onClick={() => moveRow(idx, 1)} className="rounded p-1 hover:bg-white disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setBoardMembers((prev) => prev.filter((_, i) => i !== idx))} className="rounded p-1 text-rose-700 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <input placeholder="Display Name" value={bm.displayName} onChange={(e) => setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, displayName: e.target.value } : x))} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
                <input placeholder="Public Designation" value={bm.publicDesignation} onChange={(e) => setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, publicDesignation: e.target.value } : x))} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
                <select
                  value={bm.groupType}
                  onChange={(e) => {
                    const gt = e.target.value as EditorialBoardGroupType;
                    const lbl = GROUP_OPTIONS.find((g) => g.id === gt)?.label || gt;
                    setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, groupType: gt, groupLabel: lbl } : x));
                  }}
                  className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5"
                >
                  {GROUP_OPTIONS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                </select>
                <input placeholder="Department / Batch" value={bm.departmentOrBatch || ''} onChange={(e) => setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, departmentOrBatch: e.target.value } : x))} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
                <select
                  value={bm.photoAssetId || ''}
                  onChange={(e) => {
                    const asset = portraitAssets.find((a) => a.id === e.target.value);
                    setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, photoAssetId: e.target.value, photoUrl: asset?.url || '' } : x));
                  }}
                  className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5 sm:col-span-2"
                >
                  <option value="">Initials Avatar (No Photo)</option>
                  {portraitAssets.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.status})</option>)}
                </select>
                <textarea rows={2} placeholder="Short approved public bio..." value={bm.bio} onChange={(e) => setBoardMembers((prev) => prev.map((x, i) => i === idx ? { ...x, bio: e.target.value } : x))} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5 sm:col-span-3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

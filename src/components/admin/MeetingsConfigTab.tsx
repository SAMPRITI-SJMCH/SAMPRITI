import React, { useState } from 'react';
import { Building2, ClipboardList, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { DEFAULT_MEETING_CONFIG } from '@/config/defaultPortalConfig';
import type {
  DraftPortalConfiguration,
  MeetingAttendanceMethod,
  MeetingConfigSettings,
  MinutesApprovalWorkflowMode,
  SocietyRoomConfig,
} from '@/types/domain';

interface MeetingsConfigTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (
    updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration,
    section: string,
  ) => void;
}

export const MeetingsConfigTab: React.FC<MeetingsConfigTabProps> = ({
  draft,
  onChangeDraft,
}) => {
  const mtgCfg: MeetingConfigSettings = {
    ...DEFAULT_MEETING_CONFIG,
    ...(draft.meetingConfig || {}),
    categories:
      draft.meetingConfig?.categories?.length
        ? draft.meetingConfig.categories
        : DEFAULT_MEETING_CONFIG.categories,
    rooms:
      draft.meetingConfig?.rooms?.length
        ? draft.meetingConfig.rooms
        : DEFAULT_MEETING_CONFIG.rooms,
    defaultAllowedAttendanceMethods:
      draft.meetingConfig?.defaultAllowedAttendanceMethods?.length
        ? draft.meetingConfig.defaultAllowedAttendanceMethods
        : DEFAULT_MEETING_CONFIG.defaultAllowedAttendanceMethods,
  };

  const [newCatLabel, setNewCatLabel] = useState('');
  const [roomName, setRoomName] = useState('');
  const [roomLocation, setRoomLocation] = useState('');
  const [roomCapacity, setRoomCapacity] = useState(20);
  const [roomHours, setRoomHours] = useState('09:00 AM – 06:00 PM');
  const [roomInstructions, setRoomInstructions] = useState('');

  const updateMtg = (updater: (cur: MeetingConfigSettings) => MeetingConfigSettings) => {
    onChangeDraft(
      (prev) => ({
        ...prev,
        meetingConfig: updater({
          ...DEFAULT_MEETING_CONFIG,
          ...(prev.meetingConfig || {}),
          categories:
            prev.meetingConfig?.categories?.length
              ? prev.meetingConfig.categories
              : DEFAULT_MEETING_CONFIG.categories,
          rooms:
            prev.meetingConfig?.rooms?.length
              ? prev.meetingConfig.rooms
              : DEFAULT_MEETING_CONFIG.rooms,
          defaultAllowedAttendanceMethods:
            prev.meetingConfig?.defaultAllowedAttendanceMethods?.length
              ? prev.meetingConfig.defaultAllowedAttendanceMethods
              : DEFAULT_MEETING_CONFIG.defaultAllowedAttendanceMethods,
        }),
      }),
      'meetingConfig',
    );
  };

  const toggleMethod = (m: MeetingAttendanceMethod) => {
    updateMtg((cur) => {
      const exists = cur.defaultAllowedAttendanceMethods.includes(m);
      const next = exists
        ? cur.defaultAllowedAttendanceMethods.filter((x) => x !== m)
        : [...cur.defaultAllowedAttendanceMethods, m];
      return {
        ...cur,
        defaultAllowedAttendanceMethods: next.length > 0 ? next : ['manual'],
      };
    });
  };

  const addCategory = () => {
    if (!newCatLabel.trim()) return;
    const id = newCatLabel
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    updateMtg((cur) => ({
      ...cur,
      categories: [
        ...cur.categories,
        {
          id: id || `cat_${Date.now()}`,
          label: newCatLabel.trim(),
          enabled: true,
          sortOrder: cur.categories.length + 1,
        },
      ],
    }));
    setNewCatLabel('');
  };

  const addRoom = () => {
    if (!roomName.trim() || !roomLocation.trim()) return;
    const newRoom: SocietyRoomConfig = {
      id: `room_${Date.now()}`,
      name: roomName.trim(),
      location: roomLocation.trim(),
      capacity: Math.max(2, roomCapacity),
      available: true,
      operatingHours: roomHours.trim() || '09:00 AM – 06:00 PM',
      responsibleOfficers: ['Secretary', 'Assistant Secretary'],
      usageInstructions: roomInstructions.trim() || 'Complete the physical library register.',
      requireLibraryIntimation: true,
      requireExecutivePresence: false,
    };
    updateMtg((cur) => ({
      ...cur,
      rooms: [...cur.rooms, newRoom],
    }));
    setRoomName('');
    setRoomLocation('');
    setRoomInstructions('');
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="portal-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-navy-800" />
          <div>
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Meeting Governance, Minutes Workflows &amp; Attendance Credits
            </h2>
            <p className="text-slate-600">
              Configure proposals, minutes approval workflows, QR window, reference formatting, and official document headers live.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="font-semibold uppercase text-navy-800">Default Minutes Approval Workflow</label>
            <select
              value={mtgCfg.defaultMinutesApprovalMode}
              onChange={(e) =>
                updateMtg((cur) => ({
                  ...cur,
                  defaultMinutesApprovalMode: e.target.value as MinutesApprovalWorkflowMode,
                }))
              }
              className="input-field mt-1"
            >
              <option value="joint_secretary_super_admin">Joint (Secretary + Super Admin)</option>
              <option value="sequential">Sequential (Secretary then Super Admin)</option>
              <option value="single_approver">Single Authorized Approver</option>
              <option value="secretary_only">Secretary Only</option>
              <option value="super_admin_only">Super Admin Only</option>
              <option value="committee">Selected Committee (2–3 authorized reviewers, unanimous)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold uppercase text-navy-800">QR Check-In Window (Minutes)</label>
            <input
              type="number"
              min={5}
              max={120}
              value={mtgCfg.qrWindowMinutes}
              onChange={(e) =>
                updateMtg((cur) => ({
                  ...cur,
                  qrWindowMinutes: Math.min(120, Math.max(5, Number(e.target.value) || 20)),
                }))
              }
              className="input-field mt-1"
            />
          </div>

          <div>
            <label className="font-semibold uppercase text-navy-800">Reference Format</label>
            <input
              value={mtgCfg.referenceFormat}
              onChange={(e) =>
                updateMtg((cur) => ({ ...cur, referenceFormat: e.target.value }))
              }
              className="input-field mt-1"
              placeholder="SMP/{cycle}/MTG/{seq}"
            />
          </div>

          <div>
            <label className="font-semibold uppercase text-navy-800">Document Institution Header</label>
            <input
              value={mtgCfg.documentInstitutionHeader}
              onChange={(e) =>
                updateMtg((cur) => ({ ...cur, documentInstitutionHeader: e.target.value }))
              }
              className="input-field mt-1"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="font-semibold uppercase text-navy-800">Document Institution Subheader</label>
            <input
              value={mtgCfg.documentInstitutionSubheader}
              onChange={(e) =>
                updateMtg((cur) => ({ ...cur, documentInstitutionSubheader: e.target.value }))
              }
              className="input-field mt-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-beige-200">
          <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
            <input
              type="checkbox"
              checked={mtgCfg.allowMemberProposals}
              onChange={(e) =>
                updateMtg((cur) => ({ ...cur, allowMemberProposals: e.target.checked }))
              }
            />
            Allow active members to propose meetings (requires authorized approval)
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
            <input
              type="checkbox"
              checked={mtgCfg.allowProposalSelfApproval}
              onChange={(e) =>
                updateMtg((cur) => ({ ...cur, allowProposalSelfApproval: e.target.checked }))
              }
            />
            Allow only the active Super Admin to approve their own proposal (exception; off by default)
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
            <input
              type="checkbox"
              checked={mtgCfg.defaultAttendanceCreditsEnabled}
              onChange={(e) =>
                updateMtg((cur) => ({
                  ...cur,
                  defaultAttendanceCreditsEnabled: e.target.checked,
                }))
              }
            />
            Enable Attendance Credits by Default (Disabled by default; per-meeting override always available)
          </label>
        </div>

        <div className="space-y-2 pt-2 border-t border-beige-200">
          <p className="font-semibold uppercase text-navy-800">Default Allowed Attendance Methods</p>
          <div className="flex flex-wrap gap-2">
            {(['manual', 'qr_checkin', 'organizer_verified'] as MeetingAttendanceMethod[]).map((m) => (
              <label
                key={m}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 cursor-pointer ${
                  mtgCfg.defaultAllowedAttendanceMethods.includes(m)
                    ? 'border-navy-700 bg-navy-50 text-navy-900 font-semibold'
                    : 'border-beige-200 bg-white text-slate-600'
                }`}
              >
                <input
                  type="checkbox"
                  checked={mtgCfg.defaultAllowedAttendanceMethods.includes(m)}
                  onChange={() => toggleMethod(m)}
                />
                {m.replace(/_/g, ' ')}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Meeting Categories */}
      <div className="portal-card p-6 space-y-4">
        <h3 className="font-serif text-lg font-bold text-navy-900">Meeting Categories</h3>
        <div className="flex flex-wrap gap-2">
          {mtgCfg.categories.map((cat) => (
            <div
              key={cat.id}
              className="inline-flex items-center gap-2 rounded-xl border border-beige-200 bg-beige-50/70 px-3 py-1.5"
            >
              <input
                type="checkbox"
                checked={cat.enabled}
                onChange={(e) =>
                  updateMtg((cur) => ({
                    ...cur,
                    categories: cur.categories.map((c) =>
                      c.id === cat.id ? { ...c, enabled: e.target.checked } : c,
                    ),
                  }))
                }
              />
              <span className="font-semibold text-navy-900">{cat.label}</span>
            </div>
          ))}
        </div>
        <div className="flex gap-2 max-w-md">
          <input
            value={newCatLabel}
            onChange={(e) => setNewCatLabel(e.target.value)}
            placeholder="Add custom meeting category..."
            className="input-field flex-1"
          />
          <button type="button" onClick={addCategory} className="btn-secondary">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
      </div>

      {/* Room Registry & Institutional Policy */}
      <div className="portal-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-navy-800" />
          <h3 className="font-serif text-lg font-bold text-navy-900">
            Society Room Registry &amp; Library Usage Policy
          </h3>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-950 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <textarea
            rows={2}
            value={mtgCfg.roomPolicyNotes}
            onChange={(e) => updateMtg((cur) => ({ ...cur, roomPolicyNotes: e.target.value }))}
            className="w-full bg-transparent text-xs focus:outline-none"
          />
        </div>
        <div className="space-y-2">
          {mtgCfg.rooms.map((rm) => (
            <div
              key={rm.id}
              className="rounded-xl border border-beige-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div>
                <p className="font-bold text-navy-900">
                  {rm.name} <span className="font-normal text-slate-500">({rm.capacity} seats • {rm.operatingHours})</span>
                </p>
                <p className="text-slate-600">{rm.location}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{rm.usageInstructions}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input
                    type="checkbox"
                    checked={rm.available}
                    onChange={(e) =>
                      updateMtg((cur) => ({
                        ...cur,
                        rooms: cur.rooms.map((r) =>
                          r.id === rm.id ? { ...r, available: e.target.checked } : r,
                        ),
                      }))
                    }
                  />
                  Available
                </label>
                {rm.id !== 'journal_society_room' && (
                  <button
                    type="button"
                    onClick={() =>
                      updateMtg((cur) => ({
                        ...cur,
                        rooms: cur.rooms.filter((r) => r.id !== rm.id),
                      }))
                    }
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-2 border-t border-beige-200">
          <input
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Room name"
            className="input-field"
          />
          <input
            value={roomLocation}
            onChange={(e) => setRoomLocation(e.target.value)}
            placeholder="Location / Block"
            className="input-field"
          />
          <input
            type="number"
            min={2}
            value={roomCapacity}
            onChange={(e) => setRoomCapacity(Number(e.target.value) || 20)}
            placeholder="Capacity"
            className="input-field"
          />
          <input
            value={roomHours}
            onChange={(e) => setRoomHours(e.target.value)}
            placeholder="Operating hours"
            className="input-field"
          />
          <button type="button" onClick={addRoom} className="btn-secondary">
            <Plus className="h-3.5 w-3.5" /> Add Room
          </button>
        </div>
      </div>
    </div>
  );
};

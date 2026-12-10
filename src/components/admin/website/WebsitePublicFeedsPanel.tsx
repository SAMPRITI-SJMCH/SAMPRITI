import React, { useState } from 'react';
import { Award, Calendar, Megaphone, Plus, ShieldCheck, Trash2, Trophy } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import type {
  CompetitionResult,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  SocietyAnnouncement,
} from '@/types/domain';

interface WebsitePublicFeedsPanelProps {
  announcements: SocietyAnnouncement[];
  competitionResults: CompetitionResult[];
  publicEvents: PublicEventProjection[];
  publicAnnouncements: PublicAnnouncementProjection[];
  publicAchievements: PublicAchievementProjection[];
  publicResults: PublicCompetitionResultProjection[];
  canEditContent: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

export const WebsitePublicFeedsPanel: React.FC<WebsitePublicFeedsPanelProps> = ({
  announcements,
  competitionResults,
  publicEvents,
  publicAnnouncements,
  publicAchievements,
  publicResults,
  canEditContent,
  busy,
  runAction,
}) => {
  const [achTitle, setAchTitle] = useState('');
  const [achRecipient, setAchRecipient] = useState('');
  const [achCategory, setAchCategory] = useState('Literary Excellence');
  const [achDesc, setAchDesc] = useState('');
  const [achDate, setAchDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [achFeatured, setAchFeatured] = useState(true);

  const publishedOfficialResults = competitionResults.filter(
    (r) =>
      r.status === 'published' &&
      r.verificationMode === 'server_verified' &&
      r.authorityVerified === true,
  );

  return (
    <div className="space-y-6 text-xs">
      <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3.5 text-navy-900 flex items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold">Strict Public Boundary &amp; Official Results Separation</p>
          <p className="text-[11px]">
            Website blocks never read raw member rosters, internal registrations, judge scores, or draft rankings. Only sanitized <code>public_events</code>, explicitly promoted notices/achievements, and officially <strong>Published</strong> <code>competition_results</code> are projected here. Unauthenticated public registration remains <strong>Disabled (Stage 2.5 Boundary)</strong>.
          </p>
        </div>
      </div>

      {/* Public Events Projection Status */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-3">
        <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
          <Calendar className="h-4 w-4" /> Public Events Feed ({publicEvents.length})
        </h3>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {publicEvents.map((ev) => (
            <div key={ev.id} className="rounded-xl border border-beige-200 bg-beige-50/60 p-3 space-y-1">
              <p className="font-bold text-navy-900">{ev.title}</p>
              <p className="text-[11px] text-slate-600">{ev.venue} • {new Date(ev.startAt).toLocaleDateString('en-IN')}</p>
              <p className="text-[10px] font-semibold text-amber-800">
                Public Registration Enabled: {String(ev.publicRegistrationEnabled)} (Portal Sign-In Only)
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Curate Announcements for Website */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-3">
        <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
          <Megaphone className="h-4 w-4" /> Public Society Notices ({publicAnnouncements.length} published to website)
        </h3>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {announcements.map((a) => {
            const isProjected = publicAnnouncements.some((p) => p.id === a.id || p.sourceAnnouncementId === a.id);
            return (
              <div key={a.id} className="rounded-xl border border-beige-200 bg-beige-50/50 p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-navy-900">{a.title}</p>
                  <p className="text-[11px] text-slate-600 line-clamp-1">{a.body}</p>
                </div>
                {canEditContent && (
                  isProjected ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await backendApi.removePublicAnnouncement({ announcementId: a.id });
                          return `Removed "${a.title}" from public notice banner.`;
                        })
                      }
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800"
                    >
                      Remove Public
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await backendApi.publishAnnouncementToWebsite({
                            announcementId: a.id,
                            title: a.title,
                            summary: a.body,
                            category: a.category,
                            pinned: a.pinned,
                            sessionId: a.sessionId,
                            sessionLabel: a.sessionLabel,
                          });
                          return `Approved "${a.title}" for public website notices.`;
                        })
                      }
                      className="btn-secondary py-1 px-2.5 text-[11px]"
                    >
                      Approve for Website
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Approved Official Competition Results */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-3">
        <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
          <Trophy className="h-4 w-4" /> Official Competition Results Exposure ({publicResults.length})
        </h3>
        <p className="text-[11px] text-slate-600">
          Only competitions whose official standing sheet has status <strong>Published</strong> may appear here. Client previews and drafts are enforced blocked by Firestore Rules.
        </p>
        <div className="space-y-2">
          {publishedOfficialResults.map((res) => {
            const isExposed = publicResults.some((pr) => pr.id === res.id);
            return (
              <div key={res.id} className="rounded-xl border border-beige-200 bg-beige-50/50 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-navy-900">{res.eventTitle} ({res.scope})</p>
                  <p className="text-[11px] text-slate-600">{res.rows.length} ranked entries • Verified Official</p>
                </div>
                {canEditContent && (
                  isExposed ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await backendApi.unpublishResultFromWebsite({ resultId: res.id });
                          return `Unpublished "${res.eventTitle}" from website results feed.`;
                        })
                      }
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800"
                    >
                      Hide from Website
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await backendApi.publishResultToWebsite({ resultId: res.id });
                          return `Exposed verified results for "${res.eventTitle}" to public website feed.`;
                        })
                      }
                      className="btn-primary py-1 px-3 text-[11px]"
                    >
                      Showcase Official Result
                    </button>
                  )
                )}
              </div>
            );
          })}
          {publishedOfficialResults.length === 0 && (
            <p className="text-slate-500">No officially published competition results available yet.</p>
          )}
        </div>
      </div>

      {/* Curated Public Achievements */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
          <Award className="h-4 w-4" /> Public Achievements Showcase ({publicAchievements.length})
        </h3>

        {canEditContent && (
          <div className="grid gap-2.5 sm:grid-cols-3 rounded-xl border border-beige-200 bg-beige-50/70 p-3.5">
            <input placeholder="Award / Achievement Title" value={achTitle} onChange={(e) => setAchTitle(e.target.value)} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
            <input placeholder="Recipient / Batch Display Name" value={achRecipient} onChange={(e) => setAchRecipient(e.target.value)} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
            <input placeholder="Category" value={achCategory} onChange={(e) => setAchCategory(e.target.value)} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
            <input placeholder="Short public description" value={achDesc} onChange={(e) => setAchDesc(e.target.value)} className="sm:col-span-2 rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
            <input type="date" value={achDate} onChange={(e) => setAchDate(e.target.value)} className="rounded-lg border border-beige-300 bg-white px-2.5 py-1.5" />
            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                <input type="checkbox" checked={achFeatured} onChange={(e) => setAchFeatured(e.target.checked)} />
                Feature on Homepage Showcase
              </label>
              <button
                type="button"
                disabled={busy || !achTitle.trim() || !achRecipient.trim()}
                onClick={() =>
                  void runAction(async () => {
                    await backendApi.savePublicAchievement({
                      title: achTitle,
                      recipientLabel: achRecipient,
                      category: achCategory,
                      description: achDesc,
                      awardedDate: achDate,
                      featured: achFeatured,
                    });
                    setAchTitle('');
                    setAchRecipient('');
                    setAchDesc('');
                    return 'Added public achievement showcase item.';
                  })
                }
                className="btn-primary py-1.5 px-3 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Add Public Achievement
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-2.5 sm:grid-cols-2">
          {publicAchievements.map((ach) => (
            <div key={ach.id} className="rounded-xl border border-beige-200 p-3 flex items-start justify-between gap-2">
              <div>
                <p className="font-bold text-navy-900">{ach.title}</p>
                <p className="text-[11px] font-semibold text-amber-800">{ach.recipientLabel}</p>
                <p className="text-[11px] text-slate-600">{ach.description}</p>
              </div>
              {canEditContent && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      await backendApi.deletePublicAchievement({ achievementId: ach.id });
                      return `Removed achievement "${ach.title}".`;
                    })
                  }
                  className="text-rose-700 p-1 hover:bg-rose-50 rounded"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

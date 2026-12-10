import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  Globe,
  History,
  Image as ImageIcon,
  Layout,
  LayoutDashboard,
  Palette,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import { validateWebsiteForPublish } from '@/config/websiteEngine';
import { WebsitePagesBuilderPanel } from '@/components/admin/website/WebsitePagesBuilderPanel';
import { WebsitePublicationsPanel } from '@/components/admin/website/WebsitePublicationsPanel';
import { WebsiteBoardPanel } from '@/components/admin/website/WebsiteBoardPanel';
import { WebsiteMediaLibraryPanel } from '@/components/admin/website/WebsiteMediaLibraryPanel';
import { WebsitePublicFeedsPanel } from '@/components/admin/website/WebsitePublicFeedsPanel';
import { WebsiteAppearanceNavPanel } from '@/components/admin/website/WebsiteAppearanceNavPanel';
import { WebsiteSeoSettingsPanel } from '@/components/admin/website/WebsiteSeoSettingsPanel';
import { WebsitePublishingHistoryPanel } from '@/components/admin/website/WebsitePublishingHistoryPanel';

type WebsiteSectionId =
  | 'overview'
  | 'pages'
  | 'publications'
  | 'board'
  | 'media'
  | 'feeds'
  | 'appearance'
  | 'seo'
  | 'publishing';

interface WebsiteStudioWorkspaceProps {
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

const SUB_SECTIONS: Array<{ id: WebsiteSectionId; label: string; icon: React.ReactNode }> = [
  { id: 'overview', label: '1. Website Overview', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
  { id: 'pages', label: '2. Pages & Layouts', icon: <Layout className="h-3.5 w-3.5" /> },
  { id: 'publications', label: '3. Publications', icon: <BookOpen className="h-3.5 w-3.5" /> },
  { id: 'board', label: '4. Editorial Board', icon: <Users className="h-3.5 w-3.5" /> },
  { id: 'media', label: '5. Media Library', icon: <ImageIcon className="h-3.5 w-3.5" /> },
  { id: 'feeds', label: '6. Events & Public Content', icon: <Calendar className="h-3.5 w-3.5" /> },
  { id: 'appearance', label: '7. Appearance & Navigation', icon: <Palette className="h-3.5 w-3.5" /> },
  { id: 'seo', label: '8. SEO & Website Settings', icon: <Search className="h-3.5 w-3.5" /> },
  { id: 'publishing', label: '9. Preview & Publishing History', icon: <History className="h-3.5 w-3.5" /> },
];

export const WebsiteStudioWorkspace: React.FC<WebsiteStudioWorkspaceProps> = ({
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const {
    hasPermission,
    members,
    sessions,
    activeSession,
    announcements,
    competitionResults,
    websiteDraft,
    websitePublished,
    websiteReleases,
    websitePages,
    websitePageVersions,
    publications,
    editorialBoards,
    mediaAssets,
    publicEvents,
    publicAnnouncements,
    publicAchievements,
    publicResults,
  } = usePortalData();

  const [section, setSection] = useState<WebsiteSectionId>('overview');

  const canEditContent = hasPermission('cms.content.edit') || hasPermission('cms.publish');
  const canManagePages = hasPermission('cms.pages.manage') || hasPermission('cms.publish');
  const canManagePublications = hasPermission('cms.publications.manage') || hasPermission('cms.publish');
  const canManageBoard = hasPermission('cms.board.manage') || hasPermission('cms.publish');
  const canManageMedia = hasPermission('cms.media.manage') || hasPermission('cms.publish');
  const canPublishWebsite = hasPermission('cms.publish');

  const runAction = async (fn: () => Promise<string>) => {
    onActionStart();
    try {
      const m = await fn();
      onSuccess(m);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Website CMS operation failed.');
    } finally {
      onActionEnd();
    }
  };

  const validation = websiteDraft
    ? validateWebsiteForPublish({ draft: websiteDraft, pages: websitePages, mediaAssets })
    : null;

  return (
    <div className="space-y-5">
      {/* Top Status & Isolated Preview Bar */}
      <div className="portal-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <Globe className="h-5 w-5 text-navy-800" />
              SAMPRITI Website Manager &amp; Visual Studio
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              No-code CMS for pages, journal publications, editorial boards, media assets, theme, and SEO. Public changes go live cleanly via atomic releases.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!websiteDraft && (canManagePages || canPublishWebsite) && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    const res = await backendApi.initializeWebsiteStarterWorkspace();
                    return res.initialized
                      ? 'Initialized Website Starter Workspace with default pages & settings.'
                      : 'Website Workspace is already initialized.';
                  })
                }
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" /> Initialize Starter Website
              </button>
            )}
            <Link
              to="/website-preview"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              Open Full Website Preview <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* 9 Numbered Subsections Navigation */}
        <div className="flex flex-wrap gap-1.5 border-t border-beige-200 pt-3">
          {SUB_SECTIONS.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSection(sub.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                section === sub.id
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'border border-beige-300 bg-beige-50 text-navy-900 hover:bg-beige-100'
              }`}
            >
              {sub.icon}
              <span>{sub.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 1. Website Overview */}
      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="portal-card p-4 space-y-1">
              <p className="text-[10px] font-bold uppercase text-slate-500">Published Release</p>
              <p className="font-serif text-lg font-bold text-navy-900">
                {websitePublished ? `Release v${websitePublished.currentReleaseNumber}` : 'Draft Only'}
              </p>
              <p className="text-[11px] text-slate-600">
                {websitePublished
                  ? `Published by ${websitePublished.publishedByName}`
                  : 'Review pages & publish Release v1'}
              </p>
            </div>
            <div className="portal-card p-4 space-y-1">
              <p className="text-[10px] font-bold uppercase text-slate-500">Website Pages</p>
              <p className="font-serif text-lg font-bold text-navy-900">
                {websitePages.filter((p) => p.status !== 'archived').length} Active
              </p>
              <p className="text-[11px] text-slate-600">
                {websitePages.filter((p) => p.status === 'published').length} synced in latest release
              </p>
            </div>
            <div className="portal-card p-4 space-y-1">
              <p className="text-[10px] font-bold uppercase text-slate-500">Publications &amp; Boards</p>
              <p className="font-serif text-lg font-bold text-navy-900">
                {publications.filter((p) => p.status === 'published').length} Issues • {editorialBoards.filter((b) => b.status === 'published').length} Boards
              </p>
              <p className="text-[11px] text-slate-600">Session-pinned archival protection</p>
            </div>
            <div className="portal-card p-4 space-y-1">
              <p className="text-[10px] font-bold uppercase text-slate-500">Central Media Library</p>
              <p className="font-serif text-lg font-bold text-navy-900">
                {mediaAssets.length} Assets
              </p>
              <p className="text-[11px] text-slate-600">
                {mediaAssets.filter((m) => m.status === 'published').length} approved public assets
              </p>
            </div>
          </div>

          <div className="portal-card p-5 space-y-3 text-xs border-l-4 border-l-navy-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
                <Globe className="h-4 w-4 text-navy-800" />
                Website Integration Status (<code>sampriti.live</code>)
              </h3>
              <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                Pending Stage 3 Integration
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-1">
                <p className="text-[10px] font-bold uppercase text-slate-500">Original Public Website</p>
                <p className="font-semibold text-navy-900"><code>sampriti.live</code> — Preserved</p>
                <p className="text-[11px] text-slate-600">
                  Existing website and DNS apex remain untouched until its repository source is inspected in Stage 3.
                </p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-1">
                <p className="text-[10px] font-bold uppercase text-slate-500">Standalone CMS Portal</p>
                <p className="font-semibold text-emerald-800"><code>portal.sampriti.live</code> — Independent</p>
                <p className="text-[11px] text-slate-600">
                  Authoring, pages, publications, editorial board, SEO &amp; isolated previews run independently on Spark.
                </p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-1">
                <p className="text-[10px] font-bold uppercase text-slate-500">Live Site Connector</p>
                <p className="font-semibold text-amber-900">CMS Sync Pending</p>
                <p className="text-[11px] text-slate-600">
                  Preview changes safely via <strong>Open Full Website Preview</strong> or export an offline snapshot via System &amp; Recovery.
                </p>
              </div>
            </div>
          </div>

          <div className="portal-card p-5 space-y-3 text-xs">
            <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Stage 2.5 Safety &amp; sampriti.live Integration Boundary
            </h3>
            <p className="text-slate-700 leading-relaxed">
              This studio manages declarative CMS documents and safe public projections independently of your production website deployment.
              Draft configurations, unpublished pages, and private operational records are strictly blocked from public access by Firestore &amp; Storage Rules.
              {validation && !validation.valid && (
                <span className="block mt-2 font-semibold text-amber-900">
                  Pre-publish notice: {validation.errors[0]}
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" onClick={() => setSection('pages')} className="btn-secondary py-1.5 px-3 text-xs">
                Open Visual Page Builder
              </button>
              <button type="button" onClick={() => setSection('media')} className="btn-secondary py-1.5 px-3 text-xs">
                Upload &amp; Curate Media
              </button>
              <button type="button" onClick={() => setSection('publishing')} className="btn-primary py-1.5 px-3 text-xs">
                Review Validation &amp; Publish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Pages & Layouts */}
      {section === 'pages' && (
        <WebsitePagesBuilderPanel
          pages={websitePages}
          pageVersions={websitePageVersions}
          draftConfig={websiteDraft}
          mediaAssets={mediaAssets}
          publications={publications}
          boards={editorialBoards}
          publicEvents={publicEvents}
          publicAnnouncements={publicAnnouncements}
          publicAchievements={publicAchievements}
          publicResults={publicResults}
          canManagePages={canManagePages}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 3. Publications */}
      {section === 'publications' && (
        <WebsitePublicationsPanel
          publications={publications}
          mediaAssets={mediaAssets}
          sessions={sessions}
          activeSessionId={activeSession?.id}
          canManagePublications={canManagePublications}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 4. Editorial Board */}
      {section === 'board' && (
        <WebsiteBoardPanel
          boards={editorialBoards}
          members={members}
          mediaAssets={mediaAssets}
          sessions={sessions}
          activeSessionId={activeSession?.id}
          canManageBoard={canManageBoard}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 5. Media Library */}
      {section === 'media' && (
        <WebsiteMediaLibraryPanel
          mediaAssets={mediaAssets}
          canManageMedia={canManageMedia}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 6. Events & Public Content */}
      {section === 'feeds' && (
        <WebsitePublicFeedsPanel
          announcements={announcements}
          competitionResults={competitionResults}
          publicEvents={publicEvents}
          publicAnnouncements={publicAnnouncements}
          publicAchievements={publicAchievements}
          publicResults={publicResults}
          canEditContent={canEditContent}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 7. Appearance & Navigation */}
      {section === 'appearance' && (
        <WebsiteAppearanceNavPanel
          draftConfig={websiteDraft}
          pages={websitePages}
          mediaAssets={mediaAssets}
          canEditContent={canEditContent}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 8. SEO & Website Settings */}
      {section === 'seo' && (
        <WebsiteSeoSettingsPanel
          draftConfig={websiteDraft}
          publishedManifest={websitePublished}
          pages={websitePages}
          mediaAssets={mediaAssets}
          canEditContent={canEditContent}
          busy={busy}
          runAction={runAction}
        />
      )}

      {/* 9. Preview & Publishing History */}
      {section === 'publishing' && (
        <WebsitePublishingHistoryPanel
          draftConfig={websiteDraft}
          publishedManifest={websitePublished}
          releases={websiteReleases}
          pages={websitePages}
          mediaAssets={mediaAssets}
          canPublishWebsite={canPublishWebsite}
          busy={busy}
          runAction={runAction}
        />
      )}
    </div>
  );
};

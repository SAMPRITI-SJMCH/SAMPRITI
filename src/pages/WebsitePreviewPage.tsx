import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { subscribeRoleDefinitions } from '@/services/db/roles.repo';
import { hasAnyCmsPermission, resolveEffectivePermissions } from '@/config/permissionCatalog';
import {
  subscribeEditorialBoards,
  subscribeMediaAssets,
  subscribePublicAchievements,
  subscribePublicAnnouncements,
  subscribePublicEventsProjection,
  subscribePublicResults,
  subscribePublications,
  subscribePublishedEditorialBoardsOnly,
  subscribePublishedMediaAssetsOnly,
  subscribePublishedPublicationsOnly,
  subscribeWebsiteDraft,
  subscribeWebsitePages,
  subscribeWebsitePublished,
  subscribeWebsiteReleases,
} from '@/services/db/website.repo';
import {
  WebsitePreviewRenderer,
  type PreviewMode,
  type ViewportSize,
} from '@/components/website/WebsitePreviewRenderer';
import type {
  CustomRoleDefinition,
  EditorialBoard,
  MediaAsset,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  SocietyPublication,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePublishedManifest,
  WebsiteRelease,
} from '@/types/domain';

export const WebsitePreviewPage: React.FC = () => {
  const { gateState, profile, effectiveRole } = useAuth();
  const navigate = useNavigate();
  const { slug } = useParams<{ slug?: string }>();

  const [roles, setRoles] = useState<CustomRoleDefinition[]>([]);
  const [draftConfig, setDraftConfig] = useState<WebsiteDraftConfig | null>(null);
  const [publishedManifest, setPublishedManifest] = useState<WebsitePublishedManifest | null>(null);
  const [releases, setReleases] = useState<WebsiteRelease[]>([]);
  const [pages, setPages] = useState<WebsitePage[]>([]);
  const [publications, setPublications] = useState<SocietyPublication[]>([]);
  const [boards, setBoards] = useState<EditorialBoard[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [publicEvents, setPublicEvents] = useState<PublicEventProjection[]>([]);
  const [publicAnnouncements, setPublicAnnouncements] = useState<PublicAnnouncementProjection[]>([]);
  const [publicAchievements, setPublicAchievements] = useState<PublicAchievementProjection[]>([]);
  const [publicResults, setPublicResults] = useState<PublicCompetitionResultProjection[]>([]);

  const isCmsEditor =
    gateState === 'authenticated' &&
    hasAnyCmsPermission(
      resolveEffectivePermissions(
        profile || (effectiveRole ? { role: effectiveRole, status: 'active', customRoleId: null } : null),
        roles,
      ),
    );

  const [mode, setMode] = useState<PreviewMode>('published');
  const [viewport, setViewport] = useState<ViewportSize>('desktop');

  useEffect(() => {
    if (gateState !== 'authenticated') {
      setRoles([]);
      return;
    }
    return subscribeRoleDefinitions(setRoles, () => setRoles([]));
  }, [gateState]);

  useEffect(() => {
    if (!isCmsEditor && mode === 'draft') {
      setMode('published');
    }
  }, [isCmsEditor, mode]);

  useEffect(() => {
    const unsubs = [
      subscribeWebsitePublished('sampriti', setPublishedManifest, () => setPublishedManifest(null)),
      subscribeWebsiteReleases('sampriti', setReleases, () => setReleases([])),
      subscribePublicEventsProjection(setPublicEvents, () => setPublicEvents([])),
      subscribePublicAnnouncements(setPublicAnnouncements, () => setPublicAnnouncements([])),
      subscribePublicAchievements(setPublicAchievements, () => setPublicAchievements([])),
      subscribePublicResults(setPublicResults, () => setPublicResults([])),
    ];

    if (isCmsEditor) {
      unsubs.push(subscribeWebsiteDraft('sampriti', setDraftConfig, () => setDraftConfig(null)));
      unsubs.push(subscribeWebsitePages(setPages, () => setPages([])));
      unsubs.push(subscribePublications(setPublications, () => setPublications([])));
      unsubs.push(subscribeEditorialBoards(setBoards, () => setBoards([])));
      unsubs.push(subscribeMediaAssets(setMediaAssets, () => setMediaAssets([])));
    } else {
      setDraftConfig(null);
      setPages([]);
      unsubs.push(subscribePublishedPublicationsOnly(setPublications, () => setPublications([])));
      unsubs.push(subscribePublishedEditorialBoardsOnly(setBoards, () => setBoards([])));
      unsubs.push(subscribePublishedMediaAssetsOnly(setMediaAssets, () => setMediaAssets([])));
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isCmsEditor]);

  const latestRelease =
    releases.find((r) => r.id === publishedManifest?.currentReleaseId) || releases[0] || null;

  return (
    <div className="min-h-screen bg-[#f4efe7] p-3 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-4">
        <WebsitePreviewRenderer
          mode={isCmsEditor ? mode : 'published'}
          onModeChange={isCmsEditor ? setMode : undefined}
          viewport={viewport}
          onViewportChange={setViewport}
          draftConfig={draftConfig}
          publishedManifest={publishedManifest}
          latestRelease={latestRelease}
          pages={pages}
          publications={publications}
          boards={boards}
          mediaAssets={mediaAssets}
          publicEvents={publicEvents}
          publicAnnouncements={publicAnnouncements}
          publicAchievements={publicAchievements}
          publicResults={publicResults}
          initialSlug={slug}
          onExitPreview={isCmsEditor ? () => navigate('/admin/website') : undefined}
        />
      </div>
    </div>
  );
};

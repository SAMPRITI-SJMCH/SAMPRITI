import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getBlob, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import {
  assertCallerPermissionSpark,
  getActiveSessionContextSpark,
  getCallerIdentity,
  writeAudit,
} from '@/services/functions/sparkFallback';
import {
  SUPPORTED_WEBSITE_SCHEMA_VERSION,
  buildPublicResultProjection,
  collectMediaAssetIdsFromSection,
  containsUnsafeMarkup,
  isSafeCmsUrl,
  isValidWebsiteSlug,
  sanitizeWebsiteSlug,
  validateCmsSectionBlock,
  validateWebsiteForPublish,
} from '@/config/websiteEngine';
import {
  WEBSITE_PAGE_TEMPLATES,
  createInitialWebsiteDraft,
  createStarterPageFromSpec,
} from '@/config/websiteTemplates';
import type {
  CmsPublishStatus,
  CmsSectionBlock,
  CompetitionResult,
  EditorialBoard,
  MediaAsset,
  MediaAssetType,
  PublicAchievementProjection,
  PublicBoardMemberEntry,
  SocietyPublication,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePageSeo,
  WebsitePageTemplateId,
  WebsitePublishedManifest,
  WebsiteRelease,
  WebsiteReleasePageSnapshot,
} from '@/types/domain';

const SITE_ID = 'sampriti';

function cleanId(raw: string, fallbackPrefix = 'item'): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return s.length >= 2 ? s : `${fallbackPrefix}_${Date.now()}`;
}

export const stage25Api = {
  async initializeWebsiteStarterWorkspace(): Promise<{ initialized: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'cms.pages.manage', 'CMS Page Management permission is required.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const actorName = memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Admin';

    const existingDraft = await getDoc(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID));
    const existingPages = await getDocs(collection(db, COLLECTIONS.WEBSITE_PAGES));

    const batch = writeBatch(db);
    let wrote = false;

    if (!existingDraft.exists()) {
      const initialDraft = createInitialWebsiteDraft(user.uid, actorName);
      batch.set(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID), initialDraft);
      wrote = true;
    }

    if (existingPages.empty) {
      const starterOrder: WebsitePageTemplateId[] = [
        'homepage',
        'about',
        'publications',
        'editorial_board',
        'events',
        'gallery',
        'contact',
      ];
      starterOrder.forEach((tplId, idx) => {
        const spec = WEBSITE_PAGE_TEMPLATES.find((t) => t.id === tplId)!;
        const pageId = `page_${tplId === 'homepage' ? 'home' : tplId}`;
        const page = createStarterPageFromSpec(
          spec,
          pageId,
          idx + 1,
          user.uid,
          activeContext.sessionId,
          activeContext.sessionLabel,
        );
        batch.set(doc(db, COLLECTIONS.WEBSITE_PAGES, pageId), page);
      });
      wrote = true;
    }

    if (wrote) {
      await batch.commit();
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'cms.draft_saved',
        targetType: 'website',
        targetId: SITE_ID,
        details: { initializedStarterWorkspace: true },
      });
    }
    return { initialized: wrote };
  },

  async saveWebsiteDraftConfig(payload: {
    draft: WebsiteDraftConfig;
    expectedDraftRevision?: number | null;
    dirtySection?: string;
  }): Promise<{ draftRevision: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'cms.content.edit', 'Website content editing permission is required.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const actorName = memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Admin';

    if (containsUnsafeMarkup(payload.draft.appearance) || containsUnsafeMarkup(payload.draft.seo)) {
      throw new Error('Prohibited HTML, script, iframe, or unsafe URL markup detected.');
    }

    const draftRef = doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID);
    const now = new Date().toISOString();

    const nextRevision = await runTransaction(db, async (tx) => {
      const snap = await tx.get(draftRef);
      const curRevision = snap.exists() ? Number(snap.data().draftRevision || 0) : 0;
      if (
        payload.expectedDraftRevision !== undefined &&
        payload.expectedDraftRevision !== null &&
        snap.exists() &&
        curRevision !== payload.expectedDraftRevision
      ) {
        throw new Error(
          `Concurrent edit detected (saved draft revision is v${curRevision}, your editor loaded v${payload.expectedDraftRevision}). Reload latest draft before saving.`,
        );
      }
      const nextRev = curRevision + 1;
      const dirtySections = Array.from(
        new Set([
          ...(payload.draft.dirtySections || []),
          ...(payload.dirtySection ? [payload.dirtySection] : []),
        ]),
      );

      tx.set(draftRef, {
        ...payload.draft,
        id: SITE_ID,
        schemaVersion: SUPPORTED_WEBSITE_SCHEMA_VERSION,
        publicFeeds: {
          ...payload.draft.publicFeeds,
          publicRegistrationEnabled: false,
        },
        dirtySections,
        draftRevision: nextRev,
        lastEditedByUid: user.uid,
        lastEditedByName: actorName,
        lastEditedAt: now,
      });
      return nextRev;
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.draft_saved',
      targetType: 'website',
      targetId: SITE_ID,
      details: { draftRevision: nextRevision, dirtySection: payload.dirtySection || 'general' },
    });

    return { draftRevision: nextRevision };
  },

  async saveWebsitePageDraft(payload: {
    pageId?: string;
    title: string;
    slug: string;
    templateId: WebsitePageTemplateId;
    isHomepage: boolean;
    showInNav: boolean;
    navOrder: number;
    seo: WebsitePageSeo;
    draftSections: CmsSectionBlock[];
  }): Promise<{ pageId: string; slug: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'cms.pages.manage', 'Page management permission is required.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const actorName = memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Admin';

    const title = payload.title.trim();
    const slug = sanitizeWebsiteSlug(payload.slug || payload.title);
    if (!title || containsUnsafeMarkup(title)) throw new Error('Valid safe page title is required.');
    if (!isValidWebsiteSlug(slug)) throw new Error('Page URL slug must use lowercase letters, numbers, and hyphens.');
    if (containsUnsafeMarkup(payload.seo)) throw new Error('SEO metadata contains unsafe markup.');
    for (const sec of payload.draftSections) {
      const errs = validateCmsSectionBlock(sec);
      if (errs.length > 0) throw new Error(errs[0]);
    }

    const pageId = payload.pageId ? cleanId(payload.pageId, 'page') : cleanId(`page_${slug}`, 'page');
    const pageRef = doc(db, COLLECTIONS.WEBSITE_PAGES, pageId);
    const existing = await getDoc(pageRef);
    const allPages = await getDocs(collection(db, COLLECTIONS.WEBSITE_PAGES));
    const dupSlug = allPages.docs.find((d) => d.id !== pageId && d.data().status !== 'archived' && d.data().slug === slug);
    if (dupSlug) {
      throw new Error(`Slug "/${slug}" is already used by page "${dupSlug.data().title}".`);
    }

    const now = new Date().toISOString();
    const orderedSections = payload.draftSections.map((s, idx) => ({ ...s, sortOrder: idx + 1 }));

    await setDoc(pageRef, {
      id: pageId,
      title,
      slug,
      templateId: payload.templateId,
      isHomepage: Boolean(payload.isHomepage),
      status: existing.exists() ? existing.data().status : 'draft',
      showInNav: Boolean(payload.showInNav),
      navOrder: Number(payload.navOrder || 1),
      seo: payload.seo,
      draftSections: orderedSections,
      ...(existing.exists() && existing.data().latestPublishedVersionId
        ? {
          latestPublishedVersionId: existing.data().latestPublishedVersionId,
          latestPublishedSections: existing.data().latestPublishedSections,
          latestPublishedSeo: existing.data().latestPublishedSeo,
          publishedAt: existing.data().publishedAt,
          publishedByUid: existing.data().publishedByUid,
        }
        : {}),
      latestPublishedVersionNumber: existing.exists() ? Number(existing.data().latestPublishedVersionNumber || 0) : 0,
      draftRevision: (existing.exists() ? Number(existing.data().draftRevision || 0) : 0) + 1,
      lastEditedByUid: user.uid,
      lastEditedByName: actorName,
      lastEditedAt: now,
      ...(existing.exists() && existing.data().sessionId
        ? { sessionId: existing.data().sessionId, sessionLabel: existing.data().sessionLabel }
        : activeContext.sessionId
          ? { sessionId: activeContext.sessionId, sessionLabel: activeContext.sessionLabel }
          : {}),
      createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
      createdAt: existing.exists() ? existing.data().createdAt : now,
      updatedAt: now,
    });

    if (payload.isHomepage) {
      await updateDoc(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID), {
        homepagePageId: pageId,
        lastEditedByUid: user.uid,
        lastEditedAt: now,
      }).catch(() => {});
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.page_saved',
      targetType: 'page',
      targetId: pageId,
      details: { title, slug, sectionCount: orderedSections.length },
    });
    return { pageId, slug };
  },

  async archiveWebsitePage(payload: { pageId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.pages.manage');
    const draftSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID));
    if (draftSnap.exists() && draftSnap.data().homepagePageId === payload.pageId) {
      throw new Error('Cannot archive the active Homepage. Select a different homepage first.');
    }
    const now = new Date().toISOString();
    await updateDoc(doc(db, COLLECTIONS.WEBSITE_PAGES, payload.pageId), {
      status: 'archived',
      showInNav: false,
      archivedAt: now,
      archivedByUid: user.uid,
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.page_archived',
      targetType: 'page',
      targetId: payload.pageId,
      details: {},
    });
    return { success: true };
  },

  async restorePageVersionToDraft(payload: { versionId: string }): Promise<{ pageId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.pages.manage');
    const verSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_PAGE_VERSIONS, payload.versionId));
    if (!verSnap.exists()) throw new Error('Historical page version not found.');
    const ver = verSnap.data();
    const pageRef = doc(db, COLLECTIONS.WEBSITE_PAGES, ver.pageId);
    const pageSnap = await getDoc(pageRef);
    const now = new Date().toISOString();
    await updateDoc(pageRef, {
      title: ver.pageTitle,
      draftSections: ver.sections,
      seo: ver.seo,
      draftRevision: (pageSnap.exists() ? Number(pageSnap.data().draftRevision || 0) : 0) + 1,
      lastEditedByUid: user.uid,
      lastEditedAt: now,
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.page_saved',
      targetType: 'page',
      targetId: ver.pageId,
      details: { restoredFromVersionId: payload.versionId, versionNumber: ver.versionNumber },
    });
    return { pageId: ver.pageId };
  },

  async publishWebsiteRelease(payload: {
    changeSummary: string;
    expectedReleaseNumber?: number;
  }): Promise<{ releaseId: string; releaseNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap] = await Promise.all([
      assertCallerPermissionSpark(
        user.uid,
        'cms.publish',
        'Website Publishing permission (cms.publish) is required. Editing rights do not grant publishing.',
      ),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const publisherName = memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Admin';
    const summary = payload.changeSummary.trim();
    if (summary.length < 3 || containsUnsafeMarkup(summary)) {
      throw new Error('Provide a concise release change summary (minimum 3 characters).');
    }

    const [draftSnap, pagesSnap, mediaSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID)),
      getDocs(collection(db, COLLECTIONS.WEBSITE_PAGES)),
      getDocs(collection(db, COLLECTIONS.MEDIA_ASSETS)),
    ]);
    if (!draftSnap.exists()) throw new Error('Website draft configuration not initialized yet.');
    const draft = draftSnap.data() as WebsiteDraftConfig;
    const allPages = pagesSnap.docs.map((d) => ({ ...(d.data() as WebsitePage), id: d.id }));
    const mediaAssets = mediaSnap.docs.map((d) => ({ ...(d.data() as MediaAsset), id: d.id }));

    const report = validateWebsiteForPublish({ draft, pages: allPages, mediaAssets });
    if (!report.valid) {
      throw new Error(report.errors[0]);
    }

    // Auto-promote referenced draft media assets safely to published before sealing release
    for (const assetId of report.referencedMediaAssetIds) {
      const asset = mediaAssets.find((a) => a.id === assetId);
      if (asset && asset.status === 'draft') {
        await stage25Api.publishMediaAsset({ assetId: asset.id });
      }
    }

    const now = new Date().toISOString();
    const activePages = allPages.filter((p) => p.status !== 'archived');
    const pageSnapshots: WebsiteReleasePageSnapshot[] = [];

    // 1. Write immutable page_versions for active pages
    const pageBatch = writeBatch(db);
    for (const p of activePages) {
      const nextVerNum = Number(p.latestPublishedVersionNumber || 0) + 1;
      const pageVerId = `${p.id}_v${String(nextVerNum).padStart(4, '0')}`;
      pageBatch.set(doc(db, COLLECTIONS.WEBSITE_PAGE_VERSIONS, pageVerId), {
        id: pageVerId,
        pageId: p.id,
        pageTitle: p.title,
        slug: p.slug,
        templateId: p.templateId,
        isHomepage: p.id === draft.homepagePageId || p.isHomepage,
        versionNumber: nextVerNum,
        schemaVersion: SUPPORTED_WEBSITE_SCHEMA_VERSION,
        sections: p.draftSections,
        seo: p.seo,
        changeSummary: summary,
        publishedAt: now,
        publishedByUid: user.uid,
        publishedByName: publisherName,
      });
      pageBatch.update(doc(db, COLLECTIONS.WEBSITE_PAGES, p.id), {
        status: 'published',
        latestPublishedVersionId: pageVerId,
        latestPublishedVersionNumber: nextVerNum,
        latestPublishedSections: p.draftSections,
        latestPublishedSeo: p.seo,
        publishedAt: now,
        publishedByUid: user.uid,
        updatedAt: now,
      });
      pageSnapshots.push({
        pageId: p.id,
        title: p.title,
        slug: p.slug,
        templateId: p.templateId,
        isHomepage: p.id === draft.homepagePageId || p.isHomepage,
        pageVersionId: pageVerId,
        pageVersionNumber: nextVerNum,
        seo: p.seo,
        sections: p.draftSections,
      });
    }
    await pageBatch.commit();

    const homepage = pageSnapshots.find((p) => p.pageId === draft.homepagePageId) || pageSnapshots[0];
    const publishedRef = doc(db, COLLECTIONS.WEBSITE_PUBLISHED, SITE_ID);

    // 2. Transactional atomic release + published manifest swap with conflict detection
    const { releaseId, releaseNumber } = await runTransaction(db, async (tx) => {
      const curPub = await tx.get(publishedRef);
      const currentNum = curPub.exists() ? Number(curPub.data().currentReleaseNumber || 0) : 0;
      if (
        payload.expectedReleaseNumber !== undefined &&
        currentNum !== payload.expectedReleaseNumber
      ) {
        throw new Error(
          `Publishing conflict: another publisher already released v${currentNum}. Reload before publishing.`,
        );
      }
      const nextNum = currentNum + 1;
      const relId = `${SITE_ID}_r${String(nextNum).padStart(4, '0')}`;
      const sitemapEntries = pageSnapshots.map((ps) => ({
        pageId: ps.pageId,
        slug: ps.slug,
        title: ps.title,
        isHomepage: ps.isHomepage,
        noIndex: Boolean(ps.seo.noIndex),
        updatedAt: now,
      }));

      const releaseDoc: WebsiteRelease = {
        id: relId,
        siteId: SITE_ID,
        schemaVersion: SUPPORTED_WEBSITE_SCHEMA_VERSION,
        releaseNumber: nextNum,
        homepagePageId: homepage.pageId,
        homepageSlug: homepage.slug,
        appearance: draft.appearance,
        navigation: draft.navigation,
        seo: draft.seo,
        publicFeeds: { ...draft.publicFeeds, publicRegistrationEnabled: false },
        pages: pageSnapshots,
        sitemapEntries,
        referencedMediaAssetIds: report.referencedMediaAssetIds,
        changeSummary: summary,
        publishedByUid: user.uid,
        publishedByName: publisherName,
        publishedAt: now,
      };

      const manifestDoc: WebsitePublishedManifest = {
        id: SITE_ID,
        schemaVersion: SUPPORTED_WEBSITE_SCHEMA_VERSION,
        currentReleaseId: relId,
        currentReleaseNumber: nextNum,
        homepagePageId: homepage.pageId,
        homepageSlug: homepage.slug,
        appearance: draft.appearance,
        navigation: draft.navigation,
        seo: draft.seo,
        publicFeeds: { ...draft.publicFeeds, publicRegistrationEnabled: false },
        publishedPageSlugs: pageSnapshots.map((ps) => ps.slug),
        sitemapEntries,
        referencedMediaAssetIds: report.referencedMediaAssetIds,
        publishedByUid: user.uid,
        publishedByName: publisherName,
        publishedAt: now,
      };

      tx.set(doc(db, COLLECTIONS.WEBSITE_RELEASES, relId), releaseDoc);
      tx.set(publishedRef, manifestDoc);
      tx.update(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID), {
        baseReleaseNumber: nextNum,
        dirtySections: [],
        lastEditedAt: now,
      });

      return { releaseId: relId, releaseNumber: nextNum };
    });

    // 3. Refresh media usage reference counts cleanly
    await stage25Api.syncMediaUsageReferences().catch(() => {});

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.release_published',
      targetType: 'website',
      targetId: releaseId,
      details: { releaseNumber, pageCount: pageSnapshots.length, changeSummary: summary },
    });

    return { releaseId, releaseNumber };
  },

  async rollbackWebsiteRelease(payload: {
    targetReleaseId: string;
    reason?: string;
  }): Promise<{ releaseId: string; releaseNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'cms.publish', 'Website rollback requires cms.publish permission.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const publisherName = memberSnap.exists() ? String(memberSnap.data().name || '') : user.email || 'Admin';

    const targetSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_RELEASES, payload.targetReleaseId));
    if (!targetSnap.exists()) throw new Error('Target historical website release not found.');
    const target = targetSnap.data() as WebsiteRelease;
    const now = new Date().toISOString();
    const summary = payload.reason?.trim() || `Rollback to Release #${target.releaseNumber}`;

    const publishedRef = doc(db, COLLECTIONS.WEBSITE_PUBLISHED, SITE_ID);
    const { releaseId, releaseNumber } = await runTransaction(db, async (tx) => {
      const curPub = await tx.get(publishedRef);
      const currentNum = curPub.exists() ? Number(curPub.data().currentReleaseNumber || 0) : 0;
      const nextNum = currentNum + 1;
      const relId = `${SITE_ID}_r${String(nextNum).padStart(4, '0')}`;

      const newRelease: WebsiteRelease = {
        ...target,
        id: relId,
        releaseNumber: nextNum,
        changeSummary: summary,
        rolledBackFromReleaseId: payload.targetReleaseId,
        publishedByUid: user.uid,
        publishedByName: publisherName,
        publishedAt: now,
      };
      const manifestDoc: WebsitePublishedManifest = {
        id: SITE_ID,
        schemaVersion: target.schemaVersion,
        currentReleaseId: relId,
        currentReleaseNumber: nextNum,
        homepagePageId: target.homepagePageId,
        homepageSlug: target.homepageSlug,
        appearance: target.appearance,
        navigation: target.navigation,
        seo: target.seo,
        publicFeeds: { ...target.publicFeeds, publicRegistrationEnabled: false },
        publishedPageSlugs: target.pages.map((p) => p.slug),
        sitemapEntries: target.sitemapEntries,
        referencedMediaAssetIds: target.referencedMediaAssetIds || [],
        publishedByUid: user.uid,
        publishedByName: publisherName,
        publishedAt: now,
      };

      tx.set(doc(db, COLLECTIONS.WEBSITE_RELEASES, relId), newRelease);
      tx.set(publishedRef, manifestDoc);
      tx.update(doc(db, COLLECTIONS.WEBSITE_DRAFTS, SITE_ID), {
        appearance: target.appearance,
        navigation: target.navigation,
        seo: target.seo,
        homepagePageId: target.homepagePageId,
        publicFeeds: { ...target.publicFeeds, publicRegistrationEnabled: false },
        baseReleaseNumber: nextNum,
        dirtySections: [],
        lastEditedByUid: user.uid,
        lastEditedAt: now,
      });

      return { releaseId: relId, releaseNumber: nextNum };
    });

    await stage25Api.syncMediaUsageReferences().catch(() => {});

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.release_rolled_back',
      targetType: 'website',
      targetId: releaseId,
      details: { releaseNumber, rolledBackFromReleaseId: payload.targetReleaseId, reason: summary },
    });

    return { releaseId, releaseNumber };
  },

  // ---------------- Stage 2.5C: Publications & Editorial Board ----------------
  async savePublication(payload: {
    publicationId?: string;
    title: string;
    category: string;
    categoryLabel: string;
    volume?: string;
    issueNumber?: string;
    publicationDate: string;
    description: string;
    coverImageAssetId?: string;
    coverImageUrl?: string;
    pdfSourceType: 'media_asset' | 'external_url' | 'none';
    pdfAssetId?: string;
    pdfUrl?: string;
    authors: string[];
    tableOfContents: Array<{ id: string; title: string; authors: string; pageRange?: string }>;
    featured: boolean;
    status: CmsPublishStatus;
    sessionId?: string;
    sessionLabel?: string;
  }): Promise<{ publicationId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'cms.publications.manage'),
      getActiveSessionContextSpark(),
    ]);

    if (!payload.title.trim() || containsUnsafeMarkup(payload.title) || containsUnsafeMarkup(payload.description)) {
      throw new Error('Publication title/description invalid or contains disallowed markup.');
    }
    if (!isSafeCmsUrl(payload.coverImageUrl, true) || !isSafeCmsUrl(payload.pdfUrl, true)) {
      throw new Error('Cover or PDF URL must use valid HTTPS or safe relative paths.');
    }

    const pubId = payload.publicationId
      ? cleanId(payload.publicationId, 'pub')
      : cleanId(`pub_${payload.title.slice(0, 28)}_${Date.now().toString(36)}`, 'pub');
    const pubRef = doc(db, COLLECTIONS.PUBLICATIONS, pubId);
    const existing = await getDoc(pubRef);
    const now = new Date().toISOString();

    await setDoc(pubRef, {
      id: pubId,
      title: payload.title.trim(),
      category: payload.category,
      categoryLabel: payload.categoryLabel.trim() || payload.category,
      ...(payload.volume ? { volume: payload.volume.trim() } : {}),
      ...(payload.issueNumber ? { issueNumber: payload.issueNumber.trim() } : {}),
      publicationDate: payload.publicationDate || now.slice(0, 10),
      description: payload.description.trim(),
      ...(payload.coverImageAssetId ? { coverImageAssetId: payload.coverImageAssetId } : {}),
      ...(payload.coverImageUrl ? { coverImageUrl: payload.coverImageUrl.trim() } : {}),
      pdfSourceType: payload.pdfSourceType,
      ...(payload.pdfAssetId ? { pdfAssetId: payload.pdfAssetId } : {}),
      ...(payload.pdfUrl ? { pdfUrl: payload.pdfUrl.trim() } : {}),
      authors: payload.authors.map((a) => a.trim()).filter(Boolean),
      tableOfContents: payload.tableOfContents,
      featured: Boolean(payload.featured),
      status: payload.status,
      sessionId: payload.sessionId || activeContext.sessionId || '2026-2027',
      sessionLabel: payload.sessionLabel || activeContext.sessionLabel || '2026–2027',
      createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
      updatedByUid: user.uid,
      ...(payload.status === 'published' ? { publishedAt: existing.exists() && existing.data().publishedAt ? existing.data().publishedAt : now } : {}),
      createdAt: existing.exists() ? existing.data().createdAt : now,
      updatedAt: now,
    } satisfies SocietyPublication);

    await stage25Api.syncMediaUsageReferences().catch(() => {});

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: payload.status === 'published' ? 'cms.publication_published' : 'cms.publication_saved',
      targetType: 'publication',
      targetId: pubId,
      details: { title: payload.title.trim(), status: payload.status },
    });
    return { publicationId: pubId };
  },

  async saveEditorialBoard(payload: {
    boardId?: string;
    title: string;
    description?: string;
    sessionId: string;
    sessionLabel: string;
    isCurrentBoard: boolean;
    status: CmsPublishStatus;
    members: PublicBoardMemberEntry[];
  }): Promise<{ boardId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.board.manage');
    if (!payload.title.trim() || containsUnsafeMarkup(payload.title)) {
      throw new Error('Board title is required and cannot contain unsafe markup.');
    }

    const sesSnap = await getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, payload.sessionId));
    if (sesSnap.exists() && sesSnap.data().status === 'archived') {
      throw new Error('Archived academic-session editorial boards are read-only snapshots.');
    }

    // Only approved entries carry public info cleanly; private fields remain isolated
    const sanitizedMembers = payload.members.map((m, idx) => ({
      ...m,
      id: m.id || `bm_${idx + 1}`,
      displayName: m.displayName.trim(),
      publicDesignation: m.publicDesignation.trim(),
      bio: m.bio.trim(),
      sortOrder: idx + 1,
      approvedForPublicDisplay: Boolean(m.approvedForPublicDisplay),
      ...(m.photoUrl && isSafeCmsUrl(m.photoUrl) ? { photoUrl: m.photoUrl.trim() } : {}),
      ...(!m.approvedForPublicDisplay ? { publicEmail: undefined } : {}),
    }));

    const cleanMembers = sanitizedMembers.map((m) => {
      const copy = { ...m } as Record<string, unknown>;
      Object.keys(copy).forEach((k) => {
        if (copy[k] === undefined) delete copy[k];
      });
      return copy as unknown as PublicBoardMemberEntry;
    });

    const boardId = payload.boardId
      ? cleanId(payload.boardId, 'board')
      : cleanId(`board_${payload.sessionId}_${Date.now().toString(36)}`, 'board');
    const boardRef = doc(db, COLLECTIONS.EDITORIAL_BOARDS, boardId);
    const existing = await getDoc(boardRef);
    const now = new Date().toISOString();

    await setDoc(boardRef, {
      id: boardId,
      title: payload.title.trim(),
      ...(payload.description ? { description: payload.description.trim() } : {}),
      sessionId: payload.sessionId,
      sessionLabel: payload.sessionLabel,
      isCurrentBoard: Boolean(payload.isCurrentBoard),
      status: payload.status,
      members: cleanMembers,
      createdByUid: existing.exists() ? existing.data().createdByUid : user.uid,
      updatedByUid: user.uid,
      ...(payload.status === 'published' ? { publishedAt: now } : {}),
      createdAt: existing.exists() ? existing.data().createdAt : now,
      updatedAt: now,
    } satisfies EditorialBoard);

    await stage25Api.syncMediaUsageReferences().catch(() => {});

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: payload.status === 'published' ? 'cms.board_published' : 'cms.board_saved',
      targetType: 'board',
      targetId: boardId,
      details: { title: payload.title.trim(), sessionId: payload.sessionId, memberCount: cleanMembers.length },
    });
    return { boardId };
  },

  // ---------------- Stage 2.5D: Central Media Library ----------------
  async uploadOrRegisterMediaAsset(payload: {
    assetId?: string;
    title: string;
    assetType: MediaAssetType;
    folder: string;
    caption?: string;
    altText: string;
    attribution?: string;
    status: 'draft' | 'published';
    sourceType: 'storage' | 'external_url';
    file?: File;
    width?: number;
    height?: number;
    compressedClientSide?: boolean;
    externalUrl?: string;
  }): Promise<{ assetId: string; url: string }> {
    const user = getCallerIdentity();
    const { db, storage } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.media.manage');

    if (!payload.title.trim() || !payload.altText.trim()) {
      throw new Error('Title and accessible alt text are required for every media asset.');
    }
    if (containsUnsafeMarkup(payload.title) || containsUnsafeMarkup(payload.altText) || containsUnsafeMarkup(payload.caption || '')) {
      throw new Error('Disallowed HTML or script markup detected in media metadata.');
    }

    const assetId = payload.assetId
      ? cleanId(payload.assetId, 'media')
      : cleanId(`med_${payload.assetType}_${Date.now().toString(36)}`, 'media');
    const now = new Date().toISOString();

    let finalUrl = '';
    let storagePath: string | undefined;
    let contentType = 'application/octet-stream';
    let sizeBytes = 0;

    if (payload.sourceType === 'storage') {
      if (!STORAGE_UPLOADS_ENABLED) {
        throw new Error(
          'Firebase Storage binary uploads are disabled on this Spark deployment until a Storage bucket is provisioned. Register an https:// external asset or relative Hosting /cms-assets/ URL instead.',
        );
      }
      if (!payload.file) throw new Error('Select a file to upload.');
      const cleanName = payload.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const scopeFolder = payload.status === 'published' ? 'public' : 'draft';
      storagePath = `cms_media/${scopeFolder}/${assetId}/${Date.now()}_${cleanName}`;
      contentType = payload.file.type || 'application/octet-stream';
      sizeBytes = payload.file.size;

      await setDoc(doc(db, COLLECTIONS.MEDIA_ASSETS, assetId), {
        id: assetId,
        title: payload.title.trim(),
        assetType: payload.assetType,
        folder: payload.folder.trim() || 'general',
        ...(payload.caption ? { caption: payload.caption.trim() } : {}),
        altText: payload.altText.trim(),
        ...(payload.attribution ? { attribution: payload.attribution.trim() } : {}),
        status: payload.status,
        sourceType: 'storage',
        storagePath,
        url: '',
        contentType,
        sizeBytes,
        ...(payload.width ? { width: payload.width } : {}),
        ...(payload.height ? { height: payload.height } : {}),
        ...(payload.compressedClientSide ? { compressedClientSide: true } : {}),
        usedByPages: [],
        usedByPublications: [],
        usedByBoards: [],
        activePublishedReleaseRefs: 0,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
        ...(payload.status === 'published' ? { publishedAt: now } : {}),
      } satisfies MediaAsset);

      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, payload.file, { contentType });
      finalUrl = payload.status === 'published' ? await getDownloadURL(fileRef) : '';

      if (finalUrl) {
        await updateDoc(doc(db, COLLECTIONS.MEDIA_ASSETS, assetId), {
          url: finalUrl,
          updatedAt: new Date().toISOString(),
        });
      }
    } else {
      const extUrl = (payload.externalUrl || '').trim();
      if (!isSafeCmsUrl(extUrl, false)) {
        throw new Error('External media URLs must start with https:// and contain no unsafe markup.');
      }
      finalUrl = extUrl;
      contentType = payload.assetType === 'publication_pdf' ? 'application/pdf' : 'image/external';
      await setDoc(doc(db, COLLECTIONS.MEDIA_ASSETS, assetId), {
        id: assetId,
        title: payload.title.trim(),
        assetType: payload.assetType,
        folder: payload.folder.trim() || 'external',
        ...(payload.caption ? { caption: payload.caption.trim() } : {}),
        altText: payload.altText.trim(),
        ...(payload.attribution ? { attribution: payload.attribution.trim() } : {}),
        status: payload.status,
        sourceType: 'external_url',
        url: finalUrl,
        contentType,
        sizeBytes: 0,
        usedByPages: [],
        usedByPublications: [],
        usedByBoards: [],
        activePublishedReleaseRefs: 0,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
        ...(payload.status === 'published' ? { publishedAt: now } : {}),
      } satisfies MediaAsset);
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: payload.status === 'published' ? 'cms.media_published' : 'cms.media_uploaded',
      targetType: 'media',
      targetId: assetId,
      details: { assetType: payload.assetType, sourceType: payload.sourceType, status: payload.status },
    });
    return { assetId, url: finalUrl };
  },

  async publishMediaAsset(payload: { assetId: string }): Promise<{ url: string }> {
    const user = getCallerIdentity();
    const { db, storage } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.media.manage');
    const assetRef = doc(db, COLLECTIONS.MEDIA_ASSETS, payload.assetId);
    const snap = await getDoc(assetRef);
    if (!snap.exists()) throw new Error('Media asset not found.');
    const asset = snap.data() as MediaAsset;
    const now = new Date().toISOString();

    let nextUrl = asset.url;
    let nextPath = asset.storagePath;

    if (asset.sourceType === 'storage' && asset.storagePath?.startsWith('cms_media/draft/')) {
      if (!STORAGE_UPLOADS_ENABLED) {
        throw new Error(
          'Promoting Storage-hosted draft assets requires Firebase Storage uploads to be enabled (VITE_ENABLE_STORAGE_UPLOADS=true) with a provisioned bucket.',
        );
      }
      const draftRef = ref(storage, asset.storagePath);
      const blob = await getBlob(draftRef);
      const fileName = asset.storagePath.split('/').pop() || `${asset.id}.bin`;
      nextPath = `cms_media/public/${asset.id}/${fileName}`;
      await updateDoc(assetRef, { status: 'published', publishedAt: now, updatedAt: now });
      const pubRef = ref(storage, nextPath);
      await uploadBytes(pubRef, blob, { contentType: asset.contentType });
      nextUrl = await getDownloadURL(pubRef);
      await updateDoc(assetRef, { storagePath: nextPath, url: nextUrl, updatedAt: new Date().toISOString() });
    } else {
      await updateDoc(assetRef, { status: 'published', publishedAt: now, updatedAt: now });
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.media_published',
      targetType: 'media',
      targetId: payload.assetId,
      details: { assetType: asset.assetType },
    });
    return { url: nextUrl };
  },

  async deleteMediaAsset(payload: { assetId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db, storage } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.media.manage');
    const assetRef = doc(db, COLLECTIONS.MEDIA_ASSETS, payload.assetId);
    const snap = await getDoc(assetRef);
    if (!snap.exists()) return { success: true };
    const asset = snap.data() as MediaAsset;

    if (
      asset.status === 'published' ||
      asset.activePublishedReleaseRefs > 0 ||
      asset.usedByPages.length > 0 ||
      asset.usedByPublications.length > 0 ||
      asset.usedByBoards.length > 0
    ) {
      throw new Error(
        'Cannot delete media asset referenced by active pages, publications, editorial boards, or published website releases.',
      );
    }

    if (asset.sourceType === 'storage' && asset.storagePath) {
      await deleteObject(ref(storage, asset.storagePath)).catch(() => {});
    }
    await deleteDoc(assetRef);

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.media_deleted',
      targetType: 'media',
      targetId: payload.assetId,
      details: { title: asset.title },
    });
    return { success: true };
  },

  async syncMediaUsageReferences(): Promise<void> {
    const { db } = getFirebaseClient();
    const [mediaSnap, pagesSnap, pubsSnap, boardsSnap, pubManifestSnap] = await Promise.all([
      getDocs(collection(db, COLLECTIONS.MEDIA_ASSETS)),
      getDocs(collection(db, COLLECTIONS.WEBSITE_PAGES)),
      getDocs(collection(db, COLLECTIONS.PUBLICATIONS)),
      getDocs(collection(db, COLLECTIONS.EDITORIAL_BOARDS)),
      getDoc(doc(db, COLLECTIONS.WEBSITE_PUBLISHED, SITE_ID)),
    ]);

    const publishedRefs = new Set<string>(
      pubManifestSnap.exists() ? (pubManifestSnap.data().referencedMediaAssetIds || []) : [],
    );

    const byPage = new Map<string, string[]>();
    pagesSnap.docs.forEach((pDoc) => {
      const p = pDoc.data() as WebsitePage;
      if (p.status === 'archived') return;
      const ids = new Set<string>();
      if (p.seo?.socialImageAssetId) ids.add(p.seo.socialImageAssetId);
      (p.draftSections || []).forEach((s) => collectMediaAssetIdsFromSection(s).forEach((m) => ids.add(m)));
      ids.forEach((mid) => {
        byPage.set(mid, [...(byPage.get(mid) || []), pDoc.id]);
      });
    });

    const byPub = new Map<string, string[]>();
    pubsSnap.docs.forEach((d) => {
      const pub = d.data() as SocietyPublication;
      if (pub.status === 'archived') return;
      [pub.coverImageAssetId, pub.pdfAssetId].forEach((mid) => {
        if (mid) byPub.set(mid, [...(byPub.get(mid) || []), d.id]);
      });
    });

    const byBoard = new Map<string, string[]>();
    boardsSnap.docs.forEach((d) => {
      const b = d.data() as EditorialBoard;
      if (b.status === 'archived') return;
      (b.members || []).forEach((m) => {
        if (m.photoAssetId) byBoard.set(m.photoAssetId, [...(byBoard.get(m.photoAssetId) || []), d.id]);
      });
    });

    const batch = writeBatch(db);
    let dirty = false;
    mediaSnap.docs.forEach((mDoc) => {
      const usedByPages = byPage.get(mDoc.id) || [];
      const usedByPublications = Array.from(new Set(byPub.get(mDoc.id) || []));
      const usedByBoards = Array.from(new Set(byBoard.get(mDoc.id) || []));
      const activePublishedReleaseRefs = publishedRefs.has(mDoc.id) ? 1 : 0;
      batch.update(mDoc.ref, {
        usedByPages,
        usedByPublications,
        usedByBoards,
        activePublishedReleaseRefs,
      });
      dirty = true;
    });
    if (dirty) await batch.commit().catch(() => {});
  },

  // ---------------- Stage 2.5F: Public Projections (Safe Portal Integration) ----------------
  async publishAnnouncementToWebsite(payload: {
    announcementId: string;
    title: string;
    summary: string;
    category: string;
    pinned: boolean;
    sessionId?: string;
    sessionLabel?: string;
  }): Promise<{ id: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.content.edit');
    const clean = cleanId(payload.announcementId, 'ann');
    const now = new Date().toISOString();
    await setDoc(doc(db, COLLECTIONS.PUBLIC_ANNOUNCEMENTS, clean), {
      id: clean,
      sourceAnnouncementId: payload.announcementId,
      title: payload.title.trim(),
      summary: payload.summary.trim().slice(0, 600),
      category: payload.category,
      pinned: Boolean(payload.pinned),
      publishedAt: now,
      ...(payload.sessionId ? { sessionId: payload.sessionId } : {}),
      ...(payload.sessionLabel ? { sessionLabel: payload.sessionLabel } : {}),
      approvedByUid: user.uid,
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.public_content_updated',
      targetType: 'website',
      targetId: clean,
      details: { projectionType: 'announcement' },
    });
    return { id: clean };
  },

  async removePublicAnnouncement(payload: { announcementId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    await assertCallerPermissionSpark(user.uid, 'cms.content.edit');
    await deleteDoc(doc(db, COLLECTIONS.PUBLIC_ANNOUNCEMENTS, payload.announcementId));
    return { success: true };
  },

  async savePublicAchievement(payload: {
    achievementId?: string;
    title: string;
    recipientLabel: string;
    category: string;
    description: string;
    awardedDate: string;
    imageAssetId?: string;
    imageUrl?: string;
    featured: boolean;
    sessionId?: string;
    sessionLabel?: string;
  }): Promise<{ id: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'cms.content.edit'),
      getActiveSessionContextSpark(),
    ]);
    if (!isSafeCmsUrl(payload.imageUrl, true)) throw new Error('Unsafe achievement image URL rejected.');
    const id = payload.achievementId
      ? cleanId(payload.achievementId, 'ach')
      : cleanId(`ach_${Date.now().toString(36)}`, 'ach');
    const now = new Date().toISOString();
    await setDoc(doc(db, COLLECTIONS.PUBLIC_ACHIEVEMENTS, id), {
      id,
      title: payload.title.trim(),
      recipientLabel: payload.recipientLabel.trim(),
      category: payload.category.trim() || 'Society Honor',
      description: payload.description.trim(),
      awardedDate: payload.awardedDate || now.slice(0, 10),
      ...(payload.imageAssetId ? { imageAssetId: payload.imageAssetId } : {}),
      ...(payload.imageUrl ? { imageUrl: payload.imageUrl.trim() } : {}),
      featured: Boolean(payload.featured),
      sessionId: payload.sessionId || activeContext.sessionId || '2026-2027',
      sessionLabel: payload.sessionLabel || activeContext.sessionLabel || '2026–2027',
      approvedByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    } satisfies PublicAchievementProjection);
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.public_content_updated',
      targetType: 'website',
      targetId: id,
      details: { projectionType: 'achievement' },
    });
    return { id };
  },

  async deletePublicAchievement(payload: { achievementId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    await assertCallerPermissionSpark(user.uid, 'cms.content.edit');
    await deleteDoc(doc(db, COLLECTIONS.PUBLIC_ACHIEVEMENTS, payload.achievementId));
    return { success: true };
  },

  async publishResultToWebsite(payload: { resultId: string }): Promise<{ id: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(user.uid, 'cms.content.edit');
    const resSnap = await getDoc(doc(db, COLLECTIONS.COMPETITION_RESULTS, payload.resultId));
    if (!resSnap.exists()) throw new Error('Competition result not found.');
    const res = resSnap.data() as CompetitionResult;
    if (
      res.status !== 'published' ||
      res.verificationMode !== 'server_verified' ||
      res.authorityVerified !== true
    ) {
      throw new Error(
        'Only backend-verified official competition results (verificationMode == "server_verified") can be projected to public_results.',
      );
    }
    const projection = buildPublicResultProjection({ result: res, actorUid: user.uid });
    await setDoc(doc(db, COLLECTIONS.PUBLIC_RESULTS, projection.id), projection);
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'cms.public_content_updated',
      targetType: 'website',
      targetId: projection.id,
      details: { projectionType: 'official_result' },
    });
    return { id: projection.id };
  },

  async unpublishResultFromWebsite(payload: { resultId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    await assertCallerPermissionSpark(user.uid, 'cms.content.edit');
    await deleteDoc(doc(db, COLLECTIONS.PUBLIC_RESULTS, payload.resultId));
    return { success: true };
  },
};

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  DEFAULT_PUBLISHED_CONFIG,
  createInitialDraftFromPublished,
} from '@/config/defaultPortalConfig';
import {
  subscribeConfigVersions,
  subscribeDraftConfig,
  subscribePublishedConfig,
} from '@/services/db/config.repo';
import type {
  ConfigurationVersion,
  CreditPolicySettings,
  DraftPortalConfiguration,
  PortalConfigSettings,
  PublishedPortalConfiguration,
} from '@/types/domain';

interface ConfigurationContextValue {
  config: PublishedPortalConfiguration;
  publishedConfig: PublishedPortalConfiguration;
  hasPublishedDoc: boolean;
  draftConfig: DraftPortalConfiguration;
  versions: ConfigurationVersion[];
  isPreviewingDraft: boolean;
  setPreviewMode: (enabled: boolean, overrideDraft?: DraftPortalConfiguration | null) => void;
  setPreviewDraftOverride: (overrideDraft: DraftPortalConfiguration | null) => void;
  hasUnpublishedChanges: boolean;
  creditPolicy: CreditPolicySettings;
  portalConfig: PortalConfigSettings;
}

const ConfigurationContext = createContext<ConfigurationContextValue | null>(null);

export const ConfigurationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { gateState, effectiveRole, identity } = useAuth();
  const [publishedConfig, setPublishedConfig] = useState<PublishedPortalConfiguration>(
    DEFAULT_PUBLISHED_CONFIG,
  );
  const [hasPublishedDoc, setHasPublishedDoc] = useState(false);
  const [draftConfig, setDraftConfig] = useState<DraftPortalConfiguration | null>(null);
  const [versions, setVersions] = useState<ConfigurationVersion[]>([]);
  const [isPreviewingDraft, setIsPreviewingDraft] = useState(false);
  const [previewOverride, setPreviewOverride] = useState<DraftPortalConfiguration | null>(null);

  const isStaff = effectiveRole === 'super_admin' || effectiveRole === 'secretary';

  const identityUid = identity?.uid || '';

  useEffect(() => {
    if (gateState !== 'authenticated' && gateState !== 'pending_approval') {
      setPublishedConfig(DEFAULT_PUBLISHED_CONFIG);
      setHasPublishedDoc(false);
      setDraftConfig(null);
      setVersions([]);
      setIsPreviewingDraft(false);
      return;
    }

    let cancelled = false;
    const unsubs: Array<() => void> = [];
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      unsubs.push(
        subscribePublishedConfig((cfg, existsFlag) => {
          setPublishedConfig(cfg);
          setHasPublishedDoc(existsFlag);
        }),
      );

      if (gateState === 'authenticated' && isStaff && identityUid) {
        unsubs.push(
          subscribeDraftConfig((draft) => {
            setDraftConfig(draft);
          }),
        );
        unsubs.push(
          subscribeConfigVersions((vers) => {
            setVersions(vers);
          }),
        );
      } else {
        setDraftConfig(null);
        setVersions([]);
        setIsPreviewingDraft(false);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [gateState, isStaff, identityUid]);

  // Isolated live preview strictly in caller's own session
  const activeConfig: PublishedPortalConfiguration = useMemo(() => {
    if (isPreviewingDraft && isStaff) {
      if (previewOverride) return previewOverride;
      if (draftConfig) return draftConfig;
    }
    return publishedConfig;
  }, [isPreviewingDraft, isStaff, previewOverride, draftConfig, publishedConfig]);

  // Dynamically reflect branding title, favicon, and CSS theme variables without rebuild
  useEffect(() => {
    const { branding } = activeConfig;
    document.title = `${branding.shortName || branding.societyName} — Society Management Portal`;

    const root = document.documentElement;
    root.style.setProperty('--brand-primary', branding.theme.primaryColor);
    root.style.setProperty('--brand-accent', branding.theme.accentColor);
    root.style.setProperty('--brand-surface', branding.theme.surfaceColor);

    if (branding.faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = branding.faviconUrl;
    }
  }, [activeConfig]);

  const effectiveDraft = useMemo(
    () => draftConfig || createInitialDraftFromPublished(publishedConfig),
    [draftConfig, publishedConfig],
  );

  const hasUnpublishedChanges = Boolean(
    draftConfig && Array.isArray(draftConfig.dirtySections) && draftConfig.dirtySections.length > 0,
  );

  const creditPolicy: CreditPolicySettings = useMemo(
    () => ({
      secretaryMaxAwardPerAction: activeConfig.workflowAndCredits.secretaryMaxAwardPerAction,
      defaultLowPriorityCredits: activeConfig.workflowAndCredits.defaultLowPriorityCredits,
      defaultMediumPriorityCredits: activeConfig.workflowAndCredits.defaultMediumPriorityCredits,
      defaultHighPriorityCredits: activeConfig.workflowAndCredits.defaultHighPriorityCredits,
      defaultUrgentPriorityCredits: activeConfig.workflowAndCredits.defaultUrgentPriorityCredits,
      deadlineReminderHoursBefore: activeConfig.workflowAndCredits.deadlineReminderHoursBefore,
      achievementMilestones: activeConfig.workflowAndCredits.achievementMilestones,
      updatedAt: activeConfig.publishedAt,
      updatedByUid: activeConfig.publishedByUid,
    }),
    [activeConfig],
  );

  const portalConfig: PortalConfigSettings = useMemo(
    () => ({
      societyName: activeConfig.branding.societyName,
      institutionName: activeConfig.branding.institutionName,
      academicCycle: activeConfig.session.academicCycle,
      registrationMode: activeConfig.session.registrationMode,
      allowSelfProfileEdit: activeConfig.session.allowSelfProfileEdit,
      enablePushNotifications: activeConfig.session.enablePushNotifications,
      updatedAt: activeConfig.publishedAt,
      updatedByUid: activeConfig.publishedByUid,
    }),
    [activeConfig],
  );

  return (
    <ConfigurationContext.Provider
      value={{
        config: activeConfig,
        publishedConfig,
        hasPublishedDoc,
        draftConfig: effectiveDraft,
        versions,
        isPreviewingDraft: Boolean(isPreviewingDraft && isStaff),
        setPreviewMode: (enabled, overrideDraft) => {
          if (!isStaff) {
            setIsPreviewingDraft(false);
            setPreviewOverride(null);
            return;
          }
          setIsPreviewingDraft(enabled);
          if (!enabled) {
            setPreviewOverride(null);
          } else if (overrideDraft !== undefined) {
            setPreviewOverride(overrideDraft);
          }
        },
        setPreviewDraftOverride: (overrideDraft) => {
          if (isStaff) setPreviewOverride(overrideDraft);
        },
        hasUnpublishedChanges,
        creditPolicy,
        portalConfig,
      }}
    >
      {children}
    </ConfigurationContext.Provider>
  );
};

export function useConfiguration(): ConfigurationContextValue {
  const ctx = useContext(ConfigurationContext);
  if (!ctx) {
    throw new Error('useConfiguration must be used inside ConfigurationProvider');
  }
  return ctx;
}

export type AuthIntegrationMode = 'standalone' | 'external-sso';

export const APP_CONFIG = {
  brandName: 'SAMPRITI',
  brandSubtitle: 'The Journal Society',
  institution: 'Shri Jagannath Medical College and Hospital, Puri',
  basePath: (import.meta.env.VITE_BASE_PATH || '/').trim(),
  authMode: ((import.meta.env.VITE_AUTH_MODE || 'standalone').trim() as AuthIntegrationMode),
  mainSiteLoginUrl: (import.meta.env.VITE_MAIN_SITE_LOGIN_URL || '').trim(),
  maxAttachmentSizeBytes: 15 * 1024 * 1024, // 15 MB
  maxAvatarSizeBytes: 5 * 1024 * 1024, // 5 MB
} as const;

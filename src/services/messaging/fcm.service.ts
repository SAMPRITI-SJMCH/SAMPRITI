import { getToken, onMessage } from 'firebase/messaging';
import { APP_CONFIG } from '@/config/app.config';
import { FIREBASE_VAPID_KEY, getFirebaseWebConfig, isFirebaseConfigured } from '@/config/firebase.config';
import { getFirebaseMessagingIfSupported } from '@/services/firebase/client';
import { backendApi } from '@/services/functions/backendApi';

export type PushSupportState = 'unsupported' | 'missing_vapid' | 'denied' | 'default' | 'granted';

export async function getPushNotificationState(): Promise<PushSupportState> {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  const messaging = await getFirebaseMessagingIfSupported();
  if (!messaging) {
    return 'unsupported';
  }
  if (!FIREBASE_VAPID_KEY) {
    return 'missing_vapid';
  }
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  return 'default';
}

export async function enableBrowserPushNotifications(): Promise<string | null> {
  if (!isFirebaseConfigured() || !FIREBASE_VAPID_KEY) {
    return null;
  }
  const messaging = await getFirebaseMessagingIfSupported();
  if (!messaging) {
    return null;
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return null;
  }

  const config = getFirebaseWebConfig();
  const params = new URLSearchParams({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    storageBucket: config.storageBucket,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  });

  const base = APP_CONFIG.basePath.endsWith('/') ? APP_CONFIG.basePath : `${APP_CONFIG.basePath}/`;
  const registration = await navigator.serviceWorker.register(
    `${base}firebase-messaging-sw.js?${params.toString()}`,
  );

  const token = await getToken(messaging, {
    vapidKey: FIREBASE_VAPID_KEY,
    serviceWorkerRegistration: registration,
  });

  if (token) {
    await backendApi.registerFcmToken({
      token,
      userAgent: navigator.userAgent.slice(0, 180),
    });
  }

  return token || null;
}

export async function subscribeForegroundPushMessages(
  handler: (payload: { title: string; body: string }) => void,
): Promise<() => void> {
  const messaging = await getFirebaseMessagingIfSupported();
  if (!messaging) {
    return () => {};
  }
  return onMessage(messaging, (payload) => {
    handler({
      title: payload.notification?.title || 'SAMPRITI Update',
      body: payload.notification?.body || '',
    });
  });
}

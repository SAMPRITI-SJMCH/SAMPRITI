/* eslint-disable no-undef */
/**
 * SAMPRITI Portal — Firebase Cloud Messaging Service Worker
 *
 * Receives Firebase config via query parameters at registration time so that
 * no project-specific API keys or project IDs are hardcoded in this file.
 */
importScripts('https://www.gstatic.com/firebasejs/11.3.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.3.0/firebase-messaging-compat.js');

function getFirebaseConfigFromQuery() {
  try {
    const url = new URL(self.location.href);
    const apiKey = url.searchParams.get('apiKey');
    const authDomain = url.searchParams.get('authDomain');
    const projectId = url.searchParams.get('projectId');
    const storageBucket = url.searchParams.get('storageBucket');
    const messagingSenderId = url.searchParams.get('messagingSenderId');
    const appId = url.searchParams.get('appId');

    if (!apiKey || !projectId || !messagingSenderId || !appId) {
      return null;
    }

    return {
      apiKey,
      authDomain: authDomain || undefined,
      projectId,
      storageBucket: storageBucket || undefined,
      messagingSenderId,
      appId,
    };
  } catch {
    return null;
  }
}

const config = getFirebaseConfigFromQuery();

if (config) {
  firebase.initializeApp(config);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || 'SAMPRITI Portal Update';
    const body = payload.notification?.body || 'You have a new notification.';
    const actionRoute = payload.data?.actionRoute || '/';

    self.registration.showNotification(title, {
      body,
      data: { actionRoute },
      tag: payload.data?.dedupeKey || 'sampriti-notification',
    });
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.actionRoute || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

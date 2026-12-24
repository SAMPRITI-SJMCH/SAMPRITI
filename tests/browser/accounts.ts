import { test as base, expect, type Page } from '@playwright/test';

export const accounts = ['superadmin','secretary','coordinator','member','scoped_reviewer','reviewer','ordinary','suspended','applicant'] as const;
export type Account = typeof accounts[number];
const commitUrl = 'http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents:commit';
export const test = base.extend<{ guard: void; expectedFirestoreCommitDenials: string[] }>({
  expectedFirestoreCommitDenials: async ({}, use) => {
    await use([]);
  },
  guard: [async ({ context, page, expectedFirestoreCommitDenials }, use) => {
    const errors: string[] = [];
    const deniedCollections: string[] = [];
    await context.routeWebSocket('**/*', socket => {
      if (new URL(socket.url()).origin === 'ws://127.0.0.1:5198') socket.connectToServer();
      else { errors.push('External socket blocked'); socket.close(); }
    });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.protocol === 'http:' && url.hostname === '127.0.0.1' && ['5198','8080','9099','9199','5001'].includes(url.port))
        return route.continue();
      if (url.origin === 'https://fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
      if (/firebase|googleapis|sampriti\.live/.test(url.hostname) && !url.hostname.includes('fonts.'))
        errors.push('External endpoint blocked: ' + url.hostname);
      return route.abort();
    });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() !== 'error') return;
      const source = m.location().url;
      // Firestore's WebChannel can return HTTP 400 for its empty TYPE=terminate
      // cleanup POST when an authenticated client is signed out during a test.
      // This is transport teardown, not a Firestore document write. Keep every
      // other Firestore console error visible to the guard.
      if (source) {
        try {
          const url = new URL(source);
          if (url.origin === 'http://127.0.0.1:8080'
            && url.pathname === '/google.firestore.v1.Firestore/Write/channel'
            && url.searchParams.get('TYPE') === 'terminate'
            && m.text().includes('400 (Bad Request)')) return;
        } catch { /* retain malformed/unexpected console errors */ }
      }
      errors.push(m.text() + ' ' + source.split('?')[0]);
    });
    page.on('response', response => {
      if (response.status() !== 403 || response.url().split('?')[0] !== commitUrl) return;
      const body = response.request().postDataJSON() as { writes?: Array<{ update?: { name: string } }> };
      const documentName = body?.writes?.[0]?.update?.name;
      const collection = documentName?.split('/documents/')[1]?.split('/')[0];
      if (collection && body.writes?.length === 1) deniedCollections.push(collection);
    });
    await use();
    expect(deniedCollections.sort()).toEqual(expectedFirestoreCommitDenials.sort());
    // Chromium emits a console error for each expected HTTP denial. Application
    // errors and any extra transport denials must still fail the test.
    for (let i = 0; i < deniedCollections.length; i++) {
      const index = errors.indexOf(`Failed to load resource: the server responded with a status of 403 (Forbidden) ${commitUrl}`);
      if (index >= 0) errors.splice(index, 1);
    }
    expect(errors).toEqual([]);
  }, { auto: true }],
});
export async function login(page: Page, account: Account, path = '/meetings') {
  await page.goto(path);
  await signIn(page, account);
}

export async function signIn(page: Page, account: Account) {
  await page.locator('input[type=email]').fill(account + '.demo@sampriti.local');
  await page.locator('input[type=password]').fill(process.env.SAMPRITI_TEST_PASSWORD!);
  await page.locator('button[type=submit]').click();
}

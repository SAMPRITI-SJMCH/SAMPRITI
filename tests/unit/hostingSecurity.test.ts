import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it.each(['firebase.json', 'firebase.staging.json'])('protects hosted content in %s', path => {
  const { hosting } = JSON.parse(readFileSync(path, 'utf8'));
  const entry = hosting.headers.find((rule: { source: string }) => rule.source === '**');
  expect(entry.headers).toEqual(expect.arrayContaining([
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Content-Security-Policy', value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'" },
  ]));
});

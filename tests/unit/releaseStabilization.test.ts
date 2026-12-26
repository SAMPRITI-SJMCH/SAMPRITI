import { describe, expect, it } from 'vitest';
import { assertFirebaseTarget, DEMO_PROJECT } from '@/config/firebaseTarget';
import { submissionProfile } from '../../shared/submissionProfile';
import { validateStagingFirebaseConfig } from '@/config/firebase.config';
import { readActiveSessionIdentity } from '@/services/db/sessions.repo';

describe('v1 release boundaries', () => {
  it('keeps demo targets separate and fails closed without production deployment config', () => {
    expect(() => assertFirebaseTarget(DEMO_PROJECT, true, false, 'http://127.0.0.1:5198')).not.toThrow();
    expect(() => assertFirebaseTarget('synthetic-production-project', false, true, 'https://portal.example.test')).toThrow();
    expect(() => assertFirebaseTarget('synthetic-production-project', false, false, 'https://portal.example.test')).toThrow();
    expect(() => assertFirebaseTarget('synthetic-production-project', false, true, 'http://localhost:5198')).toThrow();
    expect(() => assertFirebaseTarget('synthetic-production-project', false, true, 'https://unconfigured.example.test')).toThrow();
    expect(() => assertFirebaseTarget(DEMO_PROJECT, false, true, 'https://portal.example.test')).toThrow();
  });

  it('reads the original live pointer and gives precedence to canonical fields', () => {
    const legacy = { activeSessionId: 'session_2026_2027', activeSessionLabel: '2026–2027' };
    expect(readActiveSessionIdentity(legacy)).toEqual({ sessionId: 'session_2026_2027', academicCycle: '2026–2027' });
    expect(readActiveSessionIdentity({ ...legacy, sessionId: 'next', academicCycle: 'Next' }))
      .toEqual({ sessionId: 'next', academicCycle: 'Next' });
    expect(readActiveSessionIdentity({ ...legacy, sessionId: 123, academicCycle: ' ' }))
      .toEqual(readActiveSessionIdentity(legacy));
  });
});

it('rejects production Firebase browser configuration and origins in staging', () => {
  const project = 'sampriti-stage-test';
  const worker = 'https://sampriti-cms-storage-staging.test.workers.dev';
  const origins = 'https://' + project + '.web.app,https://' + project + '.firebaseapp.com';
  const profile = submissionProfile('staging', project, worker, origins, worker + '/oauth/callback');
  expect(() => assertFirebaseTarget(project, false, false, 'https://' + project + '.web.app', profile)).not.toThrow();
  expect(() => assertFirebaseTarget(project, false, false, 'https://portal.sampriti.live', profile)).toThrow();
  expect(() => assertFirebaseTarget(project, false, false, 'http://localhost:5173', profile)).toThrow();
  const config = {
    projectId: project, authDomain: project + '.firebaseapp.com', apiKey: 'synthetic',
    messagingSenderId: '12345', appId: '1:12345:web:synthetic',
  };
  expect(validateStagingFirebaseConfig(project, config)).toMatchObject({ projectId: project, storageBucket: '' });
  expect(() => validateStagingFirebaseConfig(project, { ...config, projectId: 'production-project' })).toThrow();
  expect(() => validateStagingFirebaseConfig(project, { ...config, authDomain: 'production-project.firebaseapp.com' })).toThrow();
  expect(() => validateStagingFirebaseConfig(project, { ...config, storageBucket: 'production-project.appspot.com' })).toThrow();
});

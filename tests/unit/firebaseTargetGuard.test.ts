import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const guardPath = resolve('scripts/firebase-target-guard.mjs');
const portalProject = 'union-management-system-e455e';
const tempDirs: string[] = [];

function runGuard(target: string, overrides: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sampriti-target-guard-'));
  tempDirs.push(dir);
  const env: NodeJS.ProcessEnv = {
    GCLOUD_PROJECT: portalProject,
    SAMPRITI_RELEASE_PROJECT: portalProject,
    SAMPRITI_PRODUCTION_OPERATION: `deploy:${target}`,
    ...overrides,
  };
  if (target === 'hosting') {
    const resourceDir = join(dir, 'resources');
    mkdirSync(resourceDir);
    writeFileSync(join(resourceDir, 'release-profile.json'), JSON.stringify({
      project: portalProject,
      profile: 'spark',
      gitSha: 'a'.repeat(40),
    }));
    env.RESOURCE_DIR = resourceDir;
    env.SAMPRITI_RELEASE_SHA ??= 'a'.repeat(40);
  }
  return spawnSync(process.execPath, [guardPath, target], { env, encoding: 'utf8' });
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('Firebase production deployment target guard', () => {
  it.each(['hosting', 'firestore', 'storage', 'functions'])('accepts explicitly authorized %s deployment', (target) => {
    const result = runGuard(target);
    expect(result.status, result.stderr).toBe(0);
  });

  it('rejects an unsupported target', () => {
    const result = runGuard('database');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Deployment refused');
  });

  it('rejects a mismatched operation authorization', () => {
    const result = runGuard('functions', { SAMPRITI_PRODUCTION_OPERATION: 'deploy:hosting' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Deployment refused');
  });

  it('rejects a mismatched production project', () => {
    const result = runGuard('storage', { GCLOUD_PROJECT: 'some-other-project' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Deployment refused');
  });

  it.each(['hosting', 'firestore', 'storage', 'functions'])('rejects %s without a release project or operation', (target) => {
    for (const key of ['SAMPRITI_RELEASE_PROJECT', 'SAMPRITI_PRODUCTION_OPERATION']) {
      const result = runGuard(target, { [key]: '' });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Deployment refused');
    }
  });

  it('rejects a hosting build with a different release SHA', () => {
    const result = runGuard('hosting', { SAMPRITI_RELEASE_SHA: 'b'.repeat(40) });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('reviewed production build');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const service = process.argv[2];
const project = process.env.SAMPRITI_STAGING_PROJECT;
if (!['hosting', 'firestore'].includes(service) || !/^sampriti-stage-[a-z0-9][a-z0-9-]{0,13}[a-z0-9]$/.test(project ?? '') ||
    process.env.GCLOUD_PROJECT !== project || process.env.SAMPRITI_RELEASE_PROJECT ||
    process.env.SAMPRITI_PRODUCTION_OPERATION) {
  throw new Error('Deployment refused. Use the isolated Firebase staging runbook.');
}
const profile = JSON.parse(readFileSync(join('dist-staging', 'staging-profile.json'), 'utf8'));
if (profile.profile !== 'staging' || profile.project !== project ||
    !/^[0-9a-f]{40}$/.test(profile.gitSha ?? '') || profile.gitSha !== process.env.VITE_GIT_COMMIT_SHA) {
  throw new Error('Deployment requires the reviewed staging build for this Firebase project.');
}

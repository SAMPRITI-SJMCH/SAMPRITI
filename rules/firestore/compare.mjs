import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { counts } from './count.mjs';

const [reportPath] = process.argv.slice(2);
assert(reportPath, 'Usage: node rules/firestore/compare.mjs <Rules test log>');

const report = readFileSync(reportPath, 'utf8');
const summary = report.match(/Tests\s+(\d+) passed\s+\((\d+)\)/);
assert(summary && summary[1] === summary[2], 'The Rules test log does not show a fully passing suite.');
const baseline = JSON.parse(readFileSync(new URL('baseline.json', import.meta.url), 'utf8'));
const actual = counts(report);
const total = Object.values(actual).reduce((sum, count) => sum + count, 0);
assert(total > 0, 'Expression-limit diagnostics missing. Capture the Rules runner stdout and stderr.');

const increases = Object.entries(actual).filter(([key, count]) => count > (baseline[key] ?? 0));
for (const [key, count] of increases) {
  console.error(`${key}: ${baseline[key] ?? 0} -> ${count}`);
}
assert.equal(increases.length, 0, 'Expression-limit diagnostics increased.');
console.log(`Verified ${total} expression-limit occurrences with no increase by test and operation.`);

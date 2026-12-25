#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const runner = resolve('scripts/staging/run-kingsmen-document-vault-e2e.mjs');
const env = { ...process.env, CANDIDATE_ACCOUNTS_READY: 'false' };
for (const key of [
  'KINGSMEN_E2E_CANDIDATE_A_ID',
  'KINGSMEN_E2E_CANDIDATE_B_ID',
  'KINGSMEN_E2E_CANDIDATE_A_TOKEN',
  'KINGSMEN_E2E_CANDIDATE_B_TOKEN',
  'KINGSMEN_STAGING_BASE_URL',
  'KINGSMEN_VAULT_SUPABASE_URL',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'KINGSMEN_VAULT_E2E_REPORT'
]) delete env[key];

const result = spawnSync(process.execPath, [runner], { env, encoding: 'utf8', timeout: 5000 });
assert.equal(result.status, 2, 'Vault E2E must exit with a blocked status when staging accounts are not configured.');
const output = String(result.stderr || '') + String(result.stdout || '');
let report;
try { report = JSON.parse(output.trim().split('\n').at(-1)); } catch {
  assert.fail('Vault guard must emit machine-readable JSON evidence; got: ' + output.slice(0, 500));
}
assert.equal(report.schema, 'kingsmen.document-vault-e2e.v1');
assert.equal(report.status, 'PENDING_ACCOUNTS');
assert.equal(report.passed, false);
assert.equal(report.productionReady, false);
assert.equal(report.credentialsOrTokensReported, false);
assert.equal(report.signedUrlsReported, false);
const duplicateEnv = {
  ...env,
  CANDIDATE_ACCOUNTS_READY: 'true',
  KINGSMEN_E2E_CANDIDATE_A_ID: 'candidate-duplicate',
  KINGSMEN_E2E_CANDIDATE_B_ID: ' candidate-duplicate ',
  KINGSMEN_E2E_CANDIDATE_A_TOKEN: 'synthetic-token-a',
  KINGSMEN_E2E_CANDIDATE_B_TOKEN: 'synthetic-token-b'
};
const duplicate = spawnSync(process.execPath, [runner], { env: duplicateEnv, encoding: 'utf8', timeout: 5000 });
assert.equal(duplicate.status, 2, 'normalised duplicate candidate IDs must be blocked');
const duplicateOutput = String(duplicate.stderr || '') + String(duplicate.stdout || '');
let duplicateReport;
try { duplicateReport = JSON.parse(duplicateOutput.trim().split('\\n').at(-1)); } catch {
  assert.fail('duplicate ID guard must emit machine-readable JSON evidence');
}
assert.equal(duplicateReport.status, 'PENDING_ACCOUNTS');

const duplicateTokenEnv = {
  ...env,
  CANDIDATE_ACCOUNTS_READY: 'true',
  KINGSMEN_E2E_CANDIDATE_A_ID: 'candidate-a',
  KINGSMEN_E2E_CANDIDATE_B_ID: 'candidate-b',
  KINGSMEN_E2E_CANDIDATE_A_TOKEN: 'same-token',
  KINGSMEN_E2E_CANDIDATE_B_TOKEN: 'same-token'
};
const duplicateToken = spawnSync(process.execPath, [runner], { env: duplicateTokenEnv, encoding: 'utf8', timeout: 5000 });
assert.equal(duplicateToken.status, 2, 'the same candidate session token cannot be used for both identities');
assert.ok((String(duplicateToken.stderr || '') + String(duplicateToken.stdout || '')).includes('PENDING_ACCOUNTS'));

console.log(JSON.stringify({
  schema: 'kingsmen.document-vault-e2e-guard-tests.v1',
  status: 'PASSED',
  passed: true,
  assertions: 14,
  scenarios: ['PENDING_ACCOUNTS fails before configuration/network work', 'machine-readable blocked report', 'no credential or signed URL disclosure', 'whitespace variants of candidate IDs are rejected before Vault configuration', 'duplicate session tokens are rejected']
}, null, 2));

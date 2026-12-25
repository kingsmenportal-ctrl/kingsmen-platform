#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const runner = join(root, 'scripts/staging/run-kingsmen-authenticated-e2e.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'kingsmen-e2e-test-'));
let requests = 0;
const server = createServer((req, res) => {
  requests += 1;
  res.setHeader('content-type', 'application/json');
  if (req.url === '/assert') res.end(JSON.stringify({ data: { owner: 'candidate-a' } }));
  else res.end(JSON.stringify({ secret: 'must-not-be-written-to-report' }));
});
const run = async (cases, extraEnv = {}) => {
  const plan = join(tmp, 'plan.json');
  const report = join(tmp, 'report.json');
  writeFileSync(plan, JSON.stringify({ schema: 'kingsmen.staging-e2e-plan.v1', cases }));
  const child = spawn(process.execPath, [runner], {
    cwd: root,
    env: {
      ...process.env,
      KINGSMEN_STAGING_BASE_URL: `http://127.0.0.1:${server.address().port}`,
      KINGSMEN_E2E_PLAN: plan,
      KINGSMEN_E2E_REPORT: report,
      KINGSMEN_E2E_TIMEOUT_MS: '3000',
      KINGSMEN_E2E_ALLOW_MUTATIONS: '',
      KINGSMEN_E2E_CANDIDATE_A_TOKEN: '',
      KINGSMEN_E2E_CANDIDATE_B_TOKEN: '',
      KINGSMEN_E2E_REVIEWER_TOKEN: '',
      ...extraEnv
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const status = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  return { status, stdout, stderr, report: (() => { try { return readFileSync(report, 'utf8'); } catch { return ''; } })() };
};
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const good = await run([
    { id: 'assert-owner', role: 'anonymous', path: '/assert', expectedStatus: 200, assertJsonPath: 'data.owner', equals: 'candidate-a' },
    { id: 'redact-body', role: 'anonymous', path: '/redact', expectedStatus: 200 }
  ]);
  assert.equal(good.status, 0, `successful plan should pass: ${good.stderr} ${good.stdout}`);
  const goodReport = JSON.parse(good.report);
  assert.equal(goodReport.status, 'STAGING_E2E_PASSED');
  assert.equal(goodReport.caseCount, 2);
  assert.equal(goodReport.passedCases, 2);
  assert.ok(!good.report.includes('must-not-be-written-to-report'), 'response body must not enter report');

  const beforePendingAccounts = requests;
  const pendingAccounts = await run([
    { id: 'candidate-a-cross-account', role: 'candidate_a', path: '/candidate-a/resource', expectedStatus: 403 },
    { id: 'candidate-b-cross-account', role: 'candidate_b', path: '/candidate-b/resource', expectedStatus: 403 }
  ]);
  assert.equal(pendingAccounts.status, 2, 'candidate A/B tests must block when staging accounts are not configured');
  assert.ok(pendingAccounts.stderr.includes('PENDING_ACCOUNTS'), 'guard should emit an explicit machine-readable PENDING_ACCOUNTS code');
  assert.equal(requests, beforePendingAccounts, 'missing A/B configuration must block before any HTTP request');

  const beforeConfiguredAccounts = requests;
  const configuredAccounts = await run([
    { id: 'candidate-a-cross-account', role: 'candidate_a', path: '/candidate-a/resource', expectedStatus: 200 },
    { id: 'candidate-b-cross-account', role: 'candidate_b', path: '/candidate-b/resource', expectedStatus: 200 }
  ], {
    CANDIDATE_ACCOUNTS_READY: 'true',
    KINGSMEN_E2E_CANDIDATE_A_ID: 'candidate-a-fixture',
    KINGSMEN_E2E_CANDIDATE_B_ID: 'candidate-b-fixture',
    KINGSMEN_E2E_CANDIDATE_A_TOKEN: 'synthetic-token-a',
    KINGSMEN_E2E_CANDIDATE_B_TOKEN: 'synthetic-token-b'
  });
  assert.equal(configuredAccounts.status, 0, `explicitly configured local A/B fixture plan should pass: ${configuredAccounts.stderr} ${configuredAccounts.stdout}`);
  assert.equal(requests, beforeConfiguredAccounts + 2, 'configured local fixture requests should run only after the guard passes');
  const configuredReport = JSON.parse(configuredAccounts.report);
  assert.equal(configuredReport.candidateAccountsConfigured, true);
  assert.equal(configuredReport.candidateAccountIdsDistinct, true);
  assert.equal(configuredReport.candidateSessionTokensDistinct, true);
  assert.deepEqual(configuredReport.results.map((entry) => [entry.role, entry.expectedStatus, entry.actualStatus]), [
    ['candidate_a', 200, 200], ['candidate_b', 200, 200]
  ]);

  const beforeDuplicateAccounts = requests;
  const duplicateAccounts = await run([
    { id: 'candidate-a-duplicate-id', role: 'candidate_a', path: '/candidate-a/resource', expectedStatus: 403 },
    { id: 'candidate-b-duplicate-id', role: 'candidate_b', path: '/candidate-b/resource', expectedStatus: 403 }
  ], {
    CANDIDATE_ACCOUNTS_READY: 'true',
    KINGSMEN_E2E_CANDIDATE_A_ID: 'candidate-same-fixture',
    KINGSMEN_E2E_CANDIDATE_B_ID: ' candidate-same-fixture ',
    KINGSMEN_E2E_CANDIDATE_A_TOKEN: 'synthetic-token-a',
    KINGSMEN_E2E_CANDIDATE_B_TOKEN: 'synthetic-token-b'
  });
  assert.equal(duplicateAccounts.status, 2, 'whitespace variants of the same candidate ID must not pass the account guard');
  assert.ok(duplicateAccounts.stderr.includes('PENDING_ACCOUNTS'), 'normalised duplicate IDs must fail with PENDING_ACCOUNTS');
  assert.equal(requests, beforeDuplicateAccounts, 'duplicate normalised IDs must block before any HTTP request');

  const beforeDuplicateTokens = requests;
  const duplicateTokens = await run([
    { id: 'candidate-a-duplicate-session', role: 'candidate_a', path: '/candidate-a/resource', expectedStatus: 403 },
    { id: 'candidate-b-duplicate-session', role: 'candidate_b', path: '/candidate-b/resource', expectedStatus: 403 }
  ], {
    CANDIDATE_ACCOUNTS_READY: 'true',
    KINGSMEN_E2E_CANDIDATE_A_ID: 'candidate-a-fixture',
    KINGSMEN_E2E_CANDIDATE_B_ID: 'candidate-b-fixture',
    KINGSMEN_E2E_CANDIDATE_A_TOKEN: 'same-synthetic-token',
    KINGSMEN_E2E_CANDIDATE_B_TOKEN: 'same-synthetic-token'
  });
  assert.equal(duplicateTokens.status, 2, 'the same session token must not be used for both candidates');
  assert.ok(duplicateTokens.stderr.includes('PENDING_ACCOUNTS'), 'duplicate sessions must fail with PENDING_ACCOUNTS');
  assert.equal(requests, beforeDuplicateTokens, 'duplicate sessions must block before any HTTP request');

  const beforeInvalid = requests;
  const invalid = await run([
    { id: 'valid-first', role: 'anonymous', path: '/assert', expectedStatus: 200 },
    { id: 'bad id contains PII', role: 'anonymous', path: '/must-not-run', expectedStatus: 200 }
  ]);
  assert.equal(invalid.status, 2, 'unsafe case ID must fail preflight');
  assert.ok(invalid.stderr.includes('BLOCKED_INVALID_CASE'));
  assert.equal(requests, beforeInvalid, 'preflight must block the entire plan before any request');

  const mutation = await run([{ id: 'mutate', role: 'anonymous', method: 'POST', path: '/write', expectedStatus: 200 }]);
  assert.equal(mutation.status, 2, 'mutations must be opt-in');
  assert.ok(mutation.stderr.includes('BLOCKED_MUTATION_NOT_AUTHORISED'));

  const missingSession = await run([{ id: 'reviewer', role: 'reviewer', path: '/review', expectedStatus: 401 }]);
  assert.equal(missingSession.status, 2, 'reviewer session must be explicitly provided');
  assert.ok(missingSession.stderr.includes('BLOCKED_SESSION_MISSING'));

  const invalidTimeout = await run([{ id: 'timeout', role: 'anonymous', path: '/x', expectedStatus: 200 }], { KINGSMEN_E2E_TIMEOUT_MS: '999999' });
  assert.equal(invalidTimeout.status, 2, 'timeout must be bounded');
  assert.ok(invalidTimeout.stderr.includes('BLOCKED_INVALID_TIMEOUT'));

  console.log(JSON.stringify({
    schema: 'kingsmen.staging-e2e-unit-tests.v1',
    status: 'PASSED',
    passed: true,
    assertions: 30,
    scenarios: ['HTTP status + JSON assertion', 'response-body redaction', 'whole-plan preflight', 'PENDING_ACCOUNTS blocks network', 'normalised duplicate IDs fail before network', 'duplicate candidate sessions fail before network', 'explicit local A/B fixture enables role requests and JSON evidence', 'mutation opt-in', 'reviewer session requirement', 'bounded timeout']
  }, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
  rmSync(tmp, { recursive: true, force: true });
}

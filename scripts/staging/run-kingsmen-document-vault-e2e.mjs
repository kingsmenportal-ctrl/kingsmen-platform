#!/usr/bin/env node
/**
 * Real, opt-in Document Vault staging round-trip.
 * Uses only previously authorised staging candidate sessions and writes redacted JSON evidence.
 * It does not create identities, alter candidate linkage, delete documents, or enable production use.
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SCHEMA = 'kingsmen.document-vault-e2e.v1';
const checks = [];
const reportBase = {
  schema: SCHEMA,
  productionReady: false,
  publicLaunchAllowed: false,
  credentialsOrTokensReported: false,
  signedUrlsReported: false,
  candidateIdentifiersReported: false,
  documentContentReported: false
};

function emitBlocked(code, message) {
  const report = {
    ...reportBase,
    status: code,
    passed: false,
    checks: [{ name: 'preflight', passed: false, code }],
    message,
    generatedAt: new Date().toISOString()
  };
  console.error(JSON.stringify(report));
  process.exit(2);
}

const candidateAId = (process.env.KINGSMEN_E2E_CANDIDATE_A_ID ?? '').trim();
const candidateBId = (process.env.KINGSMEN_E2E_CANDIDATE_B_ID ?? '').trim();
const tokenA = process.env.KINGSMEN_E2E_CANDIDATE_A_TOKEN ?? '';
const tokenB = process.env.KINGSMEN_E2E_CANDIDATE_B_TOKEN ?? '';
if (process.env.CANDIDATE_ACCOUNTS_READY !== 'true' ||
    !candidateAId || !candidateBId ||
    candidateAId === candidateBId || !tokenA || !tokenB || tokenA === tokenB) {
  emitBlocked('PENDING_ACCOUNTS', 'Document Vault E2E is blocked until two distinct authorised staging candidate identities and secure session tokens are configured. No network request was sent.');
}

const base = process.env.KINGSMEN_STAGING_BASE_URL;
const supabaseUrlRaw = process.env.KINGSMEN_VAULT_SUPABASE_URL || process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!base || !supabaseUrlRaw || !serviceRoleKey) {
  emitBlocked('BLOCKED_CONFIGURATION_MISSING', 'Set the staging URL, Supabase URL and service-role secret through secure environment settings. No network request was sent.');
}

let stagingOrigin;
let supabaseOrigin;
try {
  stagingOrigin = new URL(base);
  supabaseOrigin = new URL(supabaseUrlRaw);
} catch {
  emitBlocked('BLOCKED_INVALID_URL', 'The staging or Supabase URL is invalid. No network request was sent.');
}
const localHosts = new Set(['localhost', '127.0.0.1']);
if ((stagingOrigin.protocol !== 'https:' && !localHosts.has(stagingOrigin.hostname)) ||
    (supabaseOrigin.protocol !== 'https:' && !localHosts.has(supabaseOrigin.hostname)) ||
    stagingOrigin.username || stagingOrigin.password || supabaseOrigin.username || supabaseOrigin.password) {
  emitBlocked('BLOCKED_INSECURE_URL', 'HTTPS is required except for localhost, and URL credentials are prohibited. No network request was sent.');
}
if (!localHosts.has(supabaseOrigin.hostname) && !supabaseOrigin.hostname.endsWith('.supabase.co')) {
  emitBlocked('BLOCKED_SUPABASE_HOST', 'The Supabase URL must use the configured Supabase project host. No network request was sent.');
}

const timeoutMs = Number(process.env.KINGSMEN_VAULT_E2E_TIMEOUT_MS || 20000);
if (!Number.isInteger(timeoutMs) || timeoutMs < 500 || timeoutMs > 120000) {
  emitBlocked('BLOCKED_INVALID_TIMEOUT', 'KINGSMEN_VAULT_E2E_TIMEOUT_MS must be an integer between 500 and 120000. No network request was sent.');
}

const pdf = Buffer.from('%PDF-1.4\n% Kingsmen synthetic Document Vault E2E fixture\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'utf8');
const expectedSha256 = createHash('sha256').update(pdf).digest('hex');
const fixtureNonce = randomUUID();
const reportPath = resolve(process.env.KINGSMEN_VAULT_E2E_REPORT || 'reports/staging/document-vault-e2e-latest.json');
const timeout = () => AbortSignal.timeout(timeoutMs);

function addCheck(name, passed, evidence = {}) {
  checks.push({ name, passed: Boolean(passed), ...evidence });
  if (!passed) {
    const error = new Error('CHECK_FAILED:' + name);
    error.code = 'CHECK_FAILED';
    throw error;
  }
}

async function fetchWithTimeout(url, init = {}) {
  const target = new URL(url);
  if (target.origin !== stagingOrigin.origin && target.origin !== supabaseOrigin.origin) {
    throw new Error('UNTRUSTED_URL_ORIGIN');
  }
  if (target.protocol !== 'https:' && !localHosts.has(target.hostname)) {
    throw new Error('UNTRUSTED_URL_PROTOCOL');
  }
  return fetch(target, { ...init, redirect: 'manual', signal: timeout() });
}

async function postVault(path, token, body) {
  const response = await fetchWithTimeout(new URL(path, stagingOrigin), {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      accept: 'application/json'
    },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => null);
  return { response, payload };
}

function signedStorageUrl(value, token) {
  const url = new URL(value, supabaseOrigin);
  if (url.origin !== supabaseOrigin.origin || (url.protocol !== 'https:' && !localHosts.has(url.hostname))) {
    throw new Error('UNTRUSTED_SIGNED_URL_ORIGIN');
  }
  if (token && !url.searchParams.has('token')) url.searchParams.set('token', token);
  return url.toString();
}

async function writeReport(status, extra = {}) {
  const report = {
    ...reportBase,
    status,
    passed: status === 'DOCUMENT_VAULT_E2E_PASSED',
    targetOrigin: stagingOrigin.origin,
    supabaseProjectHost: supabaseOrigin.hostname,
    candidateAccountsDistinct: candidateAId !== candidateBId,
    candidateSessionTokensDistinct: tokenA !== tokenB,
    fixtureSha256Expected: expectedSha256,
    fixtureSha256Actual: extra.fixtureSha256Actual ?? null,
    checks,
    ...extra,
    generatedAt: new Date().toISOString()
  };
  // Guard against accidental leakage of tokens, candidate IDs, document IDs or signed capabilities.
  const output = JSON.stringify(report, null, 2);
  if (output.includes(tokenA) || output.includes(tokenB) ||
      output.includes(candidateAId) || output.includes(candidateBId) ||
      output.includes('signedUploadUrl') || output.includes('signedReadUrl')) {
    throw new Error('REDACTION_GUARD_FAILED');
  }
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, output + '\n', { mode: 0o600 });
  console.log(output);
}

let uploadStatus = null;
let uploadPutStatus = null;
let finalizeStatus = null;
let readUrlStatus = null;
let downloadStatus = null;
let expiredStatus = null;
let crossAccountStatus = null;
let auditEventCount = null;
let fixtureSha256Actual = null;
let documentIdForAudit = null;

try {
  const upload = await postVault('/api/candidate/documents/upload-url', tokenA, {
    documentTypeCode: 'OTHER',
    filename: 'kingsmen-vault-e2e-fixture-' + fixtureNonce + '.pdf',
    mimeType: 'application/pdf',
    sizeBytes: pdf.length,
    evidencePurpose: 'STAGING_E2E_SYNTHETIC_FIXTURE'
  });
  uploadStatus = upload.response.status;
  const doc = upload.payload?.document;
  const uploadUrlValue = upload.payload?.signedUploadUrl ?? upload.payload?.signed_upload_url;
  const uploadToken = upload.payload?.signedUploadToken ?? upload.payload?.upload_token;
  addCheck('owner_upload_capability_created', uploadStatus === 201 && typeof doc?.id === 'string' && typeof uploadUrlValue === 'string' && typeof uploadToken === 'string', {
    expectedStatus: 201, actualStatus: uploadStatus, responseOk: upload.payload?.ok === true
  });
  documentIdForAudit = doc.id;

  const signedUploadUrl = signedStorageUrl(uploadUrlValue, uploadToken);
  const uploadResponse = await fetchWithTimeout(signedUploadUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/pdf', 'x-upsert': 'false' },
    body: pdf
  });
  uploadPutStatus = uploadResponse.status;
  try { await uploadResponse.body?.cancel(); } catch {}
  addCheck('synthetic_pdf_uploaded', uploadPutStatus >= 200 && uploadPutStatus < 300, {
    expectedStatusFamily: '2xx', actualStatus: uploadPutStatus, fixtureBytes: pdf.length
  });

  const finalize = await postVault('/api/candidate/documents/finalize', tokenA, { documentId: doc.id });
  finalizeStatus = finalize.response.status;
  const finalizeHash = finalize.payload?.sha256_hex ?? finalize.payload?.document?.sha256_hex ?? null;
  addCheck('upload_finalized_and_sha256_matches', finalizeStatus === 200 && finalizeHash === expectedSha256, {
    expectedStatus: 200, actualStatus: finalizeStatus,
    expectedSha256, actualSha256: typeof finalizeHash === 'string' ? finalizeHash : null
  });

  const read = await postVault('/api/candidate/documents/read-url', tokenA, { documentId: doc.id });
  readUrlStatus = read.response.status;
  const signedReadUrlValue = read.payload?.signedReadUrl ?? read.payload?.signed_download_url;
  const ttl = Number(read.payload?.expiresInSeconds ?? read.payload?.expires_in_seconds);
  addCheck('owner_read_url_issued_after_audit', readUrlStatus === 200 && typeof signedReadUrlValue === 'string' && Number.isInteger(ttl) && ttl > 0 && ttl <= 300, {
    expectedStatus: 200, actualStatus: readUrlStatus,
    ttlSeconds: Number.isInteger(ttl) ? ttl : null
  });

  const auditUrl = new URL('/rest/v1/candidate_private_document_events', supabaseOrigin);
  auditUrl.searchParams.set('select', 'document_id,event_type,created_at');
  auditUrl.searchParams.set('document_id', 'eq.' + doc.id);
  auditUrl.searchParams.set('event_type', 'eq.READ_LINK_ISSUED');
  const auditResponse = await fetchWithTimeout(auditUrl.toString(), {
    method: 'GET',
    headers: {
      apikey: serviceRoleKey,
      authorization: 'Bearer ' + serviceRoleKey,
      accept: 'application/json'
    }
  });
  const auditRows = await auditResponse.json().catch(() => null);
  auditEventCount = Array.isArray(auditRows) ? auditRows.length : 0;
  addCheck('read_link_audit_event_present', auditResponse.status === 200 && auditEventCount >= 1, {
    expectedStatus: 200, actualStatus: auditResponse.status,
    matchingAuditEvents: auditEventCount, eventType: 'READ_LINK_ISSUED'
  });

  const signedReadUrl = signedStorageUrl(signedReadUrlValue);
  const download = await fetchWithTimeout(signedReadUrl, { method: 'GET' });
  downloadStatus = download.status;
  const downloaded = Buffer.from(await download.arrayBuffer());
  fixtureSha256Actual = createHash('sha256').update(downloaded).digest('hex');
  addCheck('signed_download_sha256_matches', downloadStatus === 200 && fixtureSha256Actual === expectedSha256, {
    expectedStatus: 200, actualStatus: downloadStatus,
    expectedSha256, actualSha256: fixtureSha256Actual
  });

  // Candidate B deliberately attempts to read A's document through the application API.
  // The implementation returns 404 to avoid confirming another candidate's document existence.
  const cross = await postVault('/api/candidate/documents/read-url', tokenB, { documentId: doc.id });
  crossAccountStatus = cross.response.status;
  addCheck('cross_account_read_denied', crossAccountStatus === 403 || crossAccountStatus === 404, {
    expectedStatus: [403, 404], actualStatus: crossAccountStatus,
    policy: 'foreign document is denied; 404 is accepted to resist resource enumeration'
  });
  if (crossAccountStatus === 200) {
    throw new Error('CROSS_ACCOUNT_DOCUMENT_READ_ALLOWED');
  }

  await new Promise((resolveSleep) => setTimeout(resolveSleep, (ttl + 2) * 1000));
  const expired = await fetchWithTimeout(signedReadUrl, { method: 'GET' });
  expiredStatus = expired.status;
  try { await expired.body?.cancel(); } catch {}
  addCheck('signed_read_url_expires', expiredStatus >= 400 && expiredStatus < 500, {
    expectedStatusFamily: '4xx', actualStatus: expiredStatus,
    ttlSeconds: ttl
  });

  await writeReport('DOCUMENT_VAULT_E2E_PASSED', {
    uploadStatus, uploadPutStatus, finalizeStatus, readUrlStatus, downloadStatus,
    expiredStatus, crossAccountStatus, auditEventCount, fixtureSha256Actual
  });
} catch (error) {
  const failureCode = error instanceof Error && error.message.startsWith('CHECK_FAILED:')
    ? error.message.slice('CHECK_FAILED:'.length)
    : error instanceof Error && /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'UNEXPECTED_E2E_FAILURE';
  await writeReport('DOCUMENT_VAULT_E2E_FAILED', {
    failureCode, uploadStatus, uploadPutStatus, finalizeStatus, readUrlStatus,
    downloadStatus, expiredStatus, crossAccountStatus, auditEventCount, fixtureSha256Actual
  });
  process.exitCode = 1;
}

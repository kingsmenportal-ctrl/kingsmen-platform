#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { evaluateMainBranchProtection } from './main-branch-protection-policy.mjs';

const repository = process.env.GITHUB_REPOSITORY;
const token = process.env.KINGSMEN_GITHUB_ADMIN_READ_TOKEN;
const apiUrl = process.env.GITHUB_API_URL ?? 'https://api.github.com';
const rulesetName = 'main-branch-protection';
const branch = 'main';
const outputPath = 'reports/repo/main-branch-protection-apply-latest.json';
const checkedAt = new Date().toISOString();

async function writeReport(report) {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
}

async function finish(status, checks, details = {}) {
  const base = {
    schema: 'kingsmen.branch-protection-evidence.v2',
    evidenceType: 'read_only_repository_ruleset_verification',
    status,
    repository: repository ?? null,
    branch,
    rulesetName,
    checkedAt,
    protectionActive: details.enforcement === 'active',
    source: 'GitHub repository rulesets REST API',
    httpStatus: details.httpStatus ?? null,
    rulesetId: details.rulesetId ?? null,
    enforcement: details.enforcement ?? null,
    target: details.target ?? null,
    checks,
    reviewed: false,
    redacted: true,
    note: 'Read-only verification of the active main branch ruleset. This workflow does not create, modify, bypass, or remove repository protection.'
  };
  const report = {
    ...base,
    sha256: createHash('sha256').update(JSON.stringify(base)).digest('hex')
  };
  await writeReport(report);
  return report;
}

function blockedChecks(reason) {
  return {
    rulesetActive: false,
    rulesetTargetsMain: false,
    requiredStatusChecksEnabled: false,
    requiredTestAndBuild: false,
    requiredValidate: false,
    strictStatusChecksEnabled: false,
    pullRequestReviewRequired: false,
    forcePushDisabled: false,
    branchDeletionDisabled: false,
    bypassActorsDisabled: false,
    requiredApprovingReviewCount: 0,
    requiredStatusCheckNames: [],
    bypassActorCount: null,
    failure: reason
  };
}

async function api(path) {
  return fetch(`${apiUrl}/repos/${repository}${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28'
    }
  });
}

if (!repository || !token || !token.trim()) {
  const report = await finish(
    'BLOCKED_MISSING_GITHUB_CONTEXT_OR_TOKEN',
    blockedChecks('GITHUB_REPOSITORY and the owner-managed KINGSMEN_GITHUB_ADMIN_READ_TOKEN are required.')
  );
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

let listResponse;
try {
  listResponse = await api('/rulesets?includes_parents=true');
} catch {
  const report = await finish('BLOCKED_GITHUB_API_UNREACHABLE', blockedChecks('GitHub repository ruleset API request failed.'));
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

if (!listResponse.ok) {
  const status = listResponse.status === 401 || listResponse.status === 403
    ? 'UNVERIFIED_PERMISSION_DENIED'
    : 'BLOCKED_GITHUB_API_ERROR';
  const report = await finish(status, blockedChecks('The workflow token could not read repository rulesets. The owner-managed token has the repository Administration: read permission.'), {
    httpStatus: listResponse.status
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

const rulesets = await listResponse.json();
const candidate = Array.isArray(rulesets)
  ? rulesets.find((item) => item?.name === rulesetName && item?.target === 'branch')
  : null;

if (!candidate?.id) {
  const report = await finish(
    'BLOCKED_MAIN_RULESET_NOT_FOUND',
    blockedChecks('The active main-branch ruleset was not returned by the repository rulesets API.'),
    { httpStatus: listResponse.status }
  );
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

let detailResponse;
try {
  detailResponse = await api(`/rulesets/${candidate.id}`);
} catch {
  const report = await finish('BLOCKED_GITHUB_API_UNREACHABLE', blockedChecks('GitHub ruleset detail request failed.'), {
    httpStatus: listResponse.status,
    rulesetId: candidate.id
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

if (!detailResponse.ok) {
  const status = detailResponse.status === 401 || detailResponse.status === 403
    ? 'UNVERIFIED_PERMISSION_DENIED'
    : 'BLOCKED_RULESET_DETAILS_UNAVAILABLE';
  const report = await finish(status, blockedChecks('The workflow token could not read the full main ruleset. The owner-managed token has the repository Administration: read permission.'), {
    httpStatus: detailResponse.status,
    rulesetId: candidate.id
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

const ruleset = await detailResponse.json();
const evaluation = evaluateMainBranchProtection(ruleset);
const report = await finish(
  evaluation.passed ? 'VERIFIED_ACTIVE_MAIN_BRANCH_RULESET' : 'BLOCKED_MAIN_BRANCH_RULESET_INCOMPLETE',
  evaluation.checks,
  {
    httpStatus: detailResponse.status,
    rulesetId: ruleset.id,
    enforcement: ruleset.enforcement,
    target: ruleset.target
  }
);
console.log(JSON.stringify(report, null, 2));
if (!evaluation.passed) process.exitCode = 1;

#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';

const path = 'scripts/ci/capture-main-branch-protection.mjs';
const source = existsSync(path) ? readFileSync(path, 'utf8') : '';
const policyPath = 'scripts/ci/main-branch-protection-policy.mjs';
const policy = existsSync(policyPath) ? readFileSync(policyPath, 'utf8') : '';
const testPath = 'scripts/ci/test-main-branch-protection-policy.mjs';
const test = existsSync(testPath) ? readFileSync(testPath, 'utf8') : '';
const workflowPath = '.github/workflows/kingsmen-branch-protection-evidence.yml';
const workflow = existsSync(workflowPath) ? readFileSync(workflowPath, 'utf8') : '';

const required = [
  'read_only_repository_ruleset_verification',
  '/rulesets?includes_parents=true',
  '/rulesets/',
  "rulesetName = 'main-branch-protection'",
  'evaluateMainBranchProtection',
  'requiredStatusChecksEnabled',
  'requiredTestAndBuild',
  'requiredValidate',
  'strictStatusChecksEnabled',
  'pullRequestReviewRequired',
  'forcePushDisabled',
  'branchDeletionDisabled',
  'bypassActorsDisabled',
  'UNVERIFIED_PERMISSION_DENIED',
  'BLOCKED_MAIN_RULESET_NOT_FOUND',
  'owner-managed token has the repository Administration: read permission',
  'reviewed: false',
  'redacted: true',
  'sha256',
  'does not create, modify, bypass, or remove repository protection'
];

const policyRequirements = [
  'rulesetActive',
  'rulesetTargetsMain',
  'requiredStatusChecksEnabled',
  'requiredTestAndBuild',
  'requiredValidate',
  'strictStatusChecksEnabled',
  'pullRequestReviewRequired',
  'forcePushDisabled',
  'branchDeletionDisabled',
  'bypassActorsDisabled'
];
const testRequirements = [
  'active main ruleset with CI and review gates should pass',
  'missing_test_and_build',
  'missing_validate',
  'non_strict_checks',
  'missing_review_gate',
  'force_push_allowed',
  'branch_deletion_allowed',
  'bypass_actor_present',
  'missing ruleset response must block'
];

const workflowRequirements = [
  ['workflow does not execute on pull-request code', !workflow.includes('pull_request:')],
  ['workflow runs on pushes to main', workflow.includes('push:') && workflow.includes('branches: [main]')],
  ['manual workflow dispatch remains available', workflow.includes('workflow_dispatch:')],
  ['workflow does not request unsupported GITHUB_TOKEN administration permission', workflow.includes('permissions:\n  contents: read') && !workflow.includes('administration: read')],
  ['workflow injects the owner-managed admin-read token', workflow.includes('KINGSMEN_GITHUB_ADMIN_READ_TOKEN: ${{ secrets.KINGSMEN_GITHUB_ADMIN_READ_TOKEN }}')],
  ['workflow does not expose the built-in token to the capture script', !workflow.includes('GITHUB_TOKEN: ${{ github.token }}')],
  ['workflow keeps the dedicated token out of pull-request runs', !workflow.includes('pull_request:') && workflow.includes('KINGSMEN_GITHUB_ADMIN_READ_TOKEN')],
  ['workflow invokes the read-only evidence capture script', workflow.includes('run: node scripts/ci/capture-main-branch-protection.mjs')],
  ['evidence artifact is attempted when verification blocks', workflow.includes('if: always()')],
  ['capture script does not issue protection write requests', !['PUT', 'POST', 'PATCH', 'DELETE'].some((method) => source.includes(`method: '${method}'`) || source.includes(`method: "${method}"`))]
];

const failures = [
  ...required.filter((token) => !source.includes(token)).map((token) => `capture_script_missing:${token}`),
  ...policyRequirements.filter((token) => !policy.includes(token)).map((token) => `policy_missing:${token}`),
  ...testRequirements.filter((token) => !test.includes(token)).map((token) => `policy_test_missing:${token}`),
  ...workflowRequirements.filter(([, passed]) => !passed).map(([name]) => name)
];

const report = {
  schema: 'kingsmen.validation-report.v1',
  module: 'Main Branch Protection Evidence Capture',
  status: failures.length ? 'BRANCH_PROTECTION_CAPTURE_SOURCE_FAILED' : 'BRANCH_PROTECTION_CAPTURE_SOURCE_VALIDATED',
  passed: failures.length === 0,
  assertions: required.length + policyRequirements.length + testRequirements.length + workflowRequirements.length,
  failures
};
console.log(JSON.stringify(report, null, 2));
if (failures.length) process.exitCode = 1;

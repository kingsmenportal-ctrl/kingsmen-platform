#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const migration = read('db/migrations/0121_security_definer_and_high_risk_grants_hardening_2026_12_25.sql');
const rollback = read('db/rollback/0121_security_definer_and_high_risk_grants_hardening_rollback_2026_12_25.sql');
const audit = read('docs/security/rls-and-security-definer-audit.md');

const tables = [
  'candidates', 'candidate_profiles', 'applications', 'candidate_auth_identity_links',
  'candidate_applications', 'candidate_master_application_targets', 'candidate_opportunity_matches',
  'candidate_application_events', 'candidate_application_submission_jobs', 'candidate_application_evidence',
  'candidate_outcomes', 'command_log', 'approval_requests', 'workflow_runs', 'idempotency_keys',
  'evidence_ledger', 'audit_events', 'candidate_messages', 'candidate_identity_review_audit',
  'candidate_identity_review_requests', 'candidate_private_document_reviews',
  'candidate_private_documents', 'candidate_private_document_events', 'cao_choice_items',
  'finance_orders', 'finance_invoices', 'finance_payments', 'finance_ledger_entries',
  'payfast_payment_intents', 'payfast_itn_receipts', 'payment_evidence_ledger'
];
const functions = [
  'kingsmen_security.current_authenticated_candidate_id()',
  'kingsmen_security.current_candidate_id()',
  'private.current_verified_candidate_id()',
  'public.get_candidate_cao_choices(uuid)',
  'public.list_candidate_cao_parents()',
  'public.prepare_candidate_application_from_master_target(text)',
  'public.prepare_candidate_manual_portal_submission(uuid)',
  'public.record_candidate_application_outcome(uuid, text, text, text, text, text)',
  'public.save_candidate_cao_choices(uuid, jsonb)'
];

for (const table of tables) {
  assert.ok(migration.includes('public.' + table), `migration must explicitly inventory ${table}`);
  assert.ok(audit.includes('`' + table + '`'), `audit must document ${table}`);
}
for (const fn of functions) {
  assert.ok(migration.includes('alter function ' + fn + ' set search_path ='), `migration must set path for ${fn}`);
  const functionName = fn.slice(0, fn.indexOf('('));
  assert.ok(audit.includes('`' + functionName + '('),
    `audit must document ${functionName}`);
}
assert.ok(migration.includes('TABLE_GRANT') && migration.includes('FUNCTION_GRANT') && migration.includes('FUNCTION_PATH') &&
  migration.includes(`when setting = 'search_path=""' then '__EMPTY__'`),
  'migration must save exact pre-change ACLs and distinguish explicitly empty search_path');
assert.ok(migration.includes('revoke all privileges on table') && migration.includes('from public, anon, authenticated'),
  'migration must revoke inherited PUBLIC and explicit anon/auth grants');
assert.ok(migration.includes('grant select, insert, update on table public.candidate_master_application_targets to authenticated'),
  'planning target CRUD must be least-privilege and still usable with RLS');
assert.ok(migration.includes('revoke all privileges on function') && migration.includes('to authenticated, service_role'),
  'function ACLs must be explicit and backend execution preserved');
assert.ok(migration.includes('enable row level security') && migration.includes('revoke all privileges on table private.kingsmen_security_hardening_snapshot_0121'),
  'ACL snapshot must be private and ungranted');
assert.ok(rollback.includes('Rollback blocked: 0121 ACL/search_path snapshot is missing') &&
  rollback.includes('TABLE_GRANT') && rollback.includes('FUNCTION_GRANT') &&
  rollback.includes('ALTER FUNCTION %s SET search_path TO') &&
  rollback.includes("elsif item.search_path_value = '__EMPTY__'") &&
  rollback.includes('ALTER FUNCTION %s SET search_path = %L') &&
  rollback.includes('drop table private.kingsmen_security_hardening_snapshot_0121'),
  'rollback must require and restore ACLs, unset and explicitly empty paths, then remove snapshot table');
assert.ok(audit.includes('no grant, RLS policy, function, or production change was applied for this audit') &&
  (audit.includes('A reads A') || audit.includes('A sees only A') || audit.includes('A cannot read B')) &&
  audit.includes('Vault') && audit.includes('HOLD'),
  'audit must retain current state, exact isolation proofs and HOLD semantics');

console.log(JSON.stringify({
  schema: 'kingsmen.security-definer-hardening-contract.v1',
  status: 'PASSED',
  passed: true,
  assertionCount: tables.length * 2 + functions.length + 7,
  tablesCovered: tables.length,
  functionsCovered: functions.length,
  liveDatabaseMutated: false,
  liveIsolationProven: false,
  note: 'Static contract only; migration is prepared, not applied. Live isolation remains open.'
}, null, 2));

import assert from 'node:assert/strict';
import { evaluateMainBranchProtection } from './main-branch-protection-policy.mjs';

function completeRuleset() {
  return {
    id: 26323884,
    name: 'main-branch-protection',
    target: 'branch',
    enforcement: 'active',
    conditions: { ref_name: { include: ['refs/heads/main'], exclude: [] } },
    current_user_can_bypass: 'never',
    bypass_actors: [],
    rules: [
      {
        type: 'required_status_checks',
        parameters: {
          strict_required_status_checks_policy: true,
          required_status_checks: [
            { context: 'test-and-build', integration_id: 15368 },
            { context: 'validate', integration_id: 15368 }
          ]
        }
      },
      { type: 'pull_request', parameters: { required_approving_review_count: 1 } },
      { type: 'deletion' },
      { type: 'non_fast_forward' }
    ]
  };
}

const complete = evaluateMainBranchProtection(completeRuleset());
assert.equal(complete.passed, true, 'active main ruleset with CI and review gates should pass');
assert.deepEqual(complete.checks.requiredStatusCheckNames, ['test-and-build', 'validate']);
assert.equal(complete.checks.requiredApprovingReviewCount, 1);

const failures = [
  ['inactive_ruleset', (value) => { value.enforcement = 'disabled'; }],
  ['wrong_target_branch', (value) => { value.conditions.ref_name.include = ['refs/heads/release']; }],
  ['missing_required_status_checks', (value) => { value.rules = value.rules.filter((rule) => rule.type !== 'required_status_checks'); }],
  ['missing_test_and_build', (value) => { value.rules[0].parameters.required_status_checks = [{ context: 'validate' }]; }],
  ['missing_validate', (value) => { value.rules[0].parameters.required_status_checks = [{ context: 'test-and-build' }]; }],
  ['non_strict_checks', (value) => { value.rules[0].parameters.strict_required_status_checks_policy = false; }],
  ['missing_review_gate', (value) => { value.rules = value.rules.filter((rule) => rule.type !== 'pull_request'); }],
  ['force_push_allowed', (value) => { value.rules = value.rules.filter((rule) => rule.type !== 'non_fast_forward'); }],
  ['branch_deletion_allowed', (value) => { value.rules = value.rules.filter((rule) => rule.type !== 'deletion'); }],
  ['bypass_actor_present', (value) => { value.bypass_actors = [{ actor_id: 1, bypass_mode: 'always' }]; }],
  ['current_user_can_bypass', (value) => { value.current_user_can_bypass = 'always'; }]
];

for (const [name, mutate] of failures) {
  const ruleset = structuredClone(completeRuleset());
  mutate(ruleset);
  const result = evaluateMainBranchProtection(ruleset);
  assert.equal(result.passed, false, `missing or weakened ${name} requirement must block`);
}

const unavailable = evaluateMainBranchProtection(null);
assert.equal(unavailable.passed, false, 'missing ruleset response must block');

console.log(JSON.stringify({
  status: 'MAIN_BRANCH_PROTECTION_POLICY_TESTS_PASSED',
  passedConfiguration: true,
  negativeCases: failures.length,
  unavailableResponseBlocked: true
}, null, 2));

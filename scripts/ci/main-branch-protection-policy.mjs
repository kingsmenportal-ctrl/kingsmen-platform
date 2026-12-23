const REQUIRED_CHECKS = ['test-and-build', 'validate'];

function rulesetRule(ruleset, type) {
  return (Array.isArray(ruleset?.rules) ? ruleset.rules : []).find((rule) => rule?.type === type) ?? null;
}

export function evaluateMainBranchProtection(ruleset) {
  const conditions = ruleset?.conditions?.ref_name ?? {};
  const includedRefs = Array.isArray(conditions.include) ? conditions.include : [];
  const excludedRefs = Array.isArray(conditions.exclude) ? conditions.exclude : [];
  const statusRule = rulesetRule(ruleset, 'required_status_checks');
  const statusParameters = statusRule?.parameters ?? {};
  const configuredChecks = Array.isArray(statusParameters.required_status_checks)
    ? statusParameters.required_status_checks
    : [];
  const configuredNames = [...new Set(configuredChecks
    .map((check) => check?.context)
    .filter((context) => typeof context === 'string' && context.length > 0))];
  const pullRequestRule = rulesetRule(ruleset, 'pull_request');
  const requiredApprovingReviewCount = Number.isInteger(pullRequestRule?.parameters?.required_approving_review_count)
    ? pullRequestRule.parameters.required_approving_review_count
    : 0;
  const bypassActors = Array.isArray(ruleset?.bypass_actors) ? ruleset.bypass_actors : [];
  const checks = {
    rulesetActive: ruleset?.enforcement === 'active',
    rulesetTargetsMain: ruleset?.target === 'branch'
      && includedRefs.includes('refs/heads/main')
      && !excludedRefs.includes('refs/heads/main'),
    requiredStatusChecksEnabled: configuredNames.length > 0,
    requiredTestAndBuild: configuredNames.includes('test-and-build'),
    requiredValidate: configuredNames.includes('validate'),
    strictStatusChecksEnabled: statusParameters.strict_required_status_checks_policy === true,
    pullRequestReviewRequired: requiredApprovingReviewCount >= 1,
    forcePushDisabled: Boolean(rulesetRule(ruleset, 'non_fast_forward')),
    branchDeletionDisabled: Boolean(rulesetRule(ruleset, 'deletion')),
    bypassActorsDisabled: bypassActors.length === 0
      && ruleset?.current_user_can_bypass === 'never',
    requiredApprovingReviewCount,
    requiredStatusCheckNames: configuredNames,
    bypassActorCount: bypassActors.length
  };

  const required = [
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
  return { passed: required.every((name) => checks[name] === true), checks };
}

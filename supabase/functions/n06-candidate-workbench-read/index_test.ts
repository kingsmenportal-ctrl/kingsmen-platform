import {
  currentRow,
  readBoundedBody,
  safeHttpsUrl,
  validFreshObservation,
  handleN06CandidateWorkbenchRead
} from "./index.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function assertRejects(action: () => Promise<unknown>, predicate: (error: unknown) => boolean, message: string) {
  try {
    await action();
  } catch (error) {
    assert(predicate(error), message + ": rejected with an unexpected error");
    return;
  }
  throw new Error(message + ": expected rejection");
}

let integrationTestTail: Promise<void> = Promise.resolve();
async function runIntegrationSerially(action: () => Promise<void>): Promise<void> {
  let release!: () => void;
  const previous = integrationTestTail;
  integrationTestTail = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    await action();
  } finally {
    release();
  }
}

Deno.test("bounded request body accepts valid JSON inside the byte cap", async () => {
  const request = new Request("https://example.test/readiness", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "readiness" })
  });
  const body = await readBoundedBody(request) as { action?: string };
  assert(body.action === "readiness", "bounded JSON should be parsed");
});

Deno.test("bounded request body rejects over-limit bytes", async () => {
  const request = new Request("https://example.test/readiness", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new Uint8Array(8 * 1024 + 1)
  });
  await assertRejects(
    () => readBoundedBody(request),
    (error) => error instanceof RangeError && error.message === "BODY_TOO_LARGE",
    "oversized body should be rejected"
  );
});

Deno.test("bounded request body rejects malformed UTF-8", async () => {
  const request = new Request("https://example.test/readiness", {
    method: "POST",
    body: new Uint8Array([0xc3, 0x28])
  });
  await assertRejects(
    () => readBoundedBody(request),
    (error) => error instanceof TypeError,
    "malformed UTF-8 must not be silently replaced"
  );
});

Deno.test("only HTTPS URLs without embedded credentials are retained", () => {
  assert(safeHttpsUrl("https://official.example.za/apply") === "https://official.example.za/apply", "valid HTTPS URL should pass");
  assert(safeHttpsUrl("http://official.example.za/apply") === null, "HTTP URL should be rejected");
  assert(safeHttpsUrl("https://user:password@official.example.za/apply") === null, "credential-bearing URL should be rejected");
  assert(safeHttpsUrl("not a url") === null, "malformed URL should be rejected");
});

Deno.test("freshness policy requires verified official observations and nonempty evidence", () => {
  const now = new Date("2026-11-29T12:00:00.000Z");
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const valid = {
    observation_status: "VERIFIED",
    source_confidence: "OFFICIAL_VERIFIED",
    observed_at: new Date(now.getTime() - 60_000).toISOString(),
    last_checked_at: new Date(now.getTime() - 30_000).toISOString(),
    stale_after: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    valid_until: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
    evidence_refs: ["sha256:fixture-evidence"]
  };
  assert(validFreshObservation(valid, now, cutoff), "fresh official observation should pass");
  assert(!validFreshObservation({ ...valid, observation_status: "PENDING" }, now, cutoff), "pending observation should fail");
  assert(!validFreshObservation({ ...valid, source_confidence: "THIRD_PARTY" }, now, cutoff), "non-official observation should fail");
  assert(!validFreshObservation({ ...valid, evidence_refs: [] }, now, cutoff), "observation without evidence should fail");
  assert(!validFreshObservation({ ...valid, evidence_refs: ["", "  "] }, now, cutoff), "blank evidence references should fail");
  assert(!validFreshObservation({ ...valid, valid_until: "" }, now, cutoff), "malformed source expiry should fail");
  assert(!validFreshObservation({ ...valid, observed_at: new Date(now.getTime() + 60_000).toISOString() }, now, cutoff), "observation after last check must fail");
  assert(!validFreshObservation({ ...valid, last_checked_at: new Date(now.getTime() + 60_000).toISOString() }, now, cutoff), "future check must fail");
  assert(!validFreshObservation({ ...valid, last_checked_at: new Date(now.getTime() - 25 * 60 * 60 * 1000).toISOString() }, now, cutoff), "stale check must fail");
  assert(!validFreshObservation({ ...valid, stale_after: new Date(now.getTime() - 1).toISOString() }, now, cutoff), "expired freshness window must fail");
  assert(!validFreshObservation({ ...valid, valid_until: new Date(now.getTime() - 1).toISOString() }, now, cutoff), "expired source must fail");
});

Deno.test("route row timestamps must be finite, current, and nonfuture", () => {
  const now = new Date();
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  assert(currentRow({ updated_at: new Date(now.getTime() - 1000).toISOString() }, cutoff), "recent row should pass");
  assert(!currentRow({ updated_at: new Date(now.getTime() - 25 * 60 * 60 * 1000).toISOString() }, cutoff), "stale row should fail");
  assert(!currentRow({ updated_at: new Date(now.getTime() + 60_000).toISOString() }, cutoff), "future row should fail");
  assert(!currentRow({ updated_at: "not-a-date" }, cutoff), "invalid timestamp should fail");
});


Deno.test("candidate workbench handler authenticates, scopes, and serves only fresh verified route records", () => runIntegrationSerially(async () => {
  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const candidateId = "7d943f48-9e22-4d56-8fd7-4f89c322a110";
  const providerId = "340e8400-e29b-41d4-a716-446655440000";
  const programmeId = "440e8400-e29b-41d4-a716-446655440000";
  const officialUrl = "https://official.example.za/apply";
  const now = new Date();
  const iso = (delta: number) => new Date(now.getTime() + delta).toISOString();

  const originalFetch = globalThis.fetch;
  const envNames = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const originalEnv = Object.fromEntries(envNames.map((name) => [name, Deno.env.get(name)]));
  for (const [name, value] of [
    ["SUPABASE_URL", "https://supabase.example.test"],
    ["SUPABASE_ANON_KEY", "ci-public-anon-key"],
    ["SUPABASE_SERVICE_ROLE_KEY", "ci-service-role-key-only-in-test"]
  ]) Deno.env.set(name, value);

  const candidateRow = { id: candidateId, is_active: true };
  const identityRow = {
    candidate_id: candidateId,
    link_status: "VERIFIED",
    verified_at: iso(-60_000),
    verified_by: "reviewer-test-id"
  };
  const sourceObservation = {
    id: "observation-1",
    source_url: officialUrl,
    observation_status: "VERIFIED",
    source_confidence: "OFFICIAL_VERIFIED",
    observed_at: iso(-120_000),
    last_checked_at: iso(-30_000),
    stale_after: iso(60 * 60 * 1000),
    valid_until: iso(2 * 60 * 60 * 1000),
    evidence_refs: ["sha256:fixture-official-evidence"]
  };
  const programme = {
    id: programmeId,
    provider_id: providerId,
    programme_key: "route-fixture-01",
    programme_name: "Fixture verified programme",
    route_type: "UNIVERSITY",
    province: "Gauteng",
    delivery_mode: "CONTACT",
    application_method: "DIRECT_PORTAL",
    source_url: officialUrl,
    source_confidence_band: "A",
    route_status: "VERIFIED",
    availability_status: "OPEN",
    eligibility_summary: "Fixture summary backed by source evidence.",
    updated_at: iso(-1_000)
  };
  const provider = {
    id: providerId,
    provider_name: "Fixture Official Provider",
    provider_type: "UNIVERSITY",
    province: "Gauteng",
    default_confidence_band: "A",
    verification_status: "VERIFIED",
    public_safe: true,
    private_provider_requires_accreditation_check: false,
    updated_at: iso(-1_000)
  };

  let routeQueries = 0;
  let candidateScopedQueries = 0;
  let serviceKeyForwarded = false;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const pathName = url.pathname;
    const headers = new Headers(init?.headers);
    if (headers.get("apikey") === "ci-service-role-key-only-in-test") serviceKeyForwarded = true;

    const json = (value: unknown, status = 200, contentType = "application/json") =>
      new Response(JSON.stringify(value), { status, headers: { "content-type": contentType } });

    if (pathName.endsWith("/auth/v1/user")) {
      assert(headers.get("authorization") === "Bearer fixture-candidate-token", "Auth endpoint must receive the session token");
      return json({ id: userId, aud: "authenticated", role: "authenticated" });
    }
    if (pathName.endsWith("/rest/v1/candidate_auth_identity_links")) return json(identityRow);
    if (pathName.endsWith("/rest/v1/candidates")) return json(candidateRow);

    const table = pathName.split("/").pop() ?? "";
    if (["application_workbench_items", "route_readiness_snapshots", "cao_choice_items", "nsfas_support_cases", "map_manual_packages"].includes(table)) {
      routeQueries++;
      assert(url.searchParams.get("candidate_id") === "eq." + candidateId, table + " query must be scoped to the verified candidate");
      candidateScopedQueries++;
    }

    switch (table) {
      case "route_programmes": routeQueries++; return json([programme]);
      case "external_source_observations": routeQueries++; return json([sourceObservation]);
      case "route_providers": routeQueries++; return json([provider]);
      case "route_requirements":
        return json([{
          programme_id: programmeId, requirement_type: "DOCUMENT", requirement_text: "Certified identity document",
          document_type: "IDENTITY", source_url: officialUrl, source_confidence_band: "A",
          verification_status: "VERIFIED", updated_at: iso(-1_000)
        }]);
      case "route_deadlines":
        return json([{
          programme_id: programmeId, deadline_type: "APPLICATION_CLOSE", deadline_date: "2027-01-31",
          deadline_text: "Applications close 31 January 2027", source_url: officialUrl,
          source_confidence_band: "A", verification_status: "VERIFIED", updated_at: iso(-1_000)
        }]);
      case "route_fees":
        return json([{
          programme_id: programmeId, fee_type: "APPLICATION_FEE", amount_cents: 29900, currency: "ZAR",
          fee_text: "R299 application fee", source_url: officialUrl, source_confidence_band: "A",
          verification_status: "VERIFIED", updated_at: iso(-1_000)
        }]);
      case "application_workbench_items":
        return json([{
          workbench_ref: "workbench-fixture-01", application_id: "application-fixture-01", programme_id: programmeId,
          workbench_status: "DRAFT", route_readiness_status: "READY", document_readiness_status: "IN_PROGRESS",
          source_confidence_band: "A", portal_health_status: "OPEN", map_fallback_required: false,
          priority_score: 10, next_action: "REVIEW_DOCUMENTS", updated_at: iso(-1_000)
        }]);
      case "route_readiness_snapshots":
        return json([{
          snapshot_ref: "readiness-fixture-01", application_id: "application-fixture-01", programme_id: programmeId,
          readiness_status: "READY", blockers: [], warnings: [], next_actions: ["Review documents"],
          summary: "Fixture readiness snapshot", created_at: iso(-1_000)
        }]);
      case "cao_choice_items":
        return json([{
          application_id: "cao-parent-fixture", cao_choice_ref: "cao-choice-fixture-01", choice_number: 1,
          institution_name: "Fixture University", programme_name: "Fixture programme", cao_programme_code: "FX01",
          source_url: officialUrl, source_confidence_band: "A", choice_status: "DRAFT", updated_at: iso(-1_000)
        }]);
      case "nsfas_support_cases":
        return json([{
          nsfas_case_ref: "nsfas-fixture-01", support_type: "APPLICATION_HELP", support_status: "DRAFT",
          mynfsas_status: "NOT_CHECKED", required_documents: ["Identity document"], next_action: "REVIEW",
          updated_at: iso(-1_000)
        }]);
      case "map_manual_packages":
        return json([{
          map_ref: "manual-fixture-01", application_id: "application-fixture-01", reason_code: "PORTAL_MANUAL",
          reason_summary: "Portal needs a manual review", manual_steps: ["Open official source"],
          required_documents: ["Identity document"], source_links: [officialUrl], package_status: "DRAFT",
          updated_at: iso(-1_000)
        }]);
      default:
        throw new Error("Unexpected upstream query in fixture: " + url.toString());
    }
  };

  try {
    const response = await handleN06CandidateWorkbenchRead(new Request("https://edge.example.test/read", {
      method: "POST",
      headers: { authorization: "Bearer fixture-candidate-token", "content-type": "application/json" },
      body: JSON.stringify({ action: "readiness" })
    }));
    assert(response.status === 200, "verified candidate should load the read model");
    const payload = await response.json() as Record<string, unknown>;
    assert(payload.ok === true, "response must be successful");
    assert(payload.productionReady === false, "production-ready must remain false");
    assert(serviceKeyForwarded, "server-side service role must be used for database reads");
    const programmes = payload.programmes as Array<Record<string, unknown>>;
    assert(programmes.length === 1, "only the fixture fresh route should be displayed");
    assert(programmes[0].sourceVerified === true && programmes[0].availability === "OPEN", "route must pass source gates");
    assert(candidateScopedQueries === 5, "all five candidate-owned table queries must be scoped to the verified identity");
    const safety = payload.safety as Record<string, unknown>;
    assert(safety.candidateIdentifierAcceptedFromRequest === false, "candidate identity must not come from request body");
    assert(safety.providerSubmissionSent === false && safety.paymentProcessed === false && safety.externalWritePerformed === false, "read-only safety boundary must be declared");
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of envNames) {
      const value = originalEnv[name];
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
}));

Deno.test("candidate workbench handler blocks unverified identity before querying candidate data", () => runIntegrationSerially(async () => {
  const originalFetch = globalThis.fetch;
  const envNames = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const originalEnv = Object.fromEntries(envNames.map((name) => [name, Deno.env.get(name)]));
  for (const [name, value] of [
    ["SUPABASE_URL", "https://supabase.example.test"],
    ["SUPABASE_ANON_KEY", "ci-public-anon-key"],
    ["SUPABASE_SERVICE_ROLE_KEY", "ci-service-role-key-only-in-test"]
  ]) Deno.env.set(name, value);

  const userId = "550e8400-e29b-41d4-a716-446655440000";
  const candidateId = "7d943f48-9e22-4d56-8fd7-4f89c322a110";
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push(url.pathname);
    const json = (value: unknown) => new Response(JSON.stringify(value), {
      status: 200, headers: { "content-type": "application/json" }
    });
    if (url.pathname.endsWith("/auth/v1/user")) return json({ id: userId });
    if (url.pathname.endsWith("/rest/v1/candidate_auth_identity_links")) {
      return json({ candidate_id: candidateId, link_status: "PENDING", verified_at: null, verified_by: null });
    }
    throw new Error("Unverified identity must not trigger candidate data reads: " + url.pathname + " " + String(init?.method));
  };

  try {
    const response = await handleN06CandidateWorkbenchRead(new Request("https://edge.example.test/read", {
      method: "POST",
      headers: { authorization: "Bearer fixture-candidate-token", "content-type": "application/json" },
      body: JSON.stringify({ action: "readiness" })
    }));
    assert(response.status === 403, "unverified identity must be forbidden");
    const body = await response.json() as { code?: string };
    assert(body.code === "CANDIDATE_IDENTITY_REVIEW_REQUIRED", "identity failure code should be explicit");
    assert(calls.every((pathName) => !pathName.endsWith("/rest/v1/route_programmes")), "route data must not be queried before identity review");
  } finally {
    globalThis.fetch = originalFetch;
    for (const name of envNames) {
      const value = originalEnv[name];
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
}));

Deno.test("candidate workbench handler rejects extra identity fields and oversized payloads before upstream access", () => runIntegrationSerially(async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error("no upstream access expected");
  };
  try {
    const extra = await handleN06CandidateWorkbenchRead(new Request("https://edge.example.test/read", {
      method: "POST",
      headers: { authorization: "Bearer fixture-candidate-token", "content-type": "application/json" },
      body: JSON.stringify({ action: "readiness", candidate_id: "attacker-selected-candidate" })
    }));
    assert(extra.status === 400, "client-supplied candidate ID should be rejected");
    const extraBody = await extra.json() as { code?: string };
    assert(extraBody.code === "REQUEST_ACTION_INVALID", "extra-field failure should be explicit");

    const oversized = await handleN06CandidateWorkbenchRead(new Request("https://edge.example.test/read", {
      method: "POST",
      headers: { authorization: "Bearer fixture-candidate-token", "content-type": "application/json" },
      body: new Uint8Array(8 * 1024 + 1)
    }));
    assert(oversized.status === 413, "oversized body should be rejected with 413");
    const oversizedBody = await oversized.json() as { code?: string };
    assert(oversizedBody.code === "REQUEST_BODY_TOO_LARGE", "oversized-body code should be explicit");
    assert(calls === 0, "invalid inputs must not result in upstream calls");
  } finally {
    globalThis.fetch = originalFetch;
  }
}));

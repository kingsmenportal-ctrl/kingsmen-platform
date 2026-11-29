import {
  currentRow,
  readBoundedBody,
  safeHttpsUrl,
  validFreshObservation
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

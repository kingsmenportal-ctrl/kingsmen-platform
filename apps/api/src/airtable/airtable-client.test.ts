import assert from "node:assert/strict";
import test from "node:test";
import { AirtableApiError, AirtableClient } from "./airtable-client";

const BASE_ID = `app${"A".repeat(14)}`;
const RECORD_ID = `rec${"B".repeat(14)}`;
const API_KEY = "server-test-credential";
const FIELDS = { "Backend State": "READY_FOR_REVIEW" };

function makeClient(fetchImpl: typeof fetch, options: { maxResponseBytes?: number; timeoutMs?: number } = {}) {
  return new AirtableClient({
    apiKey: API_KEY,
    baseIdByKey: { applications_hub: BASE_ID },
    fetchImpl,
    timeoutMs: options.timeoutMs ?? 2_000,
    maxResponseBytes: options.maxResponseBytes ?? 1024,
  });
}

function okCreate(id = RECORD_ID) {
  return new Response(JSON.stringify({ records: [{ id, fields: FIELDS }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("uses the fixed Airtable origin and an allowlisted destination and field map", async () => {
  let calledUrl = "";
  let init: RequestInit | undefined;
  const client = makeClient(async (input, options) => {
    calledUrl = String(input);
    init = options;
    return okCreate();
  });

  const result = await client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS });

  assert.equal(result.id, RECORD_ID);
  assert.deepEqual(result.fields, FIELDS);
  assert.equal(new URL(calledUrl).origin, "https://api.airtable.com");
  assert.match(calledUrl, /\/v0\/app[A-Za-z0-9]+\/Applications$/);
  assert.equal(init?.method, "POST");
  assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${API_KEY}`);
});

test("rejects arbitrary tables before network access", async () => {
  let called = false;
  const client = makeClient(async () => {
    called = true;
    return okCreate();
  });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Unapproved Table", { fields: FIELDS }),
    (error: unknown) => error instanceof AirtableApiError && error.code === "INVALID_DESTINATION",
  );
  assert.equal(called, false);
});

test("rejects fields outside the approved target mapping before network access", async () => {
  let called = false;
  const client = makeClient(async () => {
    called = true;
    return okCreate();
  });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", {
      fields: { "Backend State": "READY", "Service Role Key": "should-not-leave-server" },
    }),
    (error: unknown) => error instanceof AirtableApiError && error.code === "INVALID_PAYLOAD",
  );
  assert.equal(called, false);
});

test("rejects malformed and arbitrary record identifiers before network access", async () => {
  let called = false;
  const client = makeClient(async () => {
    called = true;
    return new Response(JSON.stringify({ id: RECORD_ID, fields: FIELDS }), { status: 200 });
  });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", {
      id: "../other-table",
      fields: FIELDS,
    }),
    (error: unknown) => error instanceof AirtableApiError && error.code === "INVALID_PAYLOAD",
  );
  assert.equal(called, false);
});

test("classifies rate limits and honors Retry-After without retrying in the client", async () => {
  let calls = 0;
  const client = makeClient(async () => {
    calls++;
    return new Response("ignored provider error body", {
      status: 429,
      headers: { "retry-after": "120" },
    });
  });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "RATE_LIMIT");
      assert.equal(error.httpStatus, 429);
      assert.equal(error.retryAfterMs, 120_000);
      assert.equal(error.retryable, true);
      assert.doesNotMatch(error.message, /ignored provider error body|credential/i);
      return true;
    },
  );
  assert.equal(calls, 1);
});

test("treats an ambiguous create failure as non-retryable until reconciliation", async () => {
  const client = makeClient(async () => {
    throw new Error("transport details containing a fake secret");
  });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AMBIGUOUS_OUTCOME");
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /fake secret|transport details/i);
      return true;
    },
  );
});

test("applies a request timeout and treats a timed-out create as ambiguous", async () => {
  const client = makeClient((_input, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
  }), { timeoutMs: 250 });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => error instanceof AirtableApiError && error.code === "AMBIGUOUS_OUTCOME",
  );
});

test("bounds successful response bodies", async () => {
  const client = makeClient(async () => new Response(JSON.stringify({ records: [{ id: RECORD_ID, pad: "x".repeat(100) }] }), {
    status: 200,
  }), { maxResponseBytes: 32 });

  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => error instanceof AirtableApiError && error.code === "RESPONSE_TOO_LARGE",
  );
});

test("rejects malformed success JSON and missing record identifiers", async (t) => {
  await t.test("malformed JSON", async () => {
    const client = makeClient(async () => new Response("{not-json", { status: 200 }));
    await assert.rejects(
      client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
      (error: unknown) => error instanceof AirtableApiError && error.code === "RESPONSE_INVALID",
    );
  });

  await t.test("missing record ID", async () => {
    const client = makeClient(async () => new Response(JSON.stringify({ records: [{ fields: FIELDS }] }), { status: 200 }));
    await assert.rejects(
      client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
      (error: unknown) => error instanceof AirtableApiError && error.code === "RESPONSE_INVALID",
    );
  });
});

test("uses PATCH only for a valid mapped record and preserves its identity", async () => {
  let init: RequestInit | undefined;
  const client = makeClient(async (_input, options) => {
    init = options;
    return new Response(JSON.stringify({ id: RECORD_ID, fields: FIELDS }), { status: 200 });
  });

  const result = await client.upsertMirrorRecord("applications_hub", "Applications", {
    id: RECORD_ID,
    fields: FIELDS,
  });
  assert.equal(init?.method, "PATCH");
  assert.equal(result.id, RECORD_ID);
});

test("reconciles an existing record by the allowlisted stable source identity", async () => {
  let calledUrl = "";
  let method = "";
  const client = makeClient(async (input, init) => {
    calledUrl = String(input);
    method = String(init?.method);
    return new Response(JSON.stringify({ records: [{ id: RECORD_ID, fields: { "Backend Application ID": "source-uuid" } }] }), { status: 200 });
  });

  const found = await client.findMirrorRecordByIdentity(
    "applications_hub",
    "Applications",
    "Backend Application ID",
    "source-uuid",
  );
  assert.equal(found?.id, RECORD_ID);
  assert.equal(method, "GET");
  const url = new URL(calledUrl);
  assert.equal(url.origin, "https://api.airtable.com");
  assert.equal(url.searchParams.get("maxRecords"), "2");
  assert.equal(url.searchParams.get("filterByFormula"), "{Backend Application ID}='source-uuid'");
});

test("rejects unapproved identity lookup fields before network access", async () => {
  let called = false;
  const client = makeClient(async () => {
    called = true;
    return new Response(JSON.stringify({ records: [] }), { status: 200 });
  });
  await assert.rejects(
    client.findMirrorRecordByIdentity("applications_hub", "Applications", "Private Token", "abc"),
    (error: unknown) => error instanceof AirtableApiError && error.code === "INVALID_DESTINATION",
  );
  assert.equal(called, false);
});

test("fails closed when stable source identity matches multiple Airtable records", async () => {
  const client = makeClient(async () => new Response(JSON.stringify({
    records: [{ id: RECORD_ID }, { id: `rec${"C".repeat(14)}` }],
  }), { status: 200 }));

  await assert.rejects(
    client.findMirrorRecordByIdentity("applications_hub", "Applications", "Backend Application ID", "source-uuid"),
    (error: unknown) => error instanceof AirtableApiError && error.code === "CONFLICT",
  );
});

test("classifies Airtable create HTTP 400 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 400 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "VALIDATION");
      assert.equal(error.httpStatus, 400);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 401 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 401 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AUTHENTICATION");
      assert.equal(error.httpStatus, 401);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 403 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 403 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AUTHORIZATION");
      assert.equal(error.httpStatus, 403);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 404 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 404 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "NOT_FOUND");
      assert.equal(error.httpStatus, 404);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 409 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 409 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "CONFLICT");
      assert.equal(error.httpStatus, 409);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 422 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 422 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "VALIDATION");
      assert.equal(error.httpStatus, 422);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 500 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 500 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AMBIGUOUS_OUTCOME");
      assert.equal(error.httpStatus, 500);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 502 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 502 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AMBIGUOUS_OUTCOME");
      assert.equal(error.httpStatus, 502);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 503 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 503 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AMBIGUOUS_OUTCOME");
      assert.equal(error.httpStatus, 503);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("classifies Airtable create HTTP 504 without blindly retrying", async () => {
  const client = makeClient(async () => new Response("provider diagnostics with secret-like detail", { status: 504 }));
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => {
      assert.ok(error instanceof AirtableApiError);
      assert.equal(error.code, "AMBIGUOUS_OUTCOME");
      assert.equal(error.httpStatus, 504);
      assert.equal(error.retryable, false);
      assert.doesNotMatch(error.message, /provider diagnostics|secret-like detail/i);
      return true;
    },
  );
});

test("fails closed when the server credential is missing", async () => {
  let called = false;
  const client = new AirtableClient({
    baseIdByKey: { applications_hub: BASE_ID },
    fetchImpl: async () => { called = true; return okCreate(); },
  });
  await assert.rejects(
    client.upsertMirrorRecord("applications_hub", "Applications", { fields: FIELDS }),
    (error: unknown) => error instanceof AirtableApiError && error.code === "CONFIGURATION",
  );
  assert.equal(called, false);
});

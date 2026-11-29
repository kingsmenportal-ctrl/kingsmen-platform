import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("../../apps/api/node_modules/typescript");
const routeSource = fs.readFileSync(
  "apps/web/src/app/api/founder/airtable/sync/enqueue/route.ts",
  "utf8",
);
const compiled = ts.transpileModule(routeSource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const routeUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const routeModule = await import(routeUrl);

const healthSource = fs.readFileSync(
  "apps/web/src/app/api/founder/airtable/health/route.ts",
  "utf8",
);
const healthCompiled = ts.transpileModule(healthSource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const healthModule = await import(`data:text/javascript;base64,${Buffer.from(healthCompiled).toString("base64")}`);

test("unverified Airtable health endpoint returns unavailable rather than false success", async () => {
  const response = await healthModule.GET();
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.verifiedHealthCheck, false);
  assert.equal(body.liveProviderClaimAllowed, false);
  assert.equal(body.serviceRoleVisibleToBrowser, false);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("valid enqueue JSON never claims a durable write when the transaction adapter is absent", async () => {
  const response = await routeModule.POST(new Request("https://kingsmen.invalid/api/enqueue", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "sync", destination: "caller-controlled" }),
  }));
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.equal(body.queued, false);
  assert.equal(body.ok, false);
  assert.equal(body.productionReady, false);
  assert.equal(body.reason, "TRANSACTIONAL_QUEUE_ADAPTER_NOT_VERIFIED");
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("oversized unknown-length stream is cancelled as soon as the limit is crossed", async () => {
  let reads = 0;
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      reads++;
      if (reads === 1) controller.enqueue(new Uint8Array(9 * 1024));
      else if (reads === 2) controller.enqueue(new Uint8Array(9 * 1024));
      else controller.close();
    },
    cancel() { cancelled = true; },
  });
  const response = await routeModule.POST(new Request("https://kingsmen.invalid/api/enqueue", {
    method: "POST",
    body: stream,
    duplex: "half",
  }));
  const body = await response.json();
  assert.equal(response.status, 413);
  assert.equal(body.queued, false);
  assert.equal(cancelled, true);
  assert.equal(reads, 2, "route must stop reading once it crosses 16 KiB");
});

test("declared oversized request is rejected before reading the body", async () => {
  let readerRequests = 0;
  const request = {
    headers: new Headers({ "content-length": String(16 * 1024 + 1) }),
    body: {
      getReader() {
        readerRequests++;
        throw new Error("body must not be read after oversized Content-Length");
      },
    },
  };
  const response = await routeModule.POST(request);
  assert.equal(response.status, 413);
  assert.equal(readerRequests, 0, "handler must reject before requesting a body reader");
});

test("invalid UTF-8 and malformed JSON are rejected before the disabled queue boundary", async (t) => {
  await t.test("invalid UTF-8", async () => {
    const response = await routeModule.POST(new Request("https://kingsmen.invalid/api/enqueue", {
      method: "POST",
      body: new Uint8Array([0xc3, 0x28]),
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).queued, false);
  });

  await t.test("malformed JSON", async () => {
    const response = await routeModule.POST(new Request("https://kingsmen.invalid/api/enqueue", {
      method: "POST",
      body: "{not-json",
    }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).queued, false);
  });
});

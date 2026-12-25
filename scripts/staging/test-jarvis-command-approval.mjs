#!/usr/bin/env node
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import {
  executeSafeJarvisIntent,
  handleJarvisCommandApproval,
  runJarvisCommandApprovalTransaction
} from "../../apps/api/dist/jarvis/command-approval.js";

const secret = "unit-test-secret-with-at-least-thirty-two-characters";
const now = Math.floor(Date.now() / 1000);

function token(role, subject = "candidate-test-user") {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: subject,
    aud: "authenticated",
    iss: "https://kingsmen.test/auth/v1",
    exp: now + 300,
    app_metadata: { role }
  });
  const unsigned = `${header}.${payload}`;
  const signature = createHmac("sha256", secret).update(unsigned).digest("base64url");
  return `Bearer ${unsigned}.${signature}`;
}

function makeState(commandId, status, commandType = "system.health.requested") {
  return {
    commandRows: new Map([[commandId, {
      command_id: commandId,
      command_type: commandType,
      correlation_id: "corr-test-approval",
      status,
      approved_by: null,
      approved_at: null,
      executed_at: null,
      execution_result: null
    }]]),
    approvalRows: new Map([[commandId, { status: "PENDING", decided_by: null, decided_at: null }]]),
    auditRows: [],
    queryLog: []
  };
}

class FakeApprovalClient {
  constructor(state, failAuditInsert = false) {
    this.state = state;
    this.failAuditInsert = failAuditInsert;
    this.snapshot = null;
  }

  async query(sql, values = []) {
    const normalized = sql.replace(/\s+/g, " ").trim().toLowerCase();
    this.state.queryLog.push({ sql: normalized, values: [...values] });

    if (normalized === "begin") {
      this.snapshot = structuredClone({
        commandRows: [...this.state.commandRows.entries()],
        approvalRows: [...this.state.approvalRows.entries()],
        auditRows: this.state.auditRows
      });
      return { rows: [], rowCount: 0 };
    }
    if (normalized === "commit") {
      this.snapshot = null;
      return { rows: [], rowCount: 0 };
    }
    if (normalized === "rollback") {
      if (this.snapshot) {
        this.state.commandRows = new Map(this.snapshot.commandRows);
        this.state.approvalRows = new Map(this.snapshot.approvalRows);
        this.state.auditRows = this.snapshot.auditRows;
      }
      this.snapshot = null;
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith("select command_id, command_type, correlation_id")) {
      const row = this.state.commandRows.get(values[0]);
      return {
        rows: row?.status === "APPROVAL_REQUIRED"
          ? [{ command_id: row.command_id, command_type: row.command_type, correlation_id: row.correlation_id }]
          : [],
        rowCount: row?.status === "APPROVAL_REQUIRED" ? 1 : 0
      };
    }
    if (normalized.startsWith("select command_id, status")) {
      const row = this.state.commandRows.get(values[0]);
      return { rows: row ? [{ command_id: row.command_id, status: row.status }] : [], rowCount: row ? 1 : 0 };
    }
    if (normalized.startsWith("update public.command_log set status")) {
      const row = this.state.commandRows.get(values[0]);
      if (!row || row.status !== "APPROVAL_REQUIRED") return { rows: [], rowCount: 0 };
      row.status = values[1];
      row.approved_by = values[2];
      row.approved_at = "2026-12-25T00:00:00.000Z";
      return { rows: [{ command_id: row.command_id }], rowCount: 1 };
    }
    if (normalized.startsWith("update public.approval_requests")) {
      const row = this.state.approvalRows.get(values[0]);
      if (row?.status === "PENDING") {
        row.status = values[1];
        row.decided_by = values[2];
        row.decided_at = "2026-12-25T00:00:00.000Z";
      }
      return { rows: [], rowCount: row?.status === values[1] ? 1 : 0 };
    }
    if (normalized.startsWith("update public.command_log set execution_result")) {
      const row = this.state.commandRows.get(values[0]);
      if (row && row.status === values[3] && row.approved_by === values[4]) {
        row.execution_result = JSON.parse(values[1]);
        row.executed_at = values[2] ? "2026-12-25T00:00:01.000Z" : null;
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }
    if (normalized.startsWith("insert into public.command_audit")) {
      if (this.failAuditInsert) throw new Error("simulated_audit_insert_failure");
      if (this.state.auditRows.some((row) => row.command_id === values[0])) {
        throw new Error("duplicate command audit");
      }
      this.state.auditRows.push({
        command_id: values[0],
        actor_id: values[1],
        decision: values[2],
        event_type: values[3],
        correlation_id: values[4],
        details: JSON.parse(values[5]),
        created_at: "2026-12-25T00:00:02.000Z"
      });
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in unit fake: ${normalized}`);
  }
}

function makeStore(state, safeExecutor = executeSafeJarvisIntent, failAuditInsert = false) {
  const client = new FakeApprovalClient(state, failAuditInsert);
  let calls = 0;
  return {
    client,
    get calls() { return calls; },
    async decideJarvisCommand(input) {
      calls += 1;
      return runJarvisCommandApprovalTransaction(client, input, safeExecutor);
    }
  };
}

const results = [];
async function scenario(name, fn) {
  await fn();
  results.push({ name, passed: true });
}

await scenario("missing bearer token returns 401 without touching the store", async () => {
  const state = makeState("cmd-unauth", "APPROVAL_REQUIRED");
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    commandId: "cmd-unauth", jwtSecret: secret
  }, store);
  assert.equal(result.statusCode, 401);
  assert.equal(store.calls, 0);
  assert.equal(state.auditRows.length, 0);
  assert.equal(state.commandRows.get("cmd-unauth").status, "APPROVAL_REQUIRED");
});

await scenario("authenticated non-founder returns 403 and causes no database change", async () => {
  const state = makeState("cmd-candidate", "APPROVAL_REQUIRED");
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    authorization: token("candidate"), jwtSecret: secret,
    expectedIssuer: "https://kingsmen.test/auth/v1", commandId: "cmd-candidate"
  }, store);
  assert.equal(result.statusCode, 403);
  assert.equal(store.calls, 0);
  assert.equal(state.commandRows.get("cmd-candidate").status, "APPROVAL_REQUIRED");
  assert.equal(state.auditRows.length, 0);
});

await scenario("invalid signature returns 401 without database change", async () => {
  const state = makeState("cmd-invalid-jwt", "APPROVAL_REQUIRED");
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    authorization: token("founder") + "tampered", jwtSecret: secret, commandId: "cmd-invalid-jwt"
  }, store);
  assert.equal(result.statusCode, 401);
  assert.equal(store.calls, 0);
  assert.equal(state.auditRows.length, 0);
});

await scenario("missing command returns 404 and leaves audit empty", async () => {
  const state = { commandRows: new Map(), approvalRows: new Map(), auditRows: [], queryLog: [] };
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret, commandId: "cmd-missing"
  }, store);
  assert.equal(result.statusCode, 404);
  assert.equal(state.auditRows.length, 0);
  assert.ok(state.queryLog.some((q) => q.sql === "rollback"));
});

await scenario("existing non-pending command returns 400 and leaves audit empty", async () => {
  const state = makeState("cmd-already-approved", "APPROVED");
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret, commandId: "cmd-already-approved"
  }, store);
  assert.equal(result.statusCode, 400);
  assert.equal(state.commandRows.get("cmd-already-approved").status, "APPROVED");
  assert.equal(state.auditRows.length, 0);
});

await scenario("founder approval commits status, approved_by, intent executor and exactly one audit row", async () => {
  const state = makeState("cmd-founders-approval", "APPROVAL_REQUIRED", "system.health.requested");
  let executorInvocations = 0;
  const store = makeStore(state, (commandType, decision) => {
    executorInvocations += 1;
    return executeSafeJarvisIntent(commandType, decision);
  });
  const result = await handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret,
    expectedIssuer: "https://kingsmen.test/auth/v1", commandId: "cmd-founders-approval"
  }, store);
  const row = state.commandRows.get("cmd-founders-approval");
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.status, "approved");
  assert.equal(row.status, "APPROVED");
  assert.equal(row.approved_by, "founder-001");
  assert.ok(row.approved_at);
  assert.ok(row.executed_at);
  assert.equal(row.execution_result.executed, true);
  assert.equal(row.execution_result.executionMode, "intent_only");
  assert.equal(row.execution_result.sideEffectsPerformed, false);
  assert.equal(state.approvalRows.get("cmd-founders-approval").status, "APPROVED");
  assert.equal(state.auditRows.length, 1);
  assert.equal(state.auditRows[0].actor_id, "founder-001");
  assert.equal(state.auditRows[0].decision, "APPROVED");
  assert.equal(state.auditRows[0].details.executor.executed, true);
  assert.equal(result.body.auditRowsCreated, 1);
  assert.equal(executorInvocations, 1, "executor should be invoked after the command status update");
  const statusUpdate = state.queryLog.findIndex((q) => q.sql.startsWith("update public.command_log set status"));
  const executionUpdate = state.queryLog.findIndex((q) => q.sql.startsWith("update public.command_log set execution_result"));
  const auditInsert = state.queryLog.findIndex((q) => q.sql.startsWith("insert into public.command_audit"));
  assert.ok(statusUpdate >= 0 && executionUpdate > statusUpdate && auditInsert > executionUpdate);
  for (const q of state.queryLog.filter((entry) => /update public.command_log|insert into public.command_audit/.test(entry.sql))) {
    assert.ok(/\$1/.test(q.sql), "state-changing SQL must use parameter placeholders");
  }
});

await scenario("denial records one audit row and never invokes the executor", async () => {
  const state = makeState("cmd-denied", "APPROVAL_REQUIRED", "system.health.requested");
  let executorInvocations = 0;
  const store = makeStore(state, (commandType, decision) => {
    executorInvocations += 1;
    return executeSafeJarvisIntent(commandType, decision);
  });
  const result = await handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret,
    commandId: "cmd-denied", decision: "deny"
  }, store);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.status, "denied");
  assert.equal(state.commandRows.get("cmd-denied").status, "DENIED");
  assert.equal(state.approvalRows.get("cmd-denied").status, "REJECTED");
  assert.equal(state.commandRows.get("cmd-denied").approved_by, "founder-001");
  assert.equal(state.auditRows.length, 1);
  assert.equal(state.auditRows[0].decision, "DENIED");
  assert.equal(state.commandRows.get("cmd-denied").execution_result.invoked, false);
  assert.equal(state.commandRows.get("cmd-denied").executed_at, null);
  assert.equal(executorInvocations, 0, "executor must not be called for denial");
});


await scenario("missing pending approval request rolls back command status", async () => {
  const state = makeState("cmd-missing-approval-row", "APPROVAL_REQUIRED", "system.health.requested");
  state.approvalRows.delete("cmd-missing-approval-row");
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret,
    commandId: "cmd-missing-approval-row"
  }, store);
  assert.equal(result.statusCode, 400);
  assert.equal(state.commandRows.get("cmd-missing-approval-row").status, "APPROVAL_REQUIRED");
  assert.equal(state.commandRows.get("cmd-missing-approval-row").approved_by, null);
  assert.equal(state.auditRows.length, 0);
  assert.ok(state.queryLog.some((q) => q.sql === "rollback"));
});

await scenario("audit failure rolls back decision, approval request and audit together", async () => {
  const state = makeState("cmd-atomic-rollback", "APPROVAL_REQUIRED", "system.health.requested");
  const store = makeStore(state, executeSafeJarvisIntent, true);
  await assert.rejects(() => handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret,
    commandId: "cmd-atomic-rollback"
  }, store), /simulated_audit_insert_failure/);
  assert.equal(state.commandRows.get("cmd-atomic-rollback").status, "APPROVAL_REQUIRED");
  assert.equal(state.commandRows.get("cmd-atomic-rollback").approved_by, null);
  assert.equal(state.approvalRows.get("cmd-atomic-rollback").status, "PENDING");
  assert.equal(state.auditRows.length, 0);
  assert.ok(state.queryLog.some((q) => q.sql === "rollback"));
});

await scenario("unallowlisted action remains approved but is not marked executed", async () => {
  const state = makeState("cmd-blocked-action", "APPROVAL_REQUIRED", "communication.send.requested");
  const store = makeStore(state);
  const result = await handleJarvisCommandApproval({
    authorization: token("founder", "founder-001"), jwtSecret: secret,
    commandId: "cmd-blocked-action"
  }, store);
  assert.equal(result.statusCode, 200);
  assert.equal(state.commandRows.get("cmd-blocked-action").status, "APPROVED");
  assert.equal(state.commandRows.get("cmd-blocked-action").executed_at, null);
  assert.equal(state.commandRows.get("cmd-blocked-action").execution_result.executed, false);
  assert.equal(state.commandRows.get("cmd-blocked-action").execution_result.reason, "command_type_not_allowlisted");
  assert.equal(state.auditRows.length, 1);
});


await scenario("HTTP route is mounted and returns 401/403 without touching a database", async () => {
  const oldNodeEnv = process.env.NODE_ENV;
  const oldVaultMode = process.env.KINGSMEN_TRUTH_VAULT_MODE;
  const oldApprovalSecret = process.env.KINGSMEN_JARVIS_APPROVAL_JWT_SECRET;
  const oldIssuer = process.env.KINGSMEN_JARVIS_APPROVAL_JWT_ISSUER;

  process.env.NODE_ENV = "test";
  process.env.KINGSMEN_TRUTH_VAULT_MODE = "memory";
  process.env.KINGSMEN_JARVIS_APPROVAL_JWT_SECRET = secret;
  process.env.KINGSMEN_JARVIS_APPROVAL_JWT_ISSUER = "https://kingsmen.test/auth/v1";

  let server;
  try {
    const requireFromTest = createRequire(import.meta.url);
    const { createKingsmenApiServer } = requireFromTest(resolve(process.cwd(), "apps/api/dist/server.js"));
    server = createKingsmenApiServer();
    await new Promise((resolveReady, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolveReady);
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const target = `http://127.0.0.1:${address.port}/api/commands/cmd-http/approve`;
    const post = (authorization, body = JSON.stringify({})) => fetch(target, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(authorization ? { authorization } : {})
      },
      body
    });

    const unauthenticated = await post(undefined, "{malformed-json");
    assert.equal(unauthenticated.status, 401, "authentication must run before parsing malformed request bodies");
    const nonFounder = await post(token("candidate", "candidate-001"), "{malformed-json");
    assert.equal(nonFounder.status, 403, "founder role must be enforced before parsing malformed request bodies");
    const founderWithoutDurableStore = await post(token("founder", "founder-001"));
    assert.equal(founderWithoutDurableStore.status, 503, "founder decision must fail closed without durable storage");
    const body = await founderWithoutDurableStore.json();
    assert.equal(body.code, "DURABLE_APPROVAL_STORE_REQUIRED");
  } finally {
    if (server?.listening) await new Promise((resolveClose) => server.close(resolveClose));
    if (oldNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = oldNodeEnv;
    if (oldVaultMode === undefined) delete process.env.KINGSMEN_TRUTH_VAULT_MODE; else process.env.KINGSMEN_TRUTH_VAULT_MODE = oldVaultMode;
    if (oldApprovalSecret === undefined) delete process.env.KINGSMEN_JARVIS_APPROVAL_JWT_SECRET; else process.env.KINGSMEN_JARVIS_APPROVAL_JWT_SECRET = oldApprovalSecret;
    if (oldIssuer === undefined) delete process.env.KINGSMEN_JARVIS_APPROVAL_JWT_ISSUER; else process.env.KINGSMEN_JARVIS_APPROVAL_JWT_ISSUER = oldIssuer;
  }
});

console.log(JSON.stringify({
  schema: "kingsmen.jarvis-command-approval-tests.v1",
  status: "PASSED",
  passed: true,
  testCount: results.length,
  assertions: "founder/non-founder authorization, invalid JWT, missing/non-pending command, pending approval request invariant, approved status + actor + exactly-one audit, intent-only executor ordering, denial fail-closed behavior, allow-list enforcement, transaction rollback, HTTP route authorization and durable-store fail-closed behavior",
  results
}, null, 2));

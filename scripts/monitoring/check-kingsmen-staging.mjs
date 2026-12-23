import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const portalUrl = process.env.KINGSMEN_PORTAL_URL || "https://kingsmen-portal-staging.netlify.app";
const supabaseUrl = process.env.KINGSMEN_SUPABASE_URL || "https://euhubhhnumtibbyufghm.supabase.co";
const sha = process.env.GITHUB_SHA ?? "manual-run";
const reportPath = resolve(process.cwd(), "reports/monitoring/kingsmen-staging-latest.json");
const report = {
  schema: "kingsmen.staging-monitor.v1",
  checkedAt: new Date().toISOString(),
  commitSha: sha,
  portalUrl,
  supabaseProjectRef: "euhubhhnumtibbyufghm",
  checks: [],
  passed: false
};

async function fetchCheck(name, url, expectedStatus, verifyBody) {
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      headers: { "cache-control": "no-cache", "user-agent": "Kingsmen-Staging-Monitor/1.0" },
      signal: AbortSignal.timeout(15000)
    });
    const contentType = response.headers.get("content-type") ?? "";
    const bodyText = await response.text();
    let body;
    if (contentType.includes("json")) {
      try { body = JSON.parse(bodyText); } catch { body = null; }
    }
    const bodyOk = verifyBody ? verifyBody(body, bodyText) : true;
    report.checks.push({
      name, url, status: response.status,
      expectedStatus, elapsedMs: Date.now() - started,
      contentType, bodyOk, passed: response.status === expectedStatus && bodyOk
    });
  } catch (error) {
    report.checks.push({
      name, url, status: null, expectedStatus,
      elapsedMs: Date.now() - started, bodyOk: false, passed: false,
      error: error instanceof Error ? error.message : "unknown_fetch_error"
    });
  }
}

await Promise.all([
  fetchCheck("portal_http", portalUrl, 200, (_body, text) => /<html|<!doctype html/i.test(text)),
  fetchCheck(
    "provider_directory_public_contract",
    `${supabaseUrl.replace(/\/$/, "")}/functions/v1/candidate-institution-catalog`,
    200,
    (body) => body !== null &&
      (body.schema === "kingsmen.provider-directory.v2" || body.status === "OK" || Array.isArray(body.providers))
  ),
  fetchCheck(
    "opportunity_catalog_auth_boundary",
    `${supabaseUrl.replace(/\/$/, "")}/functions/v1/n15-public-opportunity-catalog`,
    401,
    (body) => body?.status === "UNAUTHENTICATED"
  )
]);

report.passed = report.checks.length === 3 && report.checks.every((check) => check.passed);
await mkdir(dirname(reportPath), { recursive: true });
await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;

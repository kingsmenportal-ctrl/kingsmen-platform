import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const read = async (path) => readFile(new URL(path, root), "utf8");
const upload = await read("apps/web/src/app/api/candidate/documents/upload-url/route.ts");
const finalize = await read("apps/web/src/app/api/candidate/documents/finalize/route.ts");
const readUrl = await read("apps/web/src/app/api/candidate/documents/read-url/route.ts");
const status = await read("apps/web/src/app/api/candidate/documents/status/route.ts");
const proxy = await read("apps/web/src/app/api/candidate/documents/_private-document-proxy.ts");
const approve = await read("apps/web/src/app/api/founder/commands/approve/route.ts");
const execute = await read("apps/web/src/app/api/founder/commands/execute/route.ts");

const checks = [
  [upload.includes('proxyPrivateDocumentAction(request, "create_upload")'), "upload route delegates to authenticated private-document service"],
  [finalize.includes('proxyPrivateDocumentAction(request, "finalize_upload")'), "finalize route delegates to private-document service"],
  [readUrl.includes('proxyPrivateDocumentAction(request, "create_download_url")'), "read URL route delegates to audited private-document service"],
  [status.includes("proxyPrivateDocumentStatus(request)"), "document status route returns the authenticated candidate read model"],
  [proxy.includes("AUTHENTICATION_REQUIRED") && proxy.includes("Bearer"), "document proxy requires a bearer token"],
  [proxy.includes("candidate-private-documents") && proxy.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY"), "document proxy uses the existing Supabase Edge Function and anon key only"],
  [proxy.includes("MAX_REQUEST_BYTES = 16 * 1024") && proxy.includes("await reader.cancel()"), "document proxy sets a bounded JSON request limit"],
  [proxy.includes('redirect: "error"') && proxy.includes('cache: "no-store"'), "document proxy prevents redirects and cached private responses"],
  [!proxy.includes("SUPABASE_SERVICE_ROLE_KEY"), "document proxy does not read a service-role key"],
  [proxy.includes("productionReady: false") && proxy.includes("serviceRoleVisibleToBrowser: false") && proxy.includes("rawPublicUrlAllowed: false"), "document proxy preserves explicit launch and private-storage labels"],
  [!upload.includes("SIGNER_RUNTIME_REQUIRED") && !readUrl.includes("SIGNER_RUNTIME_REQUIRED"), "document routes do not emit placeholder signed URLs"],
  [approve.includes("export async function POST(request: Request)") && approve.includes("KINGSMEN_API_BASE_URL"), "founder approval route is a real server-side API proxy"],
  [approve.includes("authorization,") && approve.includes('redirect: "error"') && approve.includes('cache: "no-store"'), "founder approval preserves bearer authentication and disables redirects/caching"],
  [approve.includes("/api/commands/") && approve.includes("/approve") && approve.includes("INVALID_COMMAND_ID"), "founder approval validates command ID and targets the durable API route"],
  [approve.includes("APPROVAL_API_NOT_CONFIGURED") && approve.includes("serviceRoleVisibleToBrowser: false"), "approval fails closed if server-side API is not configured"],
  [execute.includes("status: 409") && execute.includes("EXECUTION_REQUIRES_APPROVAL") && execute.includes("executed: false"), "execution route prevents bypassing the atomic approval workflow"],
  [!execute.includes("fetch(") && !execute.includes("sideEffectsPerformed: true"), "no standalone execution side effects can be triggered through the web route"]
];
for (const [passed, description] of checks) assert.ok(passed, description);
console.log("PASS no false-success candidate-document/founder-command API shells (" + checks.length + " assertions)");

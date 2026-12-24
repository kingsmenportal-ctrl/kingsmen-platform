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
  [proxy.includes("MAX_REQUEST_BYTES = 16 * 1024") && proxy.includes("request.cancel") === false, "document proxy sets a bounded JSON request limit"],
  [proxy.includes('redirect: "error"') && proxy.includes('cache: "no-store"'), "document proxy prevents redirects and cached private responses"],
  [!proxy.includes("SUPABASE_SERVICE_ROLE_KEY"), "document proxy does not read a service-role key"],
  [proxy.includes("productionReady: false") && proxy.includes("serviceRoleVisibleToBrowser: false") && proxy.includes("rawPublicUrlAllowed: false"), "document proxy preserves explicit launch and private-storage labels"],
  [!upload.includes("SIGNER_RUNTIME_REQUIRED") && !readUrl.includes("SIGNER_RUNTIME_REQUIRED"), "document routes do not emit placeholder signed URLs"],
  [approve.includes("status: 501") && approve.includes("founderApprovalRecorded: false") && !approve.includes("founderApprovalRecorded: true"), "founder approval endpoint fails closed without durable approval workflow"],
  [execute.includes("status: 501") && execute.includes("executed: false") && !execute.includes("executed: true"), "founder execution endpoint fails closed without audited executor"],
];

for (const [passed, description] of checks) assert.ok(passed, description);
console.log(`PASS no false-success candidate-document/founder-command API shells (${checks.length} assertions)`);

import { proxyPrivateDocumentStatus } from "../_private-document-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return proxyPrivateDocumentStatus(request);
}

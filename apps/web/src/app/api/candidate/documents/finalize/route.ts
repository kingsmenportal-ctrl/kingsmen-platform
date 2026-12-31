import { proxyPrivateDocumentAction } from "../_private-document-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return proxyPrivateDocumentAction(request, "finalize_upload");
}

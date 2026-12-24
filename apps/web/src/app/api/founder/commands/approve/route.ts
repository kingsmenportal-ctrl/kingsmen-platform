const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache"
} as const;

export async function POST() {
  return Response.json({
    ok: false,
    productionReady: false,
    status: "NOT_IMPLEMENTED",
    code: "FOUNDER_APPROVAL_NOT_IMPLEMENTED",
    founderApprovalRecorded: false,
    serviceRoleVisibleToBrowser: false,
    error: "No authenticated, durable founder-approval workflow is connected to this route. No approval was recorded."
  }, { status: 501, headers: NO_STORE_HEADERS });
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache"
} as const;

export async function POST() {
  return Response.json({
    ok: false,
    productionReady: false,
    status: "NOT_IMPLEMENTED",
    code: "FOUNDER_EXECUTION_NOT_IMPLEMENTED",
    executed: false,
    dryRunFirst: true,
    serviceRoleVisibleToBrowser: false,
    error: "No authenticated, audited founder command executor is connected to this route. No command was executed."
  }, { status: 501, headers: NO_STORE_HEADERS });
}

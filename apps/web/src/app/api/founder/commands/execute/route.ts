const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
  Pragma: "no-cache",
  Vary: "Authorization"
} as const;

// Execution is deliberately not exposed as a second endpoint. The API's atomic
// approval transaction invokes only the allow-listed intent-only executor after
// a founder approval is committed in the same transaction as the audit record.
export async function POST(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!/^Bearer\s+[A-Za-z0-9._~-]+$/i.test(authorization)) {
    return Response.json({
      ok: false, productionReady: false, code: "UNAUTHENTICATED",
      executed: false, sideEffectsPerformed: false, serviceRoleVisibleToBrowser: false
    }, { status: 401, headers: NO_STORE_HEADERS });
  }
  return Response.json({
    ok: false, productionReady: false, code: "EXECUTION_REQUIRES_APPROVAL",
    executed: false, sideEffectsPerformed: false, serviceRoleVisibleToBrowser: false,
    error: "Commands execute only through the founder approval transaction; this route cannot execute commands independently."
  }, { status: 409, headers: NO_STORE_HEADERS });
}

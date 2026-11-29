export async function GET() {
  return Response.json({
    ok: false,
    productionReady: false,
    boundary: "N07 Airtable provider health route shell",
    provider: "airtable",
    configured: false,
    verifiedHealthCheck: false,
    degraded: true,
    missingCredentialsDegradeGracefully: true,
    liveProviderClaimAllowed: false,
    postgresTruthPreserved: true,
    airtableMirrorOnly: true,
    airtableTruthAuthorityBlocked: true,
    serviceRoleVisibleToBrowser: false
  }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
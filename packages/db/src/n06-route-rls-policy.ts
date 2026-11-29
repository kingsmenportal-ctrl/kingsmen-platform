export const N06_ROUTE_RLS_BOUNDARIES = [
  { tableName: "route_gates", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false },
  { tableName: "route_systems", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false },
  { tableName: "route_universe", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false },
  { tableName: "route_source_authorities", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false },
  { tableName: "candidate_route_readiness", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false },
  { tableName: "cao_parent_applications", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false },
  { tableName: "cao_programme_choices", candidateReadsViaVerifiedBackend: true, candidateDirectReadAllowed: false, candidateWriteAllowed: false, publicAccessAllowed: false }
] as const;

export function assertN06RouteRlsSafe() {
  for (const row of N06_ROUTE_RLS_BOUNDARIES) {
    if (row.publicAccessAllowed !== false) {
      throw new Error(`N06 route RLS blocked: public access not allowed for ${row.tableName}`);
    }
    if (row.candidateDirectReadAllowed !== false) {
      throw new Error(`N06 route RLS blocked: direct browser reads are forbidden for ${row.tableName}`);
    }
    if (row.candidateWriteAllowed !== false) {
      throw new Error(`N06 route RLS blocked: candidate writes are forbidden for ${row.tableName}`);
    }
    if (row.candidateReadsViaVerifiedBackend !== true) {
      throw new Error(`N06 route RLS blocked: verified backend read adapter not declared for ${row.tableName}`);
    }
  }

  return true;
}

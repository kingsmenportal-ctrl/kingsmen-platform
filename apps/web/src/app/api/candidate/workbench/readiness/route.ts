import {
  requestN06CandidateReadinessAdapter,
  verifyN06CandidateSession
} from "@/lib/n06-candidate-session-auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const session = await verifyN06CandidateSession(request);
  if (!session.ok) return session.response;

  // Candidate scope is resolved by the Edge Function from the verified identity
  // link, never from request JSON. Missing schema/evidence returns unavailable.
  return requestN06CandidateReadinessAdapter(request);
}

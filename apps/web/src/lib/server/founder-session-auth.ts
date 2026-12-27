export type FounderSessionDecision =
  | { readonly ok: true; readonly userId: string }
  | { readonly ok: false; readonly status: 401 | 403 | 503; readonly code: string; readonly message: string };

/**
 * Verifies the supplied Supabase bearer with Auth, then trusts only server-owned
 * app_metadata for founder authority. Never trust user_metadata or a body role.
 */
export async function requireFounderSupabaseSession(request: Request): Promise<FounderSessionDecision> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    return { ok: false, status: 503, code: "SUPABASE_AUTH_NOT_CONFIGURED", message: "Founder access cannot be verified because Supabase Auth is not configured." };
  }

  const token = /^Bearer\s+([^\s]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token || token.length > 8192) {
    return { ok: false, status: 401, code: "AUTHENTICATION_REQUIRED", message: "Sign in with an authorised founder account." };
  }

  let response: Response;
  try {
    response = await fetch(url.replace(/\/+$/, "") + "/auth/v1/user", {
      method: "GET",
      cache: "no-store",
      headers: { apikey: anonKey, Authorization: "Bearer " + token, Accept: "application/json" }
    });
  } catch {
    return { ok: false, status: 503, code: "SUPABASE_AUTH_UNREACHABLE", message: "Founder access cannot be verified while Supabase Auth is unavailable." };
  }

  if (!response.ok) {
    return { ok: false, status: 401, code: "AUTHENTICATION_INVALID", message: "The Supabase session is invalid or expired." };
  }

  const user = await response.json().catch(() => null) as {
    id?: unknown;
    app_metadata?: { role?: unknown; roles?: unknown } | null;
  } | null;
  if (!user || typeof user.id !== "string" || !user.id) {
    return { ok: false, status: 401, code: "AUTHENTICATION_INVALID", message: "Supabase did not return a verified user session." };
  }

  const metadata = user.app_metadata && typeof user.app_metadata === "object" ? user.app_metadata : {};
  const role = metadata.role === "founder" ||
    (Array.isArray(metadata.roles) && metadata.roles.includes("founder"));
  if (!role) {
    return { ok: false, status: 403, code: "FOUNDER_ROLE_REQUIRED", message: "This command surface is restricted to a Supabase-authenticated founder. Candidate identity or user metadata does not grant this role." };
  }

  return { ok: true, userId: user.id };
}

"use client";

/**
 * Browser-safe Supabase Auth REST client for Kingsmen's Next.js app.
 *
 * Only the public anon key is accepted here. Never add a service-role key to
 * NEXT_PUBLIC_* or this module. Candidate-to-legacy-record linking remains an
 * authorised identity-review workflow; successful authentication is not proof
 * of candidate identity verification.
 */

export type KingsmenAuthUser = {
  id: string;
  email?: string;
  phone?: string;
  email_confirmed_at?: string | null;
  created_at?: string;
  user_metadata?: Record<string, unknown>;
};

type SupabaseSession = {
  access_token: string;
  refresh_token: string;
  token_type?: string;
  expires_in?: number;
  expires_at: number;
  user?: KingsmenAuthUser;
  [key: string]: unknown;
};

type AuthPayload = {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  expires_at?: number;
  user?: KingsmenAuthUser;
  error?: string;
  error_description?: string;
  msg?: string;
  message?: string;
};

type SupabaseAuthConfig = {
  url: string;
  anonKey: string;
  storageKey: string;
};

export class SupabaseAuthError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "SupabaseAuthError";
  }
}

function getConfig(): SupabaseAuthConfig {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!rawUrl || !anonKey) {
    throw new SupabaseAuthError("Supabase Auth is not configured for this web deployment. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in the deployment environment.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SupabaseAuthError("NEXT_PUBLIC_SUPABASE_URL is not a valid URL.");
  }

  const localHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if ((parsed.protocol !== "https:" && !(localHost && parsed.protocol === "http:")) ||
      parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new SupabaseAuthError("Supabase Auth URL must use HTTPS (HTTP is permitted only for localhost) and must not contain credentials or query parameters.");
  }

  const hostParts = parsed.hostname.split(".");
  const projectRef = hostParts.length > 2 && hostParts[hostParts.length - 2] === "supabase"
    ? hostParts[0]
    : parsed.hostname.replace(/[^a-z0-9-]/gi, "-");
  const storageKey = process.env.NEXT_PUBLIC_SUPABASE_AUTH_STORAGE_KEY?.trim() || "sb-" + projectRef + "-auth-token";

  return { url: parsed.origin.replace(/\/+$/, ""), anonKey, storageKey };
}

function safeMessage(payload: AuthPayload, status: number): string {
  const raw = payload.msg || payload.message || payload.error_description || payload.error;
  if (typeof raw === "string" && raw.trim()) return raw.trim().slice(0, 400);
  if (status === 400 || status === 401) return "The credentials or authentication link were not accepted. Check the details and try again.";
  if (status === 429) return "Too many authentication attempts. Wait briefly before trying again.";
  return "Supabase Auth request failed (HTTP " + status + ").";
}

async function requestAuth(path: string, init: RequestInit = {}): Promise<AuthPayload> {
  const config = getConfig();
  let response: Response;
  try {
    response = await fetch(config.url + "/auth/v1/" + path, {
      ...init,
      cache: "no-store",
      headers: {
        apikey: config.anonKey,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(init.headers ?? {})
      }
    });
  } catch {
    throw new SupabaseAuthError("Supabase Auth could not be reached. Check the connection and deployment configuration.");
  }

  const payload = await response.json().catch(() => ({})) as AuthPayload;
  if (!response.ok) throw new SupabaseAuthError(safeMessage(payload, response.status), response.status);
  return payload;
}

function readSession(config = getConfig()): SupabaseSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(config.storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseSession>;
    if (typeof parsed.access_token !== "string" ||
        typeof parsed.refresh_token !== "string" ||
        typeof parsed.expires_at !== "number") {
      window.localStorage.removeItem(config.storageKey);
      return null;
    }
    return parsed as SupabaseSession;
  } catch {
    return null;
  }
}

function clearSession(config = getConfig()): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(config.storageKey);
    window.localStorage.removeItem(config.storageKey + "-code-verifier");
  } catch {
    // Storage may be unavailable in a locked-down browser; do not mask the auth result.
  }
}

function saveSession(payload: AuthPayload, config = getConfig()): SupabaseSession {
  if (typeof window === "undefined" ||
      typeof payload.access_token !== "string" ||
      typeof payload.refresh_token !== "string") {
    throw new SupabaseAuthError("Supabase Auth returned no durable session. If email confirmation is enabled, open the confirmation link from your inbox.");
  }

  const expiresIn = typeof payload.expires_in === "number" && Number.isFinite(payload.expires_in)
    ? payload.expires_in
    : 3600;
  const expiresAt = typeof payload.expires_at === "number" && Number.isFinite(payload.expires_at)
    ? payload.expires_at
    : Math.floor(Date.now() / 1000) + expiresIn;

  const session: SupabaseSession = {
    ...payload,
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: expiresAt,
    user: payload.user
  };

  try {
    window.localStorage.setItem(config.storageKey, JSON.stringify(session));
  } catch {
    throw new SupabaseAuthError("The browser could not securely retain the sign-in session. Enable site storage and try again.");
  }
  return session;
}

async function fetchAuthUser(accessToken: string, config = getConfig()): Promise<KingsmenAuthUser> {
  let response: Response;
  try {
    response = await fetch(config.url + "/auth/v1/user", {
      method: "GET",
      cache: "no-store",
      headers: { apikey: config.anonKey, Authorization: "Bearer " + accessToken, Accept: "application/json" }
    });
  } catch {
    throw new SupabaseAuthError("The signed-in session could not be checked because Supabase Auth is unreachable.");
  }
  const payload = await response.json().catch(() => ({})) as KingsmenAuthUser & AuthPayload;
  if (!response.ok || typeof payload.id !== "string") {
    throw new SupabaseAuthError(safeMessage(payload, response.status), response.status);
  }
  return payload;
}

export async function signInWithPassword(email: string, password: string): Promise<KingsmenAuthUser> {
  const normalisedEmail = email.trim().toLowerCase();
  if (!normalisedEmail || !password) throw new SupabaseAuthError("Enter your email address and password.");
  const config = getConfig();
  const payload = await requestAuth("token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email: normalisedEmail, password })
  });
  const session = saveSession(payload, config);
  const user = await fetchAuthUser(session.access_token, config);
  window.localStorage.setItem(config.storageKey, JSON.stringify({ ...session, user }));
  return user;
}

export async function signUpWithPassword(email: string, password: string): Promise<{
  authenticated: boolean;
  user?: KingsmenAuthUser;
}> {
  const normalisedEmail = email.trim().toLowerCase();
  if (!normalisedEmail || !password) throw new SupabaseAuthError("Enter your email address and choose a password.");
  if (password.length < 10) throw new SupabaseAuthError("Choose a password with at least 10 characters.");
  const config = getConfig();
  const redirectTo = typeof window !== "undefined" ? window.location.origin + "/auth/callback" : "";
  const payload = await requestAuth("signup?redirect_to=" + encodeURIComponent(redirectTo), {
    method: "POST",
    body: JSON.stringify({ email: normalisedEmail, password, data: { product: "kingsmen-portal" } })
  });

  if (payload.access_token && payload.refresh_token) {
    const session = saveSession(payload, config);
    const user = await fetchAuthUser(session.access_token, config);
    window.localStorage.setItem(config.storageKey, JSON.stringify({ ...session, user }));
    return { authenticated: true, user };
  }
  return { authenticated: false, user: payload.user };
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const config = getConfig();
  const session = readSession(config);
  if (!session) return null;

  if (session.expires_at > Math.floor(Date.now() / 1000) + 90) return session.access_token;
  if (!session.refresh_token) {
    clearSession(config);
    return null;
  }

  try {
    const refreshed = await requestAuth("token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    const next = saveSession(refreshed, config);
    return next.access_token;
  } catch (error) {
    if (error instanceof SupabaseAuthError && (error.status === 400 || error.status === 401)) {
      clearSession(config);
      return null;
    }
    throw error;
  }
}

export async function signOutSupabase(): Promise<void> {
  const config = getConfig();
  const session = readSession(config);
  try {
    if (session?.access_token) {
      const response = await fetch(config.url + "/auth/v1/logout", {
        method: "POST",
        cache: "no-store",
        headers: { apikey: config.anonKey, Authorization: "Bearer " + session.access_token }
      });
      if (!response.ok && response.status !== 401) {
        throw new SupabaseAuthError("Supabase could not complete remote sign-out (HTTP " + response.status + ").");
      }
    }
  } finally {
    clearSession(config);
  }
}

export async function requestSupabasePasswordRecovery(email: string): Promise<void> {
  const normalisedEmail = email.trim().toLowerCase();
  if (!normalisedEmail) throw new SupabaseAuthError("Enter your email address first.");
  const redirectTo = typeof window !== "undefined" ? window.location.origin + "/auth/callback" : "";
  await requestAuth("recover?redirect_to=" + encodeURIComponent(redirectTo), {
    method: "POST",
    body: JSON.stringify({ email: normalisedEmail })
  });
}

/** Verify an email confirmation/recovery link, or validate an existing session. */
export async function completeSupabaseAuthCallback(): Promise<{
  authenticated: boolean;
  recovery: boolean;
  message: string;
}> {
  if (typeof window === "undefined") return { authenticated: false, recovery: false, message: "Open this link in your browser." };
  const config = getConfig();
  const callbackUrl = new URL(window.location.href);
  const query = callbackUrl.searchParams;
  const hash = new URLSearchParams(callbackUrl.hash.replace(/^#/, ""));
  const authError = query.get("error_description") || query.get("error") || hash.get("error_description") || hash.get("error");

  try {
    if (authError) throw new SupabaseAuthError(authError.replaceAll("+", " ").slice(0, 300));

    const tokenHash = query.get("token_hash");
    const type = query.get("type");
    let accessToken: string | null = null;
    let recovery = type === "recovery";

    if (tokenHash && type) {
      if (!["signup", "email", "recovery", "invite", "magiclink", "email_change"].includes(type)) {
        throw new SupabaseAuthError("This authentication link type is not supported. Request a fresh link from Kingsmen.");
      }
      const payload = await requestAuth("verify", {
        method: "POST",
        body: JSON.stringify({ token_hash: tokenHash, type })
      });
      const session = saveSession(payload, config);
      accessToken = session.access_token;
    } else if (hash.get("access_token") && hash.get("refresh_token")) {
      const payload: AuthPayload = {
        access_token: hash.get("access_token") ?? undefined,
        refresh_token: hash.get("refresh_token") ?? undefined,
        token_type: hash.get("token_type") ?? "bearer",
        expires_in: Number(hash.get("expires_in") ?? "3600")
      };
      const session = saveSession(payload, config);
      accessToken = session.access_token;
      recovery = hash.get("type") === "recovery";
    } else if (query.get("code")) {
      throw new SupabaseAuthError("This link uses a code-exchange flow not supported by this callback. Re-request the Kingsmen email confirmation link; no session was created.");
    } else {
      accessToken = await getSupabaseAccessToken();
    }

    if (!accessToken) {
      return {
        authenticated: false,
        recovery,
        message: "No valid sign-in session was found. The link may have expired or already been used; return to sign in and request a fresh link."
      };
    }

    const user = await fetchAuthUser(accessToken, config);
    const session = readSession(config);
    if (session) window.localStorage.setItem(config.storageKey, JSON.stringify({ ...session, user }));
    return {
      authenticated: true,
      recovery,
      message: recovery
        ? "The recovery link was verified and your account is signed in. No password has been changed on this page."
        : "Your email link has been verified and your Supabase session is active."
    };
  } finally {
    // Prevent access tokens and one-time confirmation hashes remaining in browser history.
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}


/** Update the password for the authenticated recovery session. */
export async function updateSupabasePassword(password: string): Promise<void> {
  if (password.length < 10) throw new SupabaseAuthError("Choose a password with at least 10 characters.");
  const accessToken = await getSupabaseAccessToken();
  if (!accessToken) throw new SupabaseAuthError("Your recovery session is missing or expired. Request a new password-reset email.");
  await requestAuth("user", {
    method: "PUT",
    headers: { Authorization: "Bearer " + accessToken },
    body: JSON.stringify({ password })
  });
}

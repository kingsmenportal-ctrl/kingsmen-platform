"use client";

const SESSION_KEY = "sb-euhubhhnumtibbyufghm-auth-token";
let refreshInFlight: Promise<FreshCandidateSession | null> | null = null;

export type FreshCandidateSession = {
  url: string;
  key: string;
  token: string;
};

type StoredSession = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  user?: { id?: string };
  [key: string]: unknown;
};

export async function getFreshCandidateSession(): Promise<FreshCandidateSession | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Kingsmen authentication is not configured for this deployment.");

  let session: StoredSession;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    session = JSON.parse(raw) as StoredSession;
  } catch {
    window.localStorage.removeItem(SESSION_KEY);
    return null;
  }
  if (!session.access_token || !session.refresh_token || !session.user?.id) {
    window.localStorage.removeItem(SESSION_KEY);
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof session.expires_at === "number" && session.expires_at > now + 60) {
    return { url, key, token: session.access_token };
  }

  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async (): Promise<FreshCandidateSession | null> => {
    const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
      cache: "no-store",
      redirect: "error"
    });
    if (!response.ok) {
      window.localStorage.removeItem(SESSION_KEY);
      return null;
    }
    const refreshed = await response.json() as StoredSession;
    if (!refreshed.access_token || !refreshed.refresh_token || !refreshed.user?.id) {
      window.localStorage.removeItem(SESSION_KEY);
      return null;
    }
    const expiresAt = typeof refreshed.expires_at === "number" ? refreshed.expires_at
      : now + (typeof refreshed.expires_in === "number" ? refreshed.expires_in : 3600);
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...refreshed, expires_at: expiresAt }));
    return { url, key, token: refreshed.access_token };
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}
}

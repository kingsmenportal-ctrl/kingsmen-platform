"use client";

import { useEffect, useState, type FormEvent } from "react";

const SESSION_KEY = "sb-euhubhhnumtibbyufghm-auth-token";
const PKCE_VERIFIER_KEY = "kingsmen-auth-pkce-verifier";
const PKCE_INTENT_KEY = "kingsmen-auth-pkce-intent";
type AuthSession = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  token_type?: string;
  user?: { id?: string; email?: string; email_confirmed_at?: string | null; [key: string]: unknown };
  [key: string]: unknown;
};
type Mode = "login" | "register" | "recover" | "reset";

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Kingsmen authentication is not configured for this deployment.");
  return { url, key };
}
async function authRequest(path: string, body: Record<string, unknown>) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error"
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const message = typeof data.msg === "string" ? data.msg
      : typeof data.message === "string" ? data.message
      : typeof data.error_description === "string" ? data.error_description
      : typeof data.error === "string" ? data.error
      : `Authentication request failed (${response.status}).`;
    throw new Error(message);
  }
  return data;
}
function saveSession(session: AuthSession) {
  if (!session.access_token || !session.refresh_token || !session.user?.id) {
    throw new Error("Authentication did not return a complete session. Check your email confirmation and sign in again.");
  }
  const expiresAt = typeof session.expires_at === "number"
    ? session.expires_at
    : Math.floor(Date.now() / 1000) + (typeof session.expires_in === "number" ? session.expires_in : 3600);
  window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, expires_at: expiresAt }));
}
function randomVerifier() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function challengeFor(verifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function exchangePkceCode(code: string, verifier: string) {
  return await authRequest("token?grant_type=pkce", { auth_code: code, code_verifier: verifier }) as AuthSession;
}
async function refreshSession(session: AuthSession) {
  if (!session.refresh_token) throw new Error("Your session has expired. Sign in again.");
  const data = await authRequest("token?grant_type=refresh_token", { refresh_token: session.refresh_token }) as AuthSession;
  saveSession(data);
  return data;
}

export default function CandidateLoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function processAuthRedirect() {
      const query = new URLSearchParams(window.location.search);
      const code = query.get("code");
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");
      const type = hash.get("type");
      try {
        if (code) {
          const verifier = window.localStorage.getItem(PKCE_VERIFIER_KEY);
          const intent = window.localStorage.getItem(PKCE_INTENT_KEY) ?? "signup";
          if (!verifier) throw new Error("The secure confirmation session is missing or expired. Restart the email confirmation or recovery flow.");
          const session = await exchangePkceCode(code, verifier);
          saveSession(session);
          window.localStorage.removeItem(PKCE_VERIFIER_KEY);
          window.localStorage.removeItem(PKCE_INTENT_KEY);
          window.history.replaceState(null, "", window.location.pathname);
          if (cancelled) return;
          if (intent === "recovery") {
            setEmail(typeof session.user?.email === "string" ? session.user.email : "");
            setMode("reset");
            setMessage("Email verified. Choose a new password below.");
          } else {
            window.location.assign("/candidate/profile");
          }
          return;
        }
        if (!accessToken || !refreshToken || !type || !["signup", "recovery", "magiclink", "email"].includes(type)) return;
        const { url, key } = config();
        const response = await fetch(`${url}/auth/v1/user`, {
          headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
          redirect: "error"
        });
        if (!response.ok) throw new Error("The email link is invalid or expired. Request a new link and try again.");
        const user = await response.json();
        const session: AuthSession = { access_token: accessToken, refresh_token: refreshToken, token_type: "bearer", user };
        saveSession(session);
        window.localStorage.removeItem(PKCE_VERIFIER_KEY);
        window.localStorage.removeItem(PKCE_INTENT_KEY);
        window.history.replaceState(null, "", window.location.pathname);
        if (cancelled) return;
        if (type === "recovery") {
          setEmail(typeof user.email === "string" ? user.email : "");
          setMode("reset");
          setMessage("Email verified. Choose a new password below.");
        } else {
          window.location.assign("/candidate/profile");
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "The email link could not be verified.");
      }
    }
    void processAuthRedirect();
    return () => { cancelled = true; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (mode !== "reset" && (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))) throw new Error("Enter a valid email address.");
      if (mode !== "recover" && password.length < 8) throw new Error("Use a password with at least 8 characters.");
      if (mode === "register") {
        if (name.trim().length < 2 || name.trim().length > 120) throw new Error("Enter your full name (2–120 characters).");
        const verifier = randomVerifier();
        const challenge = await challengeFor(verifier);
        window.localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
        window.localStorage.setItem(PKCE_INTENT_KEY, "signup");
        const data = await authRequest(`signup?redirect_to=${encodeURIComponent(`${window.location.origin}/candidate/login`)}`, {
          email: normalizedEmail,
          password,
          data: { display_name: name.trim(), app: "kingsmen-candidate-portal" },
          code_challenge: challenge,
          code_challenge_method: "s256"
        }) as AuthSession;
        if (data.access_token && data.refresh_token) {
          saveSession(data);
          window.localStorage.removeItem(PKCE_VERIFIER_KEY);
          window.localStorage.removeItem(PKCE_INTENT_KEY);
          window.location.assign("/candidate/profile");
          return;
        }
        setMessage("Registration request accepted. Check your email and confirm the address, then return here to sign in. Kingsmen will not link this account to an existing candidate record by email alone; identity linking may require authorised review.");
      } else if (mode === "login") {
        const data = await authRequest("token?grant_type=password", { email: normalizedEmail, password }) as AuthSession;
        saveSession(data);
        window.location.assign("/candidate/profile");
        return;
      } else if (mode === "recover") {
        const verifier = randomVerifier();
        const challenge = await challengeFor(verifier);
        window.localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
        window.localStorage.setItem(PKCE_INTENT_KEY, "recovery");
        const { url, key } = config();
        const response = await fetch(`${url}/auth/v1/recover?redirect_to=${encodeURIComponent(`${window.location.origin}/candidate/login`)}`, {
          method: "POST",
          headers: { apikey: key, "Content-Type": "application/json" },
          body: JSON.stringify({ email: normalizedEmail, code_challenge: challenge, code_challenge_method: "s256" }),
          cache: "no-store",
          redirect: "error"
        });
        if (!response.ok) throw new Error("Password recovery could not be requested. Check the address and try again.");
        setMessage("If the address is registered, Kingsmen has requested a password-recovery email.");
      } else {
        const stored = window.localStorage.getItem(SESSION_KEY);
        let session = stored ? JSON.parse(stored) as AuthSession : null;
        if (!session?.access_token) throw new Error("The recovery session is missing or expired. Request a new recovery email.");
        if (typeof session.expires_at === "number" && session.expires_at <= Math.floor(Date.now() / 1000) + 30) {
          session = await refreshSession(session);
        }
        const { url, key } = config();
        const response = await fetch(`${url}/auth/v1/user`, {
          method: "PUT",
          headers: { apikey: key, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
          cache: "no-store",
          redirect: "error"
        });
        const data = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Password could not be updated. Request a new recovery email.");
        window.localStorage.removeItem(SESSION_KEY);
        setPassword("");
        setMode("login");
        setMessage("Password updated. Sign in with your new password.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Authentication could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">Kingsmen One</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Candidate account</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Register or sign in to manage your reusable profile and prepare applications inside Kingsmen. Creating an account does not automatically link it to an existing candidate record or submit an application.</p>
        {mode !== "reset" ? <div className="mt-6 grid grid-cols-3 gap-2" aria-label="Authentication mode">
          {(["login", "register", "recover"] as const).map(value => (
            <button key={value} type="button" onClick={() => { setMode(value); setError(""); setMessage(""); }}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${mode === value ? "border-slate-950 bg-slate-950 text-white" : "border-slate-300 text-slate-700"}`}>
              {value === "login" ? "Sign in" : value === "register" ? "Register" : "Recover"}
            </button>
          ))}
        </div> : null}
        {error ? <div role="alert" className="mt-5 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</div> : null}
        {message ? <div role="status" className="mt-5 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</div> : null}
        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "register" ? <label className="block text-sm font-semibold text-slate-800">Full name
            <input required autoComplete="name" value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={120} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" />
          </label> : null}
          {mode !== "reset" ? <label className="block text-sm font-semibold text-slate-800">Email address
            <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={254} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" />
          </label> : <p className="text-sm text-slate-600">Resetting password for {email || "your account"}.</p>}
          {mode !== "recover" ? <label className="block text-sm font-semibold text-slate-800">{mode === "reset" ? "New password" : "Password"}
            <input required type="password" autoComplete={mode === "register" || mode === "reset" ? "new-password" : "current-password"} value={password} onChange={e => setPassword(e.target.value)} minLength={8} maxLength={128} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-normal" />
            <span className="mt-1 block text-xs font-normal text-slate-500">At least 8 characters. Use a unique password.</span>
          </label> : null}
          <button disabled={busy} type="submit" className="w-full rounded-xl bg-slate-950 px-5 py-3 font-bold text-white disabled:opacity-50">
            {busy ? "Please wait…" : mode === "login" ? "Sign in to Kingsmen" : mode === "register" ? "Create account" : mode === "recover" ? "Request recovery email" : "Update password"}
          </button>
        </form>
        <p className="mt-6 text-xs leading-5 text-slate-500">Identity verification and profile access are separate from authentication. If your account needs to be linked to a prior Kingsmen record, an authorised reviewer must verify that link. Never enter identity numbers or upload sensitive documents into this login form.</p>
      </section>
    </main>
  );
}

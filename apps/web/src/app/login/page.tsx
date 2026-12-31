"use client";

import { useState, type FormEvent } from "react";
import {
  requestSupabasePasswordRecovery,
  signInWithPassword,
  SupabaseAuthError
} from "@/lib/supabase-auth";

export default function LoginPage() {
  const [mode, setMode] = useState<"sign-in" | "recovery">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "recovery") {
        await requestSupabasePasswordRecovery(email);
        setNotice("If an account matches that address, Supabase will send a password-recovery link. Check your inbox and spam folder.");
      } else {
        await signInWithPassword(email, password);
        window.location.assign("/candidate/dashboard");
      }
    } catch (cause) {
      setError(cause instanceof SupabaseAuthError || cause instanceof Error
        ? cause.message
        : "Kingsmen could not complete the authentication request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-slate-900 sm:py-16">
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-800 bg-white shadow-2xl lg:grid-cols-[0.9fr_1.1fr]">
        <aside className="bg-slate-950 p-7 text-white sm:p-10">
          <a href="/" className="inline-flex items-center gap-3 no-underline">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-300 text-xl font-black text-slate-950">K</span>
            <span><strong className="block tracking-[0.2em]">KINGSMEN</strong><span className="mt-1 block text-xs text-slate-400">Your opportunity, connected</span></span>
          </a>
          <p className="mt-14 text-xs font-bold uppercase tracking-[0.22em] text-amber-300">Candidate access</p>
          <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">Continue your journey with confidence.</h1>
          <p className="mt-5 text-sm leading-7 text-slate-300">Sign in to access your saved profile, applications, private document records and verified identity-dependent services.</p>
          <div className="mt-8 rounded-2xl border border-slate-700 p-4 text-sm leading-6 text-slate-300">
            Signing in proves access to this account. It does not automatically verify a legacy Kingsmen candidate record or approve an application.
          </div>
        </aside>
        <section className="p-6 sm:p-10">
          <a href="/" className="text-sm font-semibold text-slate-500 hover:text-slate-950">← Kingsmen home</a>
          <h2 className="mt-8 text-2xl font-black">{mode === "sign-in" ? "Sign in" : "Reset your password"}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {mode === "sign-in" ? "Use the email address and password for your Kingsmen account." : "We will send a time-limited recovery link if the address belongs to an account."}
          </p>
          {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
          {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}
          <form onSubmit={submit} className="mt-6 space-y-5">
            <label className="grid gap-2 text-sm font-bold">Email address
              <input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
            </label>
            {mode === "sign-in" && <label className="grid gap-2 text-sm font-bold">Password
              <input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
            </label>}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-amber-200 transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60">
              {busy ? "Contacting Supabase Auth…" : mode === "sign-in" ? "Sign in securely" : "Send recovery link"}
            </button>
          </form>
          <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm">
            <button type="button" onClick={() => { setMode(mode === "sign-in" ? "recovery" : "sign-in"); setError(""); setNotice(""); }} className="font-semibold text-slate-600 underline underline-offset-4 hover:text-slate-950">
              {mode === "sign-in" ? "Forgot password?" : "Back to sign in"}
            </button>
            <a href="/register" className="font-bold text-slate-950 underline underline-offset-4">Create an account</a>
          </div>
          <p className="mt-8 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">Secure session handling uses the public Supabase anon key. No service-role key is sent to this browser.</p>
        </section>
      </div>
    </main>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { signUpWithPassword, SupabaseAuthError } from "@/lib/supabase-auth";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const result = await signUpWithPassword(email, password);
      if (result.authenticated) {
        window.location.assign("/candidate/profile");
        return;
      }
      setNotice("Your account request was accepted. Check your email for a confirmation link before signing in. If no message arrives, check your spam folder or contact support.");
    } catch (cause) {
      setError(cause instanceof SupabaseAuthError || cause instanceof Error
        ? cause.message
        : "Kingsmen could not complete account registration.");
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
          <p className="mt-14 text-xs font-bold uppercase tracking-[0.22em] text-amber-300">Create your account</p>
          <h1 className="mt-3 text-3xl font-black leading-tight sm:text-4xl">One account for a more connected journey.</h1>
          <p className="mt-5 text-sm leading-7 text-slate-300">Start with an authenticated account, then build your profile and use the authorised identity-review process if you need to link an existing candidate record.</p>
          <div className="mt-8 rounded-2xl border border-slate-700 p-4 text-sm leading-6 text-slate-300">Registration does not grant a paid package, verify candidate identity or submit an application.</div>
        </aside>
        <section className="p-6 sm:p-10">
          <a href="/" className="text-sm font-semibold text-slate-500 hover:text-slate-950">← Kingsmen home</a>
          <h2 className="mt-8 text-2xl font-black">Create account</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Use an email address you can access. Passwords must contain at least 10 characters.</p>
          {error && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{error}</p>}
          {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">{notice}</p>}
          <form onSubmit={submit} className="mt-6 space-y-5">
            <label className="grid gap-2 text-sm font-bold">Email address
              <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
            </label>
            <label className="grid gap-2 text-sm font-bold">Password
              <input type="password" autoComplete="new-password" required minLength={10} value={password} onChange={e => setPassword(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
            </label>
            <label className="grid gap-2 text-sm font-bold">Confirm password
              <input type="password" autoComplete="new-password" required minLength={10} value={confirm} onChange={e => setConfirm(e.target.value)} className="rounded-xl border border-slate-300 px-4 py-3 font-normal outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100" />
            </label>
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-slate-950 px-5 py-3.5 text-sm font-bold text-amber-200 transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60">
              {busy ? "Creating Supabase account…" : "Create Kingsmen account"}
            </button>
          </form>
          <p className="mt-5 text-sm text-slate-600">Already registered? <a href="/login" className="font-bold text-slate-950 underline underline-offset-4">Sign in</a></p>
          <p className="mt-8 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">The email confirmation URL must allow this site's /auth/callback path in Supabase Auth URL configuration.</p>
        </section>
      </div>
    </main>
  );
}

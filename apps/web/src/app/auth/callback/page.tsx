"use client";

import { useEffect, useState } from "react";
import { completeSupabaseAuthCallback, SupabaseAuthError } from "@/lib/supabase-auth";

export default function AuthCallbackPage() {
  const [status, setStatus] = useState<"working" | "ready" | "error">("working");
  const [message, setMessage] = useState("Verifying your secure Supabase authentication link…");
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    let active = true;
    void completeSupabaseAuthCallback().then(result => {
      if (!active) return;
      if (result.authenticated && result.recovery) {
        window.location.replace("/auth/reset-password?ready=1");
        return;
      }
      setStatus(result.authenticated ? "ready" : "error");
      setMessage(result.message);
    }).catch(cause => {
      if (!active) return;
      setStatus("error");
      setMessage(cause instanceof SupabaseAuthError || cause instanceof Error
        ? cause.message
        : "The authentication link could not be verified.");
    });
    return () => { active = false; };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <section className="w-full max-w-xl rounded-3xl border border-slate-800 bg-white p-7 shadow-2xl sm:p-10">
        <a href="/" className="text-xs font-black tracking-[0.24em] text-slate-500">KINGSMEN</a>
        <h1 className="mt-5 text-2xl font-black text-slate-950">Secure account verification</h1>
        <p role={status === "error" ? "alert" : "status"} className={"mt-4 rounded-xl border p-4 text-sm leading-6 " + (status === "error" ? "border-red-200 bg-red-50 text-red-900" : status === "ready" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50 text-slate-700")}>{message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {status === "ready" && <a href="/candidate/profile" className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-amber-200">Continue to my profile</a>}
          <a href="/login" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-800">Return to sign in</a>
          <a href="/candidate/identity-review" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-bold text-slate-800">Identity review</a>
        </div>
        <p className="mt-8 text-xs leading-5 text-slate-500">Auth confirmation proves control of the account email. It does not itself create or verify a candidate identity link.</p>
      </section>
    </main>
  );
}

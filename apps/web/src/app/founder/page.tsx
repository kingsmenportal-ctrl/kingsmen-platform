const operations = [
  { section: "Live operations", title: "Founder Control Plane", detail: "Queue age, failed work, escalations, source-ingestion health and release guardrails from the live N08 health service.", href: "/founder/control-plane", action: "Open control plane" },
  { section: "Live operations", title: "Source Intelligence and Provider Review", detail: "Inspect the source-review queue and run approved-source ingestion. Discovery does not publish unreviewed openings.", href: "/founder/providers", action: "Open source review" },
  { section: "Live operations", title: "Identity Review", detail: "Inspect private evidence, record evidence decisions and make reasoned candidate identity decisions through audited services.", href: "/founder/identity-review", action: "Open identity queue" },
  { section: "Release evidence", title: "Build Proof Centre", detail: "Inspect the existing build proof read model. A report is not a live deployment or production-readiness claim.", href: "/founder/build-proof", action: "Open build proof" },
  { section: "Release evidence", title: "Proof Centre", detail: "Review recorded runtime and validation evidence, including explicit production-readiness boundaries.", href: "/founder/proof-centre", action: "Open proof centre" },
  { section: "Release evidence", title: "Master Index", detail: "Review the platform-layer index. Use current run output and actual repository contents to validate recorded statuses.", href: "/founder/master-index", action: "Open master index" }
] as const;

const candidateJourney = [
  ["Reusable profile and consent", "/candidate/profile"],
  ["Identity review and recovery", "/candidate/identity-review"],
  ["Institution Finder", "/candidate/institutions"],
  ["Verified opportunity matches", "/candidate/opportunity-matches"],
  ["Saved opportunities", "/candidate/saved-opportunities"],
  ["Application preparation tracker", "/candidate/applications"],
  ["Private Document Vault", "/candidate/documents"],
  ["Plans and payment sandbox", "/candidate/finance"],
  ["Provider receipts and outcomes", "/candidate/outcomes"],
  ["Portal message centre", "/candidate/messages"],
  ["Support and escalation tickets", "/candidate/support"]
] as const;

export default function FounderHomePage() {
  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">KINGSMEN · FOUNDER OPERATIONS</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Platform command centre</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">
          One entry point for operations, trust review, release evidence and the candidate end-to-end journey. The services enforce their own permissions; this landing page does not grant founder or reviewer access.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <a href="/founder/control-plane" className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-bold text-slate-950">Live operations</a>
          <a href="/founder/proof-centre" className="rounded-xl border border-slate-500 px-5 py-3 text-sm font-semibold text-white">Release evidence</a>
        </div>
      </header>

      <section className="space-y-3">
        <div><h2 className="text-xl font-bold text-slate-950">Operations and governance</h2><p className="mt-1 text-sm text-slate-600">These links call authoritative backend services when opened. Read-only views never imply that a queued job ran or that an identity, source, payment or release was approved.</p></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {operations.map((item) => <article key={item.href} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-700">{item.section}</p>
            <h3 className="mt-2 text-lg font-bold text-slate-950">{item.title}</h3>
            <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{item.detail}</p>
            <a href={item.href} className="mt-5 inline-flex min-h-10 items-center self-start rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900">{item.action} <span aria-hidden="true" className="ml-2">→</span></a>
          </article>)}
        </div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-xl font-bold text-slate-950">Candidate journey verification</h2><p className="mt-1 text-sm text-slate-600">Use these routes to verify each candidate-facing part. Candidate-specific access and identity checks remain enforced by backend services.</p></div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {candidateJourney.map(([title, href]) => <a key={href} href={href} className="flex min-h-14 items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50"><span>{title}</span><span aria-hidden="true">→</span></a>)}
        </div>
      </section>

      <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
        <strong>Release boundary:</strong> this command centre centralises navigation; it is not proof of production readiness. Candidate routes depend on backend and storage configuration. The staging database, end-to-end two-candidate isolation, payment ITN, backup/restore, CI, review and deployment each require their own current evidence before launch.
      </aside>
    </main>
  );
}
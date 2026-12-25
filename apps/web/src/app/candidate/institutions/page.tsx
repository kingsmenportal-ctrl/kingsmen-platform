"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type StarterInstitution = { name: string; province: string; type: string; url: string };
type VerifiedProvider = {
  providerKey: string;
  name: string;
  type: string;
  province: string | null;
  officialUrl: string | null;
  confidenceBand: string;
  verificationStatus: string;
  directoryOnly: boolean;
  recommendationEligible: boolean;
  accreditationCheckRequired: boolean;
  recordUpdatedAt: string | null;
};
type DirectoryRecord = {
  key: string;
  name: string;
  province: string;
  type: string;
  url: string | null;
  source: "KINGS_MEN_REGISTER" | "STARTER_REFERENCE";
  verificationStatus: string;
  directoryOnly: boolean;
  accreditationCheckRequired: boolean;
  recordUpdatedAt?: string | null;
};

const institutions: StarterInstitution[] = [
  { name: "Cape Peninsula University of Technology", province: "Western Cape", type: "University of technology", url: "https://www.cput.ac.za/" },
  { name: "Central University of Technology", province: "Free State", type: "University of technology", url: "https://www.cut.ac.za/" },
  { name: "Durban University of Technology", province: "KwaZulu-Natal", type: "University of technology", url: "https://www.dut.ac.za/" },
  { name: "Mangosuthu University of Technology", province: "KwaZulu-Natal", type: "University of technology", url: "https://www.mut.ac.za/" },
  { name: "Nelson Mandela University", province: "Eastern Cape", type: "University", url: "https://www.mandela.ac.za/" },
  { name: "North-West University", province: "North West", type: "University", url: "https://www.nwu.ac.za/" },
  { name: "Rhodes University", province: "Eastern Cape", type: "University", url: "https://www.ru.ac.za/" },
  { name: "Sefako Makgatho Health Sciences University", province: "Gauteng", type: "University", url: "https://www.smu.ac.za/" },
  { name: "Sol Plaatje University", province: "Northern Cape", type: "University", url: "https://www.spu.ac.za/" },
  { name: "Stellenbosch University", province: "Western Cape", type: "University", url: "https://www.sun.ac.za/" },
  { name: "Tshwane University of Technology", province: "Gauteng", type: "University of technology", url: "https://www.tut.ac.za/" },
  { name: "University of Cape Town", province: "Western Cape", type: "University", url: "https://www.uct.ac.za/" },
  { name: "University of Fort Hare", province: "Eastern Cape", type: "University", url: "https://www.ufh.ac.za/" },
  { name: "University of Johannesburg", province: "Gauteng", type: "University", url: "https://www.uj.ac.za/" },
  { name: "University of KwaZulu-Natal", province: "KwaZulu-Natal", type: "University", url: "https://www.ukzn.ac.za/" },
  { name: "University of Limpopo", province: "Limpopo", type: "University", url: "https://www.ul.ac.za/" },
  { name: "University of Mpumalanga", province: "Mpumalanga", type: "University", url: "https://www.ump.ac.za/" },
  { name: "University of Pretoria", province: "Gauteng", type: "University", url: "https://www.up.ac.za/" },
  { name: "University of South Africa", province: "National / distance", type: "University", url: "https://www.unisa.ac.za/" },
  { name: "University of the Free State", province: "Free State", type: "University", url: "https://www.ufs.ac.za/" },
  { name: "University of the Western Cape", province: "Western Cape", type: "University", url: "https://www.uwc.ac.za/" },
  { name: "University of the Witwatersrand", province: "Gauteng", type: "University", url: "https://www.wits.ac.za/" },
  { name: "University of Venda", province: "Limpopo", type: "University", url: "https://www.univen.ac.za/" },
  { name: "University of Zululand", province: "KwaZulu-Natal", type: "University", url: "https://www.unizulu.ac.za/" },
  { name: "Vaal University of Technology", province: "Gauteng", type: "University of technology", url: "https://www.vut.ac.za/" },
  { name: "Walter Sisulu University", province: "Eastern Cape", type: "University", url: "https://www.wsu.ac.za/" }
];

const regulatorLinks = [
  { title: "DHET public university register", detail: "Confirm public-university status against the Department of Higher Education and Training.", url: "https://www.dhet.gov.za/SitePages/Universities.aspx" },
  { title: "DHET TVET college directory", detail: "Find public TVET colleges. Programme availability and intake must be checked with each college.", url: "https://www.dhet.gov.za/SitePages/TVETColleges.aspx" },
  { title: "DHET private higher-education register", detail: "Check registration before considering a private higher-education provider.", url: "https://www.dhet.gov.za/SitePages/DocRegisters.aspx" },
  { title: "CAO applications", detail: "For participating institutions, one CAO parent application can contain several child programme choices.", url: "https://www.cao.ac.za/" }
];

const providerTypeLabels: Record<string, string> = {
  UNIVERSITY: "University",
  TVET: "TVET college",
  PRIVATE_COLLEGE: "Private college",
  SETA: "SETA / skills authority",
  LEARNERSHIP_PROVIDER: "Learnership provider",
  EMPLOYER: "Employer",
  BURSARY_PROVIDER: "Bursary / funder",
  GOVERNMENT_AUTHORITY: "Government authority",
  QUALITY_AUTHORITY: "Quality / accreditation authority",
  ACCOMMODATION_PROVIDER: "Accommodation provider"
};

function normalizeName(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export default function CandidateInstitutionsPage() {
  const [query, setQuery] = useState("");
  const [province, setProvince] = useState("All provinces");
  const [kind, setKind] = useState("All types");
  const [verifiedProviders, setVerifiedProviders] = useState<VerifiedProvider[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState("");

  const loadVerifiedProviders = useCallback(async () => {
    setCatalogueLoading(true);
    setCatalogueError("");
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !anonKey) throw new Error("The Kingsmen provider catalogue is not configured in this deployment.");
      const response = await fetch(url.replace(/\/+$/, "") + "/functions/v1/candidate-institution-catalog", {
        method: "GET",
        headers: { apikey: anonKey },
        cache: "no-store"
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.ok !== true || body.schema !== "kingsmen.provider-directory.v2") {
        throw new Error(body.error || "The Kingsmen provider register is unavailable (" + response.status + ").");
      }
      setVerifiedProviders(Array.isArray(body.providers) ? body.providers : []);
    } catch (error) {
      setVerifiedProviders([]);
      setCatalogueError(error instanceof Error ? error.message : "The Kingsmen provider register could not be loaded.");
    } finally {
      setCatalogueLoading(false);
    }
  }, []);

  useEffect(() => { void loadVerifiedProviders(); }, [loadVerifiedProviders]);

  const records = useMemo<DirectoryRecord[]>(() => {
    const combined: DirectoryRecord[] = [
      ...verifiedProviders.map((item) => ({
        key: "register:" + item.providerKey,
        name: item.name,
        province: item.province || "Not recorded",
        type: providerTypeLabels[item.type] || item.type.replaceAll("_", " "),
        url: item.officialUrl,
        source: "KINGS_MEN_REGISTER" as const,
        verificationStatus: item.verificationStatus,
        directoryOnly: item.directoryOnly,
        accreditationCheckRequired: item.accreditationCheckRequired,
        recordUpdatedAt: item.recordUpdatedAt
      })),
      ...institutions.map((item) => ({
        key: "starter:" + item.name,
        name: item.name,
        province: item.province,
        type: item.type,
        url: item.url,
        source: "STARTER_REFERENCE" as const,
        verificationStatus: "STARTER_REFERENCE",
        directoryOnly: true,
        accreditationCheckRequired: false
      }))
    ];
    const unique = new Map<string, DirectoryRecord>();
    for (const item of combined) {
      const key = normalizeName(item.name);
      if (!unique.has(key)) unique.set(key, item);
    }
    return [...unique.values()];
  }, [verifiedProviders]);

  const filtered = useMemo(() => records.filter((item) =>
    (item.name.toLowerCase().includes(query.toLowerCase()) || item.province.toLowerCase().includes(query.toLowerCase())) &&
    (province === "All provinces" || item.province === province) &&
    (kind === "All types" || item.type === kind)
  ), [records, query, province, kind]);

  const provinces = useMemo(() => [...new Set(records.map((item) => item.province))].sort(), [records]);
  const types = useMemo(() => [...new Set(records.map((item) => item.type))].sort(), [records]);
  const registeredCount = records.filter((item) => item.source === "KINGS_MEN_REGISTER").length;
  const starterCount = records.filter((item) => item.source === "STARTER_REFERENCE").length;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-7 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-3xl bg-slate-950 p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">KINGSMEN · INSTITUTION FINDER</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">Find an institution or provider</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-200">
          This finder combines the Kingsmen provider register with clearly labelled starter references. Every record shows whether it is verified or directory-only and requires review. It is not a claim that a programme is open. Current intake, eligibility, deadlines, fees and source freshness must be checked per opportunity.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <a href="/candidate/dashboard" className="rounded-xl border border-slate-500 px-4 py-3 text-sm font-bold text-white">Candidate dashboard</a>
          <a href="/candidate/opportunity-matches" className="rounded-xl bg-amber-300 px-4 py-3 text-sm font-bold text-slate-950">Verified opportunity matches</a>
          <a href="/candidate/applications" className="rounded-xl border border-slate-500 px-4 py-3 text-sm font-semibold text-white">Application tracker</a>
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">Kingsmen provider directory records</p><p className="mt-1 text-3xl font-black">{catalogueLoading ? "—" : registeredCount}</p><p className="mt-2 text-xs text-slate-500">Verified and review-required records are explicitly distinguished.</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">University starter references</p><p className="mt-1 text-3xl font-black">{starterCount}</p><p className="mt-2 text-xs text-slate-500">Navigation references, not programme verification.</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">Displayed directory records</p><p className="mt-1 text-3xl font-black">{filtered.length}</p><p className="mt-2 text-xs text-slate-500">Filtered by name, province or provider type.</p></article>
      </section>

      {catalogueError && <section role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Live provider register unavailable</p><p className="mt-1">{catalogueError}</p><p className="mt-1">The starter university references and official regulator links remain available. No live registry result is inferred.</p><button type="button" onClick={() => void loadVerifiedProviders()} disabled={catalogueLoading} className="mt-3 rounded-lg border border-amber-400 px-3 py-2 font-semibold">{catalogueLoading ? "Refreshing…" : "Retry live register"}</button></section>}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="block text-sm font-semibold text-slate-800">Search name or province
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. Gauteng, Wits, TVET" className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" />
          </label>
          <label className="block text-sm font-semibold text-slate-800">Province
            <select value={province} onChange={(event) => setProvince(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 font-normal">
              <option>All provinces</option>
              {provinces.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-800">Provider type
            <select value={kind} onChange={(event) => setKind(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 font-normal">
              <option>All types</option>
              {types.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
        </div>
        <p className="text-sm text-slate-600" aria-live="polite">Showing {filtered.length} of {records.length} directory records.</p>
        {catalogueLoading && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Loading the Kingsmen provider directory…</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => <article key={item.key} className="flex flex-col rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-700">{item.type}</p>
            <h2 className="mt-2 font-bold text-slate-950">{item.name}</h2>
            <p className="mt-1 text-sm text-slate-600">{item.province}</p>
            <p className="mt-3 text-xs leading-5 text-slate-500">{item.source === "STARTER_REFERENCE" ? "Starter reference; verify institution status on the official regulator register." : item.directoryOnly ? "Directory-only record: current registration, programme scope and official source need review. Do not treat this as a recommendation." : "Verified and marked public-safe in the Kingsmen register. The record update time is not freshness proof for a programme intake."}
            {item.accreditationCheckRequired && <p className="mt-1 text-xs font-semibold text-amber-800">Provider/programme accreditation review required before recommendation.</p>}</p>
            {item.verificationStatus !== "STARTER_REFERENCE" && <p className="mt-1 text-xs text-slate-500">Register status: {item.verificationStatus.replaceAll("_", " ")}</p>}
            {item.recordUpdatedAt && item.source === "KINGS_MEN_REGISTER" && <p className="mt-1 text-xs text-slate-500">Registry record updated: {new Date(item.recordUpdatedAt).toLocaleString()}</p>}
            {item.url && <a className="mt-4 inline-flex min-h-10 items-center self-start rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white" href={item.url} target="_blank" rel="noopener noreferrer">Open official source ↗</a>}
          </article>)}
          {filtered.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-700 sm:col-span-2 lg:col-span-3">No register or starter record matches those filters. Clear the search or use the official registers below.</p>}
        </div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-xl font-bold text-slate-950">Official registers and application routes</h2><p className="mt-1 text-sm text-slate-600">Use the authoritative register to validate provider registration. A regulator record is not proof of a current open programme.</p></div>
        <div className="grid gap-3 md:grid-cols-2">
          {regulatorLinks.map((item) => <article key={item.title} className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-slate-950">{item.title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{item.detail}</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex font-semibold text-slate-900 underline underline-offset-4">Open official source ↗</a>
          </article>)}
        </div>
      </section>

      <aside className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950">
        <strong>Application integrity:</strong> Opening an institution website is not an application submitted through Kingsmen. Only an approved opportunity target can seed a Kingsmen parent application. CAO remains one parent application with programme choices as child records. No programme opening, deadline, eligibility, fee, submission or outcome is inferred by this directory.
      </aside>
    </main>
  );
}
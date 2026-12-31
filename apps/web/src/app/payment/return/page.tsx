export default function PaymentReturnPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-12">
      <section className="rounded-3xl border border-slate-200 bg-white p-7 sm:p-9">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Kingsmen · Payment confirmation</p>
        <h1 className="mt-3 text-3xl font-black text-slate-950">Checkout return received</h1>
        <p className="mt-4 text-sm leading-6 text-slate-700">
          Returning from PayFast is not proof that a payment settled. Kingsmen only recognises payment after a validated server-to-server payment notification or an authorised finance review. This page does not set an order to paid.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/candidate/finance" className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white">Review plans and payment status</a>
          <a href="/candidate/support" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-800">Contact Kingsmen support</a>
        </div>
      </section>
    </main>
  );
}
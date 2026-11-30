"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "@/lib/client/api";
import { usd, type UsageSummary } from "@/lib/gemini/spend";

type Setup = {
  geminiKey: boolean;
  tier: "paid" | "free";
  model: string;
  modelName: string;
  modelKnown: boolean;
  modelFromEnv: boolean;
  inputPerMillion: number | null;
  outputPerMillion: number | null;
  gameEstimateUsd: number | null;
  gameEstimateNote: string | null;
  clubPassword: boolean;
  adminPassword: boolean;
  ownerCode: boolean;
  videoHandoff: "token" | "presigned" | "none";
};
type Club = { teams: number; games: number; analyzed: number; beingAnalyzed: number } | null;
type Payload = { summary: UsageSummary | null; needsMigration: boolean; club: Club; setup: Setup };

const LOW_CREDIT_USD = 2;
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: "warn" | "bad" }) {
  const border = tone === "bad" ? "border-danger" : tone === "warn" ? "border-warning-border" : "border-border";
  const bg = tone === "bad" ? "bg-warning-bg" : tone === "warn" ? "bg-warning-bg" : "bg-surface";
  return (
    <div className={`min-w-0 rounded-[0.875rem] border ${border} ${bg} p-4`}>
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-danger" : ""}`}>{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <span aria-hidden className={`mt-0.5 inline-block w-4 shrink-0 text-center font-semibold ${ok ? "text-dot-done" : "text-danger"}`}>
        {ok ? "✓" : "✗"}
      </span>
      <span>
        {label}
        {detail && <span className="text-muted"> · {detail}</span>}
      </span>
    </li>
  );
}

function CreditForm({ kind, title, hint, button, onDone }: { kind: "top_up" | "balance_check"; title: string; hint: string; button: string; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value < 0) {
      setProblem("Enter an amount in dollars, like 10 or 7.25.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await api("/api/admin/credit", { body: { kind, amount_usd: value, ...(note.trim() ? { note: note.trim() } : {}) } });
      setAmount("");
      setNote("");
      onDone();
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : "Couldn't save that. Try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} noValidate className="min-w-0 rounded-[0.875rem] border border-border bg-surface p-4">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block w-28">
          <span className="label">Amount ($)</span>
          <input className="field tabular-nums" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10.00" />
        </label>
        <label className="block min-w-0 flex-1 basis-40">
          <span className="label">Note (optional)</span>
          <input className="field" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === "top_up" ? "e.g. first $10" : "e.g. from AI Studio"} />
        </label>
        <button type="submit" className="btn btn-secondary" disabled={busy}>
          {busy ? "Saving…" : button}
        </button>
      </div>
      <p role="alert" className="mt-2 min-h-5 text-sm text-danger">
        {problem}
      </p>
    </form>
  );
}

/** The Admin "Gemini credit and spend" boxes. Every number is worked out in code from the tracked requests (lib/gemini/spend.ts). */
export function GeminiSpend() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Payload>("/api/admin/usage"));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't load the spend numbers.");
    }
  }, []);
  useEffect(() => {
    // Initial load from the server; setState happens after the await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading spend…</p>;

  const { summary, setup, club, needsMigration } = data;
  const left = summary?.credit.estimatedLeftUsd ?? null;
  const leftTone = left === null ? undefined : left <= 0 ? "bad" : left < LOW_CREDIT_USD ? "warn" : undefined;

  return (
    <div className="space-y-6">
      {needsMigration && (
        <p role="status" className="rounded-[0.75rem] border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-text">
          Spend tracking isn&apos;t set up yet. Run <span className="font-medium">0008_usage_and_credit.sql</span> (in the repo&apos;s supabase/migrations folder) in the Supabase SQL editor, then reload this page. Until then nothing is counted.
        </p>
      )}

      {left !== null && left <= 0 && (
        <p role="alert" className="rounded-[0.75rem] border border-danger bg-warning-bg px-4 py-3 text-sm font-medium text-danger">
          Credit is probably used up. Analyses will stop with a &quot;Gemini credit is used up&quot; message. Add credit in Google AI Studio, then record it below.
        </p>
      )}
      {left !== null && left > 0 && left < LOW_CREDIT_USD && (
        <p role="status" className="rounded-[0.75rem] border border-warning-border bg-warning-bg px-4 py-3 text-sm font-medium text-warning-text">
          Credit is running low: about {usd(left)} left, which is roughly {setup.gameEstimateUsd ? Math.max(0, Math.floor(left / setup.gameEstimateUsd)) : "a few"} full games.
        </p>
      )}

      {summary && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile
            label="Credit left (estimate)"
            value={left === null ? "Not set" : usd(left)}
            tone={leftTone}
            sub={left === null ? "Record your balance or a top-up below." : summary.credit.lastCheck ? `From the ${usd(summary.credit.lastCheck.amountUsd)} balance on ${when(summary.credit.lastCheck.at)}, plus top-ups, minus spend since.` : "Top-ups minus spend."}
          />
          <Tile label="Total spent" value={usd(summary.totals.costUsd)} sub={summary.trackingSince ? `Counted since ${when(summary.trackingSince)}. Earlier runs aren't included.` : "Nothing counted yet."} />
          <Tile label="Spent this month" value={usd(summary.windows.monthUsd)} sub={`Today ${usd(summary.windows.todayUsd)} · last 7 days ${usd(summary.windows.last7Usd)}`} />
          <Tile label="Credit added" value={usd(summary.credit.totalLoadedUsd)} sub={`${summary.credit.log.filter((c) => c.kind === "top_up").length} top-up${summary.credit.log.filter((c) => c.kind === "top_up").length === 1 ? "" : "s"} recorded`} />
          <Tile label="Requests counted" value={summary.totals.runs.toLocaleString()} sub={`${(summary.totals.inputTokens / 1e6).toFixed(2)}M tokens in · ${(summary.totals.outputTokens / 1e6).toFixed(2)}M out`} />
          <Tile label="Model in use" value={setup.modelName} sub={setup.inputPerMillion !== null ? `$${setup.inputPerMillion.toFixed(2)} in / $${setup.outputPerMillion!.toFixed(2)} out per 1M tokens${setup.modelFromEnv ? " · set by GEMINI_MODEL" : ""}` : "Price unknown for this model"} />
          <Tile label="One full game (estimate)" value={setup.gameEstimateUsd === null ? "?" : usd(setup.gameEstimateUsd)} sub={setup.gameEstimateNote ?? undefined} />
          {club && <Tile label="Games analyzed" value={`${club.analyzed} of ${club.games}`} sub={`${club.beingAnalyzed} being analyzed now · ${club.teams} teams`} />}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <CreditForm kind="balance_check" title="Set the balance from Google" hint="Open Google AI Studio, find your remaining credit under Billing, and type it here. This is the most accurate starting point; do it after any top-up." button="Save balance" onDone={load} />
        <CreditForm kind="top_up" title="I added credit" hint="Type the amount you just loaded, so the estimate goes up by that much." button="Add credit" onDone={load} />
      </div>

      <p className="max-w-[44rem] text-sm text-muted">
        Google&apos;s own console is the real balance: the app can&apos;t read it. These numbers are worked out here from each request&apos;s token count and the model&apos;s published price, so they can differ by a few cents, and Google&apos;s billing lags about ten minutes. Only the numbers are stored, never video, prompts or names.
      </p>

      <section>
        <h3 className="font-semibold">Setup checks</h3>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          <Check ok={setup.geminiKey} label="Gemini key is set" />
          <Check ok={setup.tier === "paid"} label={setup.tier === "paid" ? "Paid tier (no student-footage warning)" : "Free tier: the student-footage warning is showing"} detail={setup.tier === "paid" ? undefined : "set GEMINI_TIER=paid once credit is loaded"} />
          <Check ok={setup.modelKnown} label={`Model: ${setup.modelName}`} detail={setup.modelKnown ? (setup.modelFromEnv ? "from GEMINI_MODEL, overrides every sport's default" : "each sport's default") : "not in the price list, so costs are approximate"} />
          <Check ok={setup.clubPassword} label="Club password is set" />
          <Check ok={setup.adminPassword} label="Admin password is set" />
          <Check ok={setup.videoHandoff !== "none"} label={setup.videoHandoff === "none" ? "Video upload: no Blob store connected" : "Video upload store is connected"} />
          <Check ok={setup.ownerCode} label={setup.ownerCode ? "Owner code is set (real-video test below)" : "Owner code not set (real-video test is off)"} />
          <Check ok={!needsMigration} label="Spend tracking tables exist" detail={needsMigration ? "run migration 0008" : undefined} />
        </ul>
      </section>

      {summary && summary.totals.runs > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Where the money went</summary>
          <div className="mt-3 grid gap-6 md:grid-cols-2">
            <table className="w-full border-collapse tabular-nums">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.04em] text-muted">
                  <th className="py-1.5 pr-2">What</th>
                  <th className="py-1.5 pr-2 text-right">Requests</th>
                  <th className="py-1.5 text-right">Cost</th>
                </tr>
              </thead>
              <tbody>
                {summary.byKind.map((k) => (
                  <tr key={k.kind} className="border-t border-border">
                    <td className="py-1.5 pr-2">{k.label}</td>
                    <td className="py-1.5 pr-2 text-right">{k.runs}</td>
                    <td className="py-1.5 text-right">{usd(k.costUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="w-full border-collapse tabular-nums">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.04em] text-muted">
                  <th className="py-1.5 pr-2">Day (last 14)</th>
                  <th className="py-1.5 pr-2 text-right">Requests</th>
                  <th className="py-1.5 text-right">Cost</th>
                </tr>
              </thead>
              <tbody>
                {summary.byDay.map((d) => (
                  <tr key={d.day} className="border-t border-border">
                    <td className="py-1.5 pr-2">{d.day}</td>
                    <td className="py-1.5 pr-2 text-right">{d.runs}</td>
                    <td className="py-1.5 text-right">{usd(d.costUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {summary && summary.credit.log.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Credit log</summary>
          <ul className="mt-3 divide-y divide-border rounded-[0.75rem] border border-border">
            {summary.credit.log.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 tabular-nums">
                <span>
                  {c.kind === "top_up" ? "Added" : "Balance set to"} {usd(c.amountUsd)}
                  {c.note ? <span className="text-muted"> · {c.note}</span> : null}
                </span>
                <span className="text-muted">{when(c.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

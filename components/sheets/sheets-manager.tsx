"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { mergeForSave, normalizeName } from "@/lib/season-sheets/merge";
import { checkTable } from "@/lib/season-sheets/parse-xlsx";
import type { SheetGame } from "@/lib/season-sheets/metrics";
import { CONTEXTS, KIND_LABEL, LINE_KEYS, type SheetGameDraft, type SheetKind, type SheetLine, type SheetTable } from "@/lib/season-sheets/types";
import { SheetGraphs } from "./sheet-graphs";

const MAX_TOTAL_BYTES = 3_000_000;
const COLS: { key: "possessions" | (typeof LINE_KEYS)[number]; head: string }[] = [
  { key: "possessions", head: "Poss. #" },
  { key: "fg2a", head: "2P att" },
  { key: "fg2m", head: "2P made" },
  { key: "fg3a", head: "3P att" },
  { key: "fg3m", head: "3P made" },
  { key: "fta", head: "FT att" },
  { key: "ftm", head: "FT made" },
  { key: "oreb", head: "Reb off" },
  { key: "dreb", head: "Reb def" },
  { key: "ast", head: "Ast" },
  { key: "stl", head: "Stl" },
  { key: "blk", head: "Blk" },
  { key: "tov", head: "TO" },
  { key: "fouls", head: "Fouls" },
  { key: "points", head: "Points" },
];
const ACCEPT = ".xlsx,.pdf,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function mediaTypeOf(f: File): string {
  if (f.type) return f.type;
  return f.name.toLowerCase().endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : f.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "";
}

function TableEditor({ kind, table, onChange }: { kind: SheetKind; table: SheetTable; onChange: (t: SheetTable) => void }) {
  function set(c: (typeof CONTEXTS)[number], key: keyof SheetLine, text: string) {
    const n = text.trim() === "" ? null : Number(text);
    const value = n === null || !Number.isFinite(n) || n < 0 || n > 2000 ? null : n;
    onChange({ ...table, [c]: { ...table[c], [key]: value } });
  }
  return (
    <div>
      <h4 className="text-sm font-semibold">{KIND_LABEL[kind]}</h4>
      <div className="mt-1 overflow-x-auto rounded-[0.5rem] border border-border">
        <table className="border-collapse text-center text-xs tabular-nums">
          <thead className="bg-surface-sunken text-muted">
            <tr>
              <th className="px-1.5 py-1">vs</th>
              {COLS.map((c) => (
                <th key={c.key} className="whitespace-nowrap px-1 py-1 font-medium">{c.head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {CONTEXTS.map((c) => (
              <tr key={c} className="border-t border-border">
                <td className="px-2 py-1 text-base font-bold">{c}</td>
                {COLS.map((col) => (
                  <td key={col.key} className="px-0.5 py-0.5">
                    <input
                      aria-label={`${KIND_LABEL[kind]} ${c} ${col.head}`}
                      inputMode="numeric"
                      className="w-12 rounded border border-border bg-surface px-1 py-1 text-center"
                      value={table[c][col.key] ?? ""}
                      onChange={(e) => set(c, col.key, e.target.value)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Upload the club's Offense / Defense sheets (the downloaded Excel file, or pictures), check what was read, save, and see the season graphs. */
export function SheetsManager({ teamId, games, hiddenAi = 0, canUpload = true }: { teamId: string; games: SheetGame[]; /** Analyzed games left out of the graphs because an uploaded sheet already covers that opponent. */ hiddenAi?: number; /** Uploading saves to the current season only, so it is off while an older season is shown. */ canUpload?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [pasted, setPasted] = useState<File[]>([]);
  const [drafts, setDrafts] = useState<SheetGameDraft[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const uploaded = games.filter((g) => g.source === "sheet");

  async function read(files: ArrayLike<File> | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setNotes([]);
    setDone(null);
    const list = Array.from(files);
    if (list.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return setError("Those files are too big together. Use files under 3 MB in total, or upload them one at a time.");
    if (list.length > 10) return setError("Upload up to 10 files at a time.");
    const bad = list.find((f) => !mediaTypeOf(f));
    if (bad) return setError("Use an Excel (.xlsx) file, a PDF or a picture.");
    setReading(true);
    try {
      const out = await api<{ games: SheetGameDraft[]; notes: string[] }>("/api/season-sheets/read", {
        method: "POST",
        body: { team_id: teamId, files: await Promise.all(list.map(async (f) => ({ mediaType: mediaTypeOf(f), data: toBase64(await f.arrayBuffer()) }))) },
      });
      setDrafts(out.games);
      setNotes(out.notes);
      setPasted([]);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Couldn't read those files.");
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  });
  // Paste a copied picture (Ctrl/Cmd+V) anywhere on the page.
  useEffect(() => {
    if (!canUpload) return;
    function onPaste(e: ClipboardEvent) {
      const pics = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (pics.length === 0) return;
      e.preventDefault();
      setPasted((cur) => [...cur, ...pics].slice(0, 10));
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [canUpload]);

  const saved = new Map(uploaded.map((g) => [normalizeName(g.label), g]));
  const statusOf = (d: SheetGameDraft) => mergeForSave(saved.get(normalizeName(d.label)), d).status;
  const toSave = (drafts ?? []).filter((d) => d.label.trim() !== "" && statusOf(d) !== "same");

  const labels = (drafts ?? []).map((d) => d.label.trim().toLowerCase());
  const problems = !drafts ? [] : drafts.flatMap((d, i) => [...(d.label.trim() === "" ? ["Every game needs a name."] : []), ...(labels.indexOf(d.label.trim().toLowerCase()) !== i ? ["Two games have the same name."] : [])]);

  async function save() {
    if (!drafts || problems.length) return;
    setSaving(true);
    setError(null);
    try {
      const r = await api<{ added: number; updated: number; unchanged: number }>("/api/season-sheets/save", { method: "POST", body: { team_id: teamId, games: toSave.map((d) => ({ label: d.label.trim(), offense: d.offense, defense: d.defense })) } });
      setDone(`Saved: ${r.added} added, ${r.updated} updated${r.unchanged ? `, ${r.unchanged} already up to date` : ""}.`);
      setDrafts(null);
      setNotes([]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(g: SheetGame) {
    if (!window.confirm(`Remove "${g.label}" from the season sheets?`)) return;
    try {
      await api(`/api/season-sheets/${g.id}?team_id=${teamId}`, { method: "DELETE" });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't remove it.");
    }
  }

  return (
    <div className="space-y-8">
      {canUpload && (
        <section>
          <h3 className="text-lg font-semibold tracking-[-0.01em]">Add or update your game sheets</h3>
          <p className="mt-1 text-sm text-muted">
            In Google Sheets use File, Download, Microsoft Excel (.xlsx), then upload it here: each tab becomes one game. You can upload the whole sheet again any time: new games are added, changed games are updated, and games that haven&apos;t changed are left alone. You can also upload a picture or PDF of a tab, or paste copied pictures here, up to 10 (Ctrl+V on Windows, Cmd+V on Mac), and the AI reads the numbers off it. Nothing is saved until you check the numbers and press Save, and the files are never kept.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <input ref={input} id="sheet-files" type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => void read(e.target.files)} />
            <label htmlFor="sheet-files" className={`btn btn-primary cursor-pointer ${reading ? "pointer-events-none opacity-60" : ""}`}>
              {reading ? "Reading…" : "Upload the sheet (Excel, picture or PDF)"}
            </label>
          </div>
          {pasted.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p role="status" className="text-sm">{pasted.length} pasted picture{pasted.length === 1 ? "" : "s"} ready (up to 10). Paste more, or read them now.</p>
              <button type="button" className="btn btn-primary" disabled={reading} onClick={() => void read(pasted)}>{reading ? "Reading…" : `Read ${pasted.length === 1 ? "the picture" : `the ${pasted.length} pictures`}`}</button>
              <button type="button" className="btn btn-secondary" disabled={reading} onClick={() => setPasted([])}>Clear</button>
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-sm text-warning-text">{error}</p>}
          {done && <p role="status" className="mt-3 text-sm font-medium">{done}</p>}
          {notes.map((n) => (
            <p key={n} role="status" className="mt-3 text-sm text-muted">{n}</p>
          ))}
        </section>
      )}

      {drafts && (
        <section aria-label="Check the numbers" className="space-y-6">
          <h3 className="text-lg font-semibold tracking-[-0.01em]">Check the numbers</h3>
          <p className="text-sm text-muted">Fix anything that was read wrong. A blank box means blank or unreadable, not zero. Team totals are added up for you.</p>
          {drafts.length === 0 && <p className="text-sm text-muted">No game was found in what you uploaded.</p>}
          {drafts.length > 0 && toSave.length === 0 && drafts.every((d) => d.label.trim() !== "") && <p role="status" className="text-sm font-medium">Everything in this file is already saved. Nothing has changed.</p>}
          {drafts.map((d, i) => {
            const update = (patch: Partial<SheetGameDraft>) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, ...patch } : x)));
            const flags = [...d.flags, ...(d.offense ? checkTable(d.offense, "Offense", d.label || "This game") : []), ...(d.defense ? checkTable(d.defense, "Defense", d.label || "This game") : [])];
            const status = d.label.trim() === "" ? null : statusOf(d);
            return (
              <div key={i} className="space-y-3 rounded-[1rem] border border-border bg-surface p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <label className="text-sm font-medium">
                    Game name
                    <input className="mt-1 block w-64 max-w-full rounded-[0.5rem] border border-border bg-surface px-2.5 py-2" maxLength={80} value={d.label} placeholder="e.g. Port Washington 1" onChange={(e) => update({ label: e.target.value })} />
                  </label>
                  <div className="flex items-center gap-3">
                    {status && (
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${status === "same" ? "border-border-strong text-muted" : "border-accent text-accent"}`}>
                        {status === "new" ? "New game" : status === "changed" ? "Updates a saved game" : "No change"}
                      </span>
                    )}
                    <button type="button" className="btn btn-ghost min-h-10 text-sm" onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}>
                      Leave this game out
                    </button>
                  </div>
                </div>
                {flags.length > 0 && (
                  <ul role="status" className="space-y-1 rounded-[0.5rem] border border-warning-border bg-warning-bg px-3 py-2 text-sm text-warning-text">
                    {flags.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                )}
                {d.offense && <TableEditor kind="offense" table={d.offense} onChange={(t) => update({ offense: t })} />}
                {d.defense && <TableEditor kind="defense" table={d.defense} onChange={(t) => update({ defense: t })} />}
              </div>
            );
          })}
          {problems.length > 0 && <p role="alert" className="text-sm text-warning-text">{[...new Set(problems)].join(" ")}</p>}
          <div className="flex flex-wrap gap-3">
            {toSave.length > 0 && (
              <button type="button" className="btn btn-primary" disabled={saving || problems.length > 0} onClick={() => void save()}>
                {saving ? "Saving…" : `Save ${toSave.length} ${toSave.length === 1 ? "game" : "games"}`}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setDrafts(null)}>
              {toSave.length > 0 ? "Cancel" : "Done"}
            </button>
          </div>
        </section>
      )}

      {games.length > 0 && (
        <section>
          <h3 className="text-lg font-semibold tracking-[-0.01em]">Games in this section <span className="text-base font-medium text-muted tabular-nums">({games.length})</span></h3>
          <ul className="mt-3 divide-y divide-border rounded-[0.75rem] border border-border">
            {[...games].sort((a, b) => a.position - b.position).map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="font-medium">{g.label}</span>
                <span className="flex items-center gap-3 text-muted">
                  {g.source === "ai" ? "Filled in from the analyzed game" : `${g.offense ? "Offense" : ""}${g.offense && g.defense ? " + " : ""}${g.defense ? "Defense" : ""}`}
                  {g.source === "sheet" && canUpload && (
                    <button type="button" className="min-h-9 text-sm text-warning-text underline" onClick={() => void remove(g)}>
                      Remove
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {hiddenAi > 0 && <p className="mt-2 text-xs text-muted">{hiddenAi} analyzed {hiddenAi === 1 ? "game isn't" : "games aren't"} listed because an uploaded sheet with the same opponent name already covers {hiddenAi === 1 ? "it" : "them"}.</p>}
        </section>
      )}

      {games.length === 0 ? <p className="text-sm text-muted">No game sheets yet.</p> : <SheetGraphs games={games} />}
    </div>
  );
}

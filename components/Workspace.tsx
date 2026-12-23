"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Header from "./Header";
import { Analysis, Item, Status } from "@/lib/types";
import { TYPES } from "@/lib/checklists";
import { SAMPLES } from "@/lib/samples";
import { analyze } from "@/lib/engine";
import {
  buildAll, buildBrief, buildChecklist, buildChecklistText, buildQuestions, questionsToText, visibleItems,
} from "@/lib/derive";

type Tab = "lanes" | "brief" | "checklist" | "questions";
interface Saved { id: string; title: string; at: number; analysis: Analysis; items: Item[] }

const KEY = "briefready.saved.v1";
const loadSaved = (): Saved[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
};
const store = (xs: Saved[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(xs.slice(0, 12)));
  } catch {
    /* storage full or blocked: the app still works, it just does not remember */
  }
};

const LANES: { status: Status; title: string; hint: string; chip: string; bar: string }[] = [
  { status: "CONFIRMED", title: "Confirmed", hint: "The client said it clearly.", chip: "bg-status-confirmed-bg text-status-confirmed-fg", bar: "border-l-status-confirmed-bg" },
  { status: "UNCLEAR", title: "Unclear", hint: "Mentioned, but vague, relative or unsure.", chip: "bg-status-unclear-bg text-status-unclear-fg", bar: "border-l-status-unclear-bg" },
  { status: "MISSING", title: "Missing", hint: "Not said, but this kind of project needs it.", chip: "bg-status-missing-bg text-status-missing-fg", bar: "border-l-status-missing-bg" },
];
const MARK: Record<string, string> = {
  CONFIRMED: "bg-status-confirmed-bg text-status-confirmed-fg",
  UNCLEAR: "bg-status-unclear-bg text-status-unclear-fg",
};

const field = "rounded bg-dark-surface-container border border-dark-outline-variant px-gutter-md py-gutter-xs text-label-lg font-label text-dark-on-surface focus:border-dark-primary focus:ring-1 focus:ring-dark-primary";
const btn = "inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-dark-surface-container-low text-dark-on-surface border border-dark-outline-variant hover:bg-dark-surface-container-high transition-colors duration-state-change font-label text-label-lg";
const btnPrimary = "inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-dark-primary text-dark-on-primary hover:bg-light-inverse-primary transition-colors duration-state-change font-label text-label-lg disabled:opacity-60 disabled:cursor-wait";
const card = "bg-dark-surface-container-low border border-dark-outline-variant rounded-md";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }
}

function CopyButton({ text, label, icon = "content_copy" }: { text: string; label: string; icon?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={btn}
      onClick={async () => {
        if (await copy(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      <span className="material-symbols-outlined text-body-md" aria-hidden="true">{done ? "check" : icon}</span>
      {done ? "Copied" : label}
    </button>
  );
}

const titleOf = (a: Analysis) => {
  const d = a.items.find((i) => i.slotId === "deliverable" && i.quote);
  const t = (d?.quote ?? a.text).trim();
  return t.length > 48 ? t.slice(0, 45) + "..." : t[0].toUpperCase() + t.slice(1);
};

export default function Workspace() {
  const params = useSearchParams();
  const [view, setView] = useState<"requests" | "review">("requests");
  const [text, setText] = useState("");
  const [type, setType] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [curId, setCurId] = useState<string | null>(null);
  const [a, setA] = useState<Analysis | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [tab, setTab] = useState<Tab>("lanes");
  const [hot, setHot] = useState<string | null>(null);
  const [brief, setBrief] = useState("");
  const [briefDirty, setBriefDirty] = useState(false);
  const [qtext, setQtext] = useState("");
  const [qDirty, setQDirty] = useState(false);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    setSaved(loadSaved());
    setLoaded(true);
    if (params.get("sample")) setText(SAMPLES[0].text);
  }, [params]);
  useEffect(() => {
    if (loaded) store(saved);
  }, [saved, loaded]);
  // keep the saved copy in step with the user's edits
  useEffect(() => {
    if (!curId) return;
    setSaved((xs) => xs.map((s) => (s.id === curId ? { ...s, items } : s)));
  }, [items, curId]);

  const vis = useMemo(() => visibleItems(items), [items]);
  const checklist = useMemo(() => (a ? buildChecklist(a.slots, items) : []), [a, items]);
  useEffect(() => {
    if (a && !briefDirty) setBrief(buildBrief(a, items));
  }, [a, items, briefDirty]);
  useEffect(() => {
    if (a && !qDirty) setQtext(questionsToText(buildQuestions(items)));
  }, [a, items, qDirty]);

  function open(an: Analysis, its: Item[], id: string | null) {
    setA(an);
    setItems(its);
    setCurId(id);
    setBriefDirty(false);
    setQDirty(false);
    setDone({});
    setTab("lanes");
    setNoteOpen(false);
    setView("review");
    window.scrollTo({ top: 0 });
  }

  async function run(src = text, typeOverride = type) {
    setError("");
    if (src.trim().length < 10) {
      setError("Please paste a project request first (at least a sentence).");
      return;
    }
    setBusy(true);
    let result: Analysis | null = null;
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: src, type: typeOverride || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      result = data as Analysis;
    } catch (e) {
      if (e instanceof TypeError) {
        // Server unreachable: the rule-based engine also runs in the browser.
        const local = analyze(src.trim(), { type: typeOverride || undefined });
        result = {
          ...local,
          stats: { mode: "rules", quotesChecked: local.items.filter((i) => i.quote).length, dropped: 0, demoted: 0, note: "Server not reachable, so the rule-based engine ran in your browser." },
        };
      } else setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
    if (result) {
      const id = `r${Date.now()}`;
      setSaved((xs) => [{ id, title: titleOf(result!), at: Date.now(), analysis: result!, items: result!.items }, ...xs].slice(0, 12));
      open(result, result.items, id);
    }
  }

  const update = (id: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  const add = (status: Status, t = "", label = "Added by you") =>
    setItems((xs) => [...xs, { id: `u${Date.now()}`, text: t, label, kind: "Other", status, source: "user", edited: true, rank: 400 }]);

  // Highlighted original message. Spans are walked in order; overlaps are skipped.
  const marked = useMemo(() => {
    if (!a) return null;
    const spans = vis.filter((i) => i.start !== undefined && i.status !== "MISSING").sort((x, y) => x.start! - y.start!);
    const out: React.ReactNode[] = [];
    let pos = 0;
    for (const s of spans) {
      if (s.start! < pos) continue;
      if (s.start! > pos) out.push(a.text.slice(pos, s.start));
      out.push(
        <mark
          key={s.id}
          className={`px-1 py-0.5 rounded-sm transition-all duration-state-change ${MARK[s.status]} ${hot === s.id ? "quote-active" : ""}`}
          onMouseEnter={() => setHot(s.id)}
          onMouseLeave={() => setHot(null)}
        >
          {a.text.slice(s.start!, s.end!)}
        </mark>
      );
      pos = s.end!;
    }
    out.push(a.text.slice(pos));
    return out;
  }, [a, vis, hot]);

  const checklistPlain = a ? buildChecklistText(checklist, done) : "";
  const allText = a ? buildAll(a, items, brief, checklistPlain, qtext) : "";

  // dashboard numbers come from the saved briefs themselves
  const metrics = useMemo(() => {
    let quotes = 0, valid = 0, gaps = 0, dropped = 0;
    for (const s of saved) {
      dropped += s.analysis.stats.dropped;
      for (const i of s.items) {
        if (i.quote && i.start !== undefined) {
          quotes++;
          if (s.analysis.text.slice(i.start, i.end) === i.quote) valid++;
        }
      }
      gaps += visibleItems(s.items).filter((i) => i.status !== "CONFIRMED").length;
    }
    return { quotes, valid, gaps, dropped };
  }, [saved]);

  const nav = (
    <>
      <button type="button" onClick={() => setView("requests")} aria-current={view === "requests" ? "page" : undefined}
        className={`px-gutter-md py-gutter-xs rounded font-label text-label-lg ${view === "requests" ? "bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant" : "text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container"}`}>
        Requests
      </button>
      <button type="button" disabled={!a} onClick={() => setView("review")} aria-current={view === "review" ? "page" : undefined}
        className={`px-gutter-md py-gutter-xs rounded font-label text-label-lg disabled:opacity-40 ${view === "review" ? "bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant" : "text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container"}`}>
        Review workspace
      </button>
      <button type="button" onClick={() => { setView("requests"); setTimeout(() => document.getElementById("reliability")?.scrollIntoView({ behavior: "smooth" }), 50); }}
        className="px-gutter-md py-gutter-xs rounded font-label text-label-lg text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container">
        Reliability
      </button>
    </>
  );
  const right = (
    <>
      <span className="hidden sm:inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface-variant">
        <span role="status" aria-label="Browser storage active" className="inline-block w-2 h-2 rounded-full bg-dark-primary" />
        <span className="font-label text-label-sm">Saved in browser</span>
      </span>
      <button type="button" className={btnPrimary} onClick={() => { setView("requests"); setText(""); setType(""); setError(""); window.scrollTo({ top: 0 }); }}>
        <span className="material-symbols-outlined text-body-md" aria-hidden="true">add</span>
        New request
      </button>
    </>
  );

  return (
    <>
      <Header nav={nav} right={right} />
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg py-gutter-lg flex flex-col gap-gutter-xl">
        {view === "requests" && (
          <>
            <section aria-label="Workspace summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
              {[
                ["Saved briefs", String(saved.length), "Local browser only", "text-dark-on-surface"],
                ["Quote validity", metrics.quotes ? `${Math.round((metrics.valid / metrics.quotes) * 100)}%` : "n/a", metrics.quotes ? `${metrics.valid} of ${metrics.quotes} quotes found exactly` : "Analyse a request first", "text-dark-primary"],
                ["Unresolved gaps flagged", String(metrics.gaps), `Across ${saved.length} message${saved.length === 1 ? "" : "s"}`, "text-dark-secondary"],
                ["Unverified claims dropped", String(metrics.dropped), "Only counts model claims", "text-dark-on-surface"],
              ].map(([label, value, sub, color]) => (
                <article key={label} className={`h-full ${card} p-gutter-md flex flex-col justify-between gap-gutter-xs`}>
                  <span className="font-label text-label-sm text-dark-on-surface-variant">{label}</span>
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className={`font-display text-display-lg tabular-nums ${color}`}>{value}</span>
                    <span className="text-body-sm text-dark-on-surface-variant text-right">{sub}</span>
                  </div>
                </article>
              ))}
            </section>

            <section aria-label="Client request intake" className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <p className="text-body-md text-dark-on-surface-variant max-w-prose text-pretty">
                  Paste a vague client request. See what is confirmed, what is unclear and what is missing, then copy a draft brief and the questions to send back.
                </p>
                <ol className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs font-label text-label-sm text-dark-on-surface-variant" aria-label="Workflow steps">
                  <li className="text-dark-on-surface">1. Paste</li><li aria-hidden="true">→</li><li>2. Review</li><li aria-hidden="true">→</li><li>3. Edit</li><li aria-hidden="true">→</li><li>4. Copy</li>
                </ol>
              </div>
              <div className={`${card} p-gutter-lg flex flex-col gap-gutter-md`}>
                <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                  <h1 className="font-headline text-headline-md text-dark-on-surface">Client request</h1>
                  <select aria-label="Try a sample request" value="" className={`${field} pr-gutter-xl`}
                    onChange={(e) => { const s = SAMPLES.find((x) => x.name === e.target.value); if (s) setText(s.text); }}>
                    <option value="">Try a sample request...</option>
                    {SAMPLES.map((s) => <option key={s.name}>{s.name}</option>)}
                  </select>
                </header>
                <textarea id="req" rows={6} value={text} maxLength={8000} onChange={(e) => setText(e.target.value)} aria-label="Client request"
                  placeholder="Paste the client's message here, for example: need a website, nothing fancy, $500, by Friday."
                  className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-on-surface-variant focus:border-dark-primary focus:ring-1 focus:ring-dark-primary" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
                  <label className="flex items-center gap-gutter-sm font-label text-label-lg text-dark-on-surface">
                    Project type
                    <select value={type} onChange={(e) => setType(e.target.value)} className={`${field} pr-gutter-xl`}>
                      <option value="">Detect automatically</option>
                      {TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </label>
                  <button type="button" className={`${btnPrimary} px-gutter-lg shrink-0`} onClick={() => run()} disabled={busy}>
                    {busy ? "Analysing..." : "Analyse request"}
                  </button>
                </div>
                <p className="text-body-sm text-dark-on-surface-variant">
                  Your text is sent to the server for analysis and is not stored there. If a model key is configured, it is also sent to the model provider. Saved briefs stay in this browser.
                </p>
                {error && <p role="alert" className="text-dark-error font-label text-label-lg">{error}</p>}
              </div>
            </section>

            <section aria-label="Recent saved requests" className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between">
                <h2 className="font-headline text-headline-md text-dark-on-surface">Recent requests</h2>
                <span className="text-body-sm text-dark-on-surface-variant">Pasted text is never stored on our servers</span>
              </div>
              {saved.length === 0 ? (
                <p className={`${card} p-gutter-lg text-body-md text-dark-on-surface-variant`}>Nothing saved yet. Analyse a request above and it will appear here.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch">
                  {saved.map((s) => {
                    const v = visibleItems(s.items);
                    const n = (st: Status) => v.filter((i) => i.status === st).length;
                    return (
                      <article key={s.id} className={`h-full ${card} hover:border-dark-primary p-gutter-md flex flex-col justify-between gap-gutter-md transition-colors duration-state-change`}>
                        <div className="flex flex-col gap-gutter-xs">
                          <header className="flex items-start justify-between gap-gutter-sm">
                            <h3 className="font-title text-title-sm text-dark-on-surface">{s.title}</h3>
                            <span className="font-label text-label-sm text-dark-on-surface-variant whitespace-nowrap">{s.analysis.typeName}</span>
                          </header>
                          <p className="text-body-sm text-dark-on-surface-variant line-clamp-2">{s.analysis.text}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                          <div className="flex gap-gutter-xs">
                            <span className="px-gutter-sm py-gutter-xs rounded-full bg-status-confirmed-bg text-status-confirmed-fg font-label text-label-sm">{n("CONFIRMED")}</span>
                            <span className="px-gutter-sm py-gutter-xs rounded-full bg-status-unclear-bg text-status-unclear-fg font-label text-label-sm">{n("UNCLEAR")}</span>
                            <span className="px-gutter-sm py-gutter-xs rounded-full bg-status-missing-bg text-status-missing-fg font-label text-label-sm">{n("MISSING")}</span>
                          </div>
                          <div className="flex items-center gap-gutter-sm">
                            <span className="font-mono text-mono-sm text-dark-on-surface-variant">{new Date(s.at).toLocaleDateString()}</span>
                            <button type="button" className="font-label text-label-lg text-dark-on-surface-variant hover:text-dark-error" onClick={() => setSaved((xs) => xs.filter((x) => x.id !== s.id))}>Delete</button>
                            <button type="button" className={btnPrimary} onClick={() => open(s.analysis, s.items, s.id)}>Open</button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section id="reliability" aria-label="Reliability" className={`${card} p-gutter-lg flex flex-col gap-gutter-sm`}>
              <h2 className="font-headline text-headline-md text-dark-on-surface">Reliability</h2>
              <ul className="list-disc pl-gutter-lg text-body-md text-dark-on-surface-variant flex flex-col gap-gutter-xs">
                <li>Every quote shown is looked up in your pasted text. A quote that is not found is dropped.</li>
                <li>With a model key set, numbers in a model claim must appear in its quote, and a second check sees only the quote and the claim.</li>
                <li>Without a key, a rule-based engine runs instead. It is simpler and will miss wording its patterns do not cover.</li>
                <li>Accuracy on our 24 labelled test requests has not been measured yet. We will publish it with the failures.</li>
              </ul>
            </section>
          </>
        )}

        {view === "review" && a && (
          <>
            <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md pb-gutter-md border-b border-dark-outline-variant">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h1 className="font-headline text-headline-lg text-dark-on-surface">{titleOf(a)}</h1>
                  <label className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-label text-label-sm">
                    <span className="material-symbols-outlined text-body-sm text-dark-primary" aria-hidden="true">category</span>
                    Project type:
                    <select aria-label="Change project type" value={TYPES.some((t) => t.id === a.typeId) ? a.typeId : ""} disabled={busy}
                      className="bg-transparent border-0 p-0 pr-gutter-lg focus:ring-0 font-label text-label-sm"
                      onChange={(e) => { setType(e.target.value); run(a.text, e.target.value); }}>
                      {TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-body-sm text-dark-on-surface-variant">Hover any item to highlight its source phrase. Edit anything, then copy.</p>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <div className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-md bg-dark-surface-container-low border border-dark-outline-variant">
                  <span className="material-symbols-outlined text-body-md text-dark-primary" aria-hidden="true">verified_user</span>
                  <span className="font-mono text-mono-sm text-dark-on-surface tabular-nums">{vis.length} items · {a.stats.dropped} unverified claims dropped</span>
                </div>
                <button type="button" className={btn} onClick={() => setNoteOpen((o) => !o)}>
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">call</span>
                  Add phone note
                </button>
              </div>
            </section>

            {noteOpen && (
              <section className={`${card} p-gutter-md flex flex-col gap-gutter-sm`}>
                <label htmlFor="note" className="font-label text-label-lg text-dark-on-surface">What did the client tell you on the call?</label>
                <textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Launch date is 14 January 2027, about 40 products."
                  className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-sm text-body-md text-dark-on-surface focus:border-dark-primary focus:ring-1 focus:ring-dark-primary" />
                <div className="flex gap-gutter-sm">
                  <button type="button" className={btnPrimary} onClick={() => { if (note.trim()) { add("CONFIRMED", `Phone note: ${note.trim()}`, "Phone note"); setNote(""); setNoteOpen(false); setTab("lanes"); } }}>Add as confirmed</button>
                  <button type="button" className={btn} onClick={() => setNoteOpen(false)}>Cancel</button>
                </div>
                <p className="text-body-sm text-dark-on-surface-variant">Notes are labelled “edited by you” and have no quote from the original message.</p>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
              <section className="lg:col-span-5 flex flex-col gap-gutter-md lg:sticky lg:top-20">
                <div className={`${card} p-gutter-lg flex flex-col gap-gutter-md`}>
                  <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-dark-outline-variant">
                    <div className="flex items-center gap-gutter-sm">
                      <span className="material-symbols-outlined text-body-lg text-dark-on-surface-variant" aria-hidden="true">chat</span>
                      <h2 className="font-headline text-headline-md text-dark-on-surface">Original client message</h2>
                    </div>
                    <span className="font-label text-label-sm text-dark-on-surface-variant">{a.text.split(/\s+/).filter(Boolean).length} words</span>
                  </header>
                  <p className="text-body-lg text-dark-on-surface leading-relaxed text-pretty whitespace-pre-wrap">{marked}</p>
                  <div className="pt-gutter-sm border-t border-dark-outline-variant flex flex-wrap items-center gap-gutter-md">
                    <span className="inline-flex items-center gap-gutter-xs"><span className="w-3 h-3 rounded-sm bg-status-confirmed-bg" /><span className="font-label text-label-sm text-dark-on-surface-variant">Confirmed phrase</span></span>
                    <span className="inline-flex items-center gap-gutter-xs"><span className="w-3 h-3 rounded-sm bg-status-unclear-bg" /><span className="font-label text-label-sm text-dark-on-surface-variant">Unclear or vague</span></span>
                    <span className="inline-flex items-center gap-gutter-xs"><span className="w-3 h-3 rounded-sm bg-status-missing-bg" /><span className="font-label text-label-sm text-dark-on-surface-variant">Missing (no phrase to show)</span></span>
                  </div>
                </div>
                <div className="bg-dark-surface-container border border-dark-outline-variant rounded-md p-gutter-md flex items-start gap-gutter-sm">
                  <span className="material-symbols-outlined text-body-lg text-dark-primary shrink-0 mt-0.5" aria-hidden="true">policy</span>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-lg text-dark-on-surface">Checks on this run</span>
                    <p className="text-body-sm text-dark-on-surface-variant text-pretty">
                      {a.stats.quotesChecked} quotes looked up in your text; {a.stats.dropped} dropped, {a.stats.demoted} downgraded.{" "}
                      {a.stats.mode === "model+rules" ? "A second model check saw only each quote and claim." : a.stats.note ? "" : "The model check did not run, so this is the rule-based engine only."}
                      {a.stats.note ? ` ${a.stats.note}` : ""}
                    </p>
                  </div>
                </div>
              </section>

              <section className="lg:col-span-7 flex flex-col gap-gutter-md">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div role="tablist" aria-label="Workspace outputs" className="inline-flex flex-wrap items-center gap-gutter-xs p-gutter-xs rounded-md bg-dark-surface-container border border-dark-outline-variant">
                    {([
                      ["lanes", `Review lanes (${vis.length})`],
                      ["brief", "Draft brief"],
                      ["checklist", "Checklist"],
                      ["questions", `Client questions (${buildQuestions(items).length})`],
                    ] as [Tab, string][]).map(([k, label]) => (
                      <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
                        className={`px-gutter-md py-gutter-xs rounded font-label text-label-lg transition-colors duration-state-change ${tab === k ? "bg-dark-surface-container-high text-dark-on-surface border border-dark-outline-variant" : "text-dark-on-surface-variant hover:text-dark-on-surface"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-gutter-sm">
                    <CopyButton label={tab === "brief" ? "Copy brief" : tab === "questions" ? "Copy questions" : tab === "checklist" ? "Copy checklist" : "Copy all"}
                      text={tab === "brief" ? brief : tab === "questions" ? qtext : tab === "checklist" ? checklistPlain : allText} />
                    <button type="button" className={btn} onClick={() => {
                      const url = URL.createObjectURL(new Blob([allText], { type: "text/markdown" }));
                      const el = document.createElement("a");
                      el.href = url; el.download = "project-brief.md"; el.click();
                      URL.revokeObjectURL(url);
                    }}>
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">download</span>
                      .md
                    </button>
                  </div>
                </div>

                {tab === "lanes" && (
                  <div role="tabpanel" className="flex flex-col gap-gutter-lg">
                    {LANES.map((lane) => {
                      const list = vis.filter((i) => i.status === lane.status);
                      return (
                        <div key={lane.status} className="flex flex-col gap-gutter-sm">
                          <div className="flex items-center gap-gutter-sm">
                            <span className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${lane.chip}`}>{lane.title} · {list.length}</span>
                            <span className="text-body-sm text-dark-on-surface-variant">{lane.hint}</span>
                          </div>
                          {list.map((i) => (
                            <div key={i.id} onMouseEnter={() => setHot(i.id)} onMouseLeave={() => setHot(null)}
                              className={`${card} border-l-4 ${lane.bar} p-gutter-md flex flex-col gap-gutter-xs ${hot === i.id ? "quote-active" : ""}`}>
                              <textarea aria-label="Edit item" rows={2} value={i.text} placeholder="Describe this item"
                                onChange={(e) => update(i.id, { text: e.target.value, edited: true })}
                                className="w-full resize-none rounded bg-transparent border border-transparent focus:border-dark-outline-variant px-gutter-xs py-0 font-title text-title-sm text-dark-on-surface" />
                              {i.quote && <p className="font-mono text-mono-sm text-dark-on-surface-variant px-gutter-xs">“{i.quote}”</p>}
                              {i.reason && <p className="text-body-sm text-dark-on-surface-variant px-gutter-xs">{i.reason}</p>}
                              {i.raisedBy && (
                                <p className="text-body-sm text-dark-secondary px-gutter-xs">
                                  Raised because: {i.raisedBy.startsWith("standard") ? i.raisedBy : <>you said “{i.raisedBy}”</>}
                                </p>
                              )}
                              {i.why && i.status === "MISSING" && <p className="text-body-sm text-dark-on-surface-variant px-gutter-xs">{i.why}</p>}
                              <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
                                <select aria-label="Status" value={i.status} className={`${field} py-gutter-xs`}
                                  onChange={(e) => {
                                    const st = e.target.value as Status;
                                    const fill = st === "CONFIRMED" && i.status !== "CONFIRMED" && !i.quote && i.text === i.label;
                                    update(i.id, { status: st, edited: true, ...(fill ? { text: `${i.label}: ` } : {}) });
                                  }}>
                                  <option value="CONFIRMED">Confirmed</option>
                                  <option value="UNCLEAR">Unclear</option>
                                  <option value="MISSING">Missing</option>
                                </select>
                                {(i.source === "user" || i.edited) && <span className="px-gutter-sm py-gutter-xs rounded-full border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm">edited by you</span>}
                                <button type="button" className="ml-auto font-label text-label-lg text-dark-on-surface-variant hover:text-dark-error" onClick={() => remove(i.id)}>Remove</button>
                              </div>
                            </div>
                          ))}
                          <button type="button" className="self-start font-label text-label-lg text-dark-primary hover:underline" onClick={() => add(lane.status)}>+ Add item</button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {tab === "brief" && (
                  <div role="tabpanel" className={`${card} p-gutter-md flex flex-col gap-gutter-sm`}>
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <p className="text-body-sm text-dark-on-surface-variant">Only confirmed details appear as facts. Everything else says “To be confirmed”. Edit the text directly.</p>
                      <button type="button" className={btn} onClick={() => { setBriefDirty(false); setBrief(buildBrief(a, items)); }}>Rebuild from items</button>
                    </div>
                    <textarea aria-label="Draft brief" rows={20} value={brief} onChange={(e) => { setBrief(e.target.value); setBriefDirty(true); }}
                      className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-md font-mono text-mono-sm text-dark-on-surface focus:border-dark-primary focus:ring-1 focus:ring-dark-primary" />
                  </div>
                )}

                {tab === "checklist" && (
                  <div role="tabpanel" className={`${card} p-gutter-md flex flex-col gap-gutter-sm`}>
                    <p className="text-body-sm text-dark-on-surface-variant">Decisions this kind of project needs. Tick a row when you have dealt with it.</p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-body-md">
                        <thead>
                          <tr className="text-left font-label text-label-sm text-dark-on-surface-variant border-b border-dark-outline-variant">
                            <th className="py-gutter-sm pr-gutter-sm w-8"></th><th className="py-gutter-sm pr-gutter-sm">Decision</th><th className="py-gutter-sm pr-gutter-sm">State</th><th className="py-gutter-sm pr-gutter-sm">Priority</th><th className="py-gutter-sm">Why it matters</th>
                          </tr>
                        </thead>
                        <tbody>
                          {checklist.map((r) => (
                            <tr key={r.slotId} className="border-b border-dark-outline-variant align-top">
                              <td className="py-gutter-sm pr-gutter-sm"><input type="checkbox" aria-label={`Done: ${r.label}`} checked={!!done[r.slotId]} onChange={(e) => setDone({ ...done, [r.slotId]: e.target.checked })} className="rounded" /></td>
                              <td className="py-gutter-sm pr-gutter-sm text-dark-on-surface">{r.label}{r.detail && <div className="font-mono text-mono-sm text-dark-on-surface-variant">“{r.detail}”</div>}</td>
                              <td className="py-gutter-sm pr-gutter-sm">
                                <span className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm whitespace-nowrap ${r.state === "Confirmed" ? MARK.CONFIRMED : r.state === "Unclear" ? MARK.UNCLEAR : "bg-status-missing-bg text-status-missing-fg"}`}>{r.state}</span>
                              </td>
                              <td className="py-gutter-sm pr-gutter-sm text-dark-on-surface-variant">{r.tier.toLowerCase()}</td>
                              <td className="py-gutter-sm text-body-sm text-dark-on-surface-variant">{r.why}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {tab === "questions" && (
                  <div role="tabpanel" className={`${card} p-gutter-md flex flex-col gap-gutter-sm`}>
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <p className="text-body-sm text-dark-on-surface-variant">Most important first. A detail comes after the question it depends on. Edit freely before sending; nothing is sent for you.</p>
                      <button type="button" className={btn} onClick={() => { setQDirty(false); setQtext(questionsToText(buildQuestions(items))); }}>Rebuild from items</button>
                    </div>
                    <textarea aria-label="Questions for the client" rows={16} value={qtext} onChange={(e) => { setQtext(e.target.value); setQDirty(true); }}
                      className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-md font-mono text-mono-sm text-dark-on-surface focus:border-dark-primary focus:ring-1 focus:ring-dark-primary" />
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </main>
      <footer className="border-t border-dark-outline-variant bg-dark-surface-container-low">
        <div className="max-w-7xl mx-auto px-gutter-lg py-gutter-md flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
          <span className="text-body-sm text-dark-on-surface-variant">BriefReady · analysis runs on the server and is not stored; saved briefs stay in your browser</span>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">Team Out of Context</span>
        </div>
      </footer>
    </>
  );
}

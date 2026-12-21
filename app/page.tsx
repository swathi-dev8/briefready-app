"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Analysis, Item, Status } from "@/lib/types";
import { TYPES } from "@/lib/checklists";
import { SAMPLES } from "@/lib/samples";
import {
  buildAll, buildBrief, buildChecklist, buildChecklistText, buildQuestions, questionsToText, visibleItems,
} from "@/lib/derive";
import { analyze } from "@/lib/engine";

const LANES: { status: Status; title: string; hint: string }[] = [
  { status: "CONFIRMED", title: "Confirmed", hint: "The client said it clearly." },
  { status: "UNCLEAR", title: "Unclear", hint: "Mentioned, but the wording is vague or unfixed." },
  { status: "MISSING", title: "Missing", hint: "Not said, but this kind of project needs it." },
];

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

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn"
      onClick={async () => {
        if (await copy(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}

export default function Home() {
  const [text, setText] = useState("");
  const [type, setType] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [a, setA] = useState<Analysis | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [hot, setHot] = useState<string | null>(null);
  const [brief, setBrief] = useState("");
  const [briefDirty, setBriefDirty] = useState(false);
  const [qtext, setQtext] = useState("");
  const [qDirty, setQDirty] = useState(false);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const resultRef = useRef<HTMLDivElement>(null);

  const vis = useMemo(() => visibleItems(items), [items]);
  const checklist = useMemo(() => (a ? buildChecklist(a.slots, items) : []), [a, items]);

  useEffect(() => {
    if (a && !briefDirty) setBrief(buildBrief(a, items));
  }, [a, items, briefDirty]);
  useEffect(() => {
    if (a && !qDirty) setQtext(questionsToText(buildQuestions(items)));
  }, [a, items, qDirty]);

  async function run() {
    setError("");
    if (text.trim().length < 10) {
      setError("Please paste a project request first (at least a sentence).");
      return;
    }
    setBusy(true);
    let result: Analysis | null = null;
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, type: type || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Request failed");
      result = data as Analysis;
    } catch (e) {
      // Server unreachable: the rule-based engine also runs in the browser.
      if (e instanceof TypeError) {
        const local = analyze(text.trim(), { type: type || undefined });
        result = { ...local, stats: { mode: "rules", quotesChecked: local.items.filter((i) => i.quote).length, dropped: 0, demoted: 0, note: "Server not reachable, so the rule-based engine ran in your browser." } };
      } else {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      }
    }
    setBusy(false);
    if (result) {
      setA(result);
      setItems(result.items);
      setBriefDirty(false);
      setQDirty(false);
      setDone({});
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  const update = (id: string, patch: Partial<Item>) =>
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id: string) => setItems((xs) => xs.filter((x) => x.id !== id));
  const add = (status: Status) =>
    setItems((xs) => [
      ...xs,
      { id: `u${Date.now()}`, text: "", label: "Added by you", kind: "Other", status, source: "user", edited: true, rank: 400 },
    ]);

  // Highlighted original text. Spans never overlap, so a simple walk works.
  const marked = useMemo(() => {
    if (!a) return null;
    const spans = vis
      .filter((i) => i.start !== undefined && i.end !== undefined && i.status !== "MISSING")
      .sort((x, y) => x.start! - y.start!);
    const out: React.ReactNode[] = [];
    let pos = 0;
    for (const s of spans) {
      if (s.start! < pos) continue;
      if (s.start! > pos) out.push(a.text.slice(pos, s.start));
      out.push(
        <mark key={s.id} className={`hl ${s.status.toLowerCase()} ${hot === s.id ? "hot" : ""}`} onMouseEnter={() => setHot(s.id)} onMouseLeave={() => setHot(null)}>
          {a.text.slice(s.start!, s.end!)}
        </mark>
      );
      pos = s.end!;
    }
    out.push(a.text.slice(pos));
    return out;
  }, [a, vis, hot]);

  const questionsPlain = qtext;
  const checklistPlain = a ? buildChecklistText(checklist, done) : "";

  return (
    <main>
      <header className="top">
        <h1>BriefReady</h1>
        <p>Paste a vague client request. See what is confirmed, what is unclear and what is missing, then copy a draft brief and the questions to send back.</p>
        <ol className="steps">
          <li>Paste</li>
          <li>Review</li>
          <li>Edit</li>
          <li>Copy</li>
        </ol>
      </header>

      <section className="card">
        <div className="row">
          <label htmlFor="req">Client request</label>
          <select
            aria-label="Try a sample"
            value=""
            onChange={(e) => {
              const s = SAMPLES.find((x) => x.name === e.target.value);
              if (s) setText(s.text);
            }}
          >
            <option value="">Try a sample request...</option>
            {SAMPLES.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </select>
        </div>
        <textarea
          id="req"
          rows={7}
          value={text}
          maxLength={8000}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste the client's message here, for example: need a website, nothing fancy, $500, by Friday."
        />
        <div className="row">
          <label className="inline">
            Project type
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Detect automatically</option>
              {TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <button className="btn primary" onClick={run} disabled={busy}>
            {busy ? "Analysing..." : "Analyse request"}
          </button>
        </div>
        <p className="small">Your text is sent to the server for analysis and is not stored there. If a model key is configured, it is also sent to the model provider.</p>
        {error && <p className="err" role="alert">{error}</p>}
      </section>

      {a && (
        <div ref={resultRef}>
          <section className="card">
            <h2>Review</h2>
            <p className="small">
              Project type: <b>{a.typeName}</b>
              {a.typePhrase && <> (from {"\u201C"}{a.typePhrase}{"\u201D"})</>}. Mode: {a.stats.mode === "rules" ? "rule-based" : "model + checks"}. {a.stats.quotesChecked} quotes checked against your text, {a.stats.dropped} dropped, {a.stats.demoted} downgraded.
              {a.stats.note && <> {a.stats.note}</>}
            </p>
            <div className="orig">
              <h3>Original request</h3>
              <p className="origtext">{marked}</p>
            </div>
            <div className="lanes">
              {LANES.map((lane) => {
                const list = vis.filter((i) => i.status === lane.status);
                return (
                  <div key={lane.status} className={`lane ${lane.status.toLowerCase()}`}>
                    <h3>{lane.title} <span className="count">{list.length}</span></h3>
                    <p className="small">{lane.hint}</p>
                    {list.map((i) => (
                      <div key={i.id} className={`item ${hot === i.id ? "hot" : ""}`} onMouseEnter={() => setHot(i.id)} onMouseLeave={() => setHot(null)}>
                        <textarea
                          aria-label="Edit item"
                          rows={2}
                          value={i.text}
                          placeholder="Describe this item"
                          onChange={(e) => update(i.id, { text: e.target.value, edited: true })}
                        />
                        {i.quote && <p className="quote">{"\u201C"}{i.quote}{"\u201D"}</p>}
                        {i.reason && <p className="small">{i.reason}</p>}
                        {i.raisedBy && <p className="small raised">Raised because: {i.raisedBy.startsWith("standard") ? i.raisedBy : <>you said {"\u201C"}{i.raisedBy}{"\u201D"}</>}</p>}
                        {i.why && i.status === "MISSING" && <p className="small">{i.why}</p>}
                        <div className="row tight">
                          <select aria-label="Status" value={i.status} onChange={(e) => {
                              const st = e.target.value as Status;
                              const fill = st === "CONFIRMED" && i.status !== "CONFIRMED" && !i.quote && i.text === i.label;
                              update(i.id, { status: st, edited: true, ...(fill ? { text: `${i.label}: ` } : {}) });
                            }}>
                            <option value="CONFIRMED">Confirmed</option>
                            <option value="UNCLEAR">Unclear</option>
                            <option value="MISSING">Missing</option>
                          </select>
                          {(i.source === "user" || i.edited) && <span className="tag">edited by you</span>}
                          <button className="link" onClick={() => remove(i.id)}>Remove</button>
                        </div>
                      </div>
                    ))}
                    <button className="link" onClick={() => add(lane.status)}>+ Add item</button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="row">
              <h2>Draft brief</h2>
              <span className="actions">
                <button className="btn" onClick={() => { setBriefDirty(false); setBrief(buildBrief(a, items)); }}>Rebuild from items</button>
                <CopyButton text={brief} label="Copy brief" />
              </span>
            </div>
            <p className="small">Only confirmed details appear as facts. Everything else says {"\u201C"}To be confirmed{"\u201D"}. You can edit this text directly.</p>
            <textarea className="mono" rows={16} value={brief} onChange={(e) => { setBrief(e.target.value); setBriefDirty(true); }} />
          </section>

          <section className="card">
            <div className="row">
              <h2>Deliverables checklist</h2>
              <CopyButton text={checklistPlain} label="Copy checklist" />
            </div>
            <p className="small">Decisions this kind of project needs. Tick a row when you have dealt with it.</p>
            <table>
              <thead>
                <tr><th></th><th>Decision</th><th>State</th><th>Priority</th><th>Why it matters</th></tr>
              </thead>
              <tbody>
                {checklist.map((r) => (
                  <tr key={r.slotId}>
                    <td><input type="checkbox" aria-label={`Done: ${r.label}`} checked={!!done[r.slotId]} onChange={(e) => setDone({ ...done, [r.slotId]: e.target.checked })} /></td>
                    <td>{r.label}{r.detail && <div className="quote">{"\u201C"}{r.detail}{"\u201D"}</div>}</td>
                    <td><span className={`pill ${r.state === "Confirmed" ? "confirmed" : r.state === "Unclear" ? "unclear" : "missing"}`}>{r.state}</span></td>
                    <td>{r.tier.toLowerCase()}</td>
                    <td className="small">{r.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="card">
            <div className="row">
              <h2>Questions for the client</h2>
              <span className="actions">
                <button className="btn" onClick={() => { setQDirty(false); setQtext(questionsToText(buildQuestions(items))); }}>Rebuild from items</button>
                <CopyButton text={questionsPlain} label="Copy questions" />
              </span>
            </div>
            <p className="small">Most important first. A question about a detail comes after the question it depends on. Edit freely before sending.</p>
            <textarea className="mono" rows={12} value={qtext} onChange={(e) => { setQtext(e.target.value); setQDirty(true); }} />
          </section>

          <section className="card">
            <div className="row">
              <h2>Everything together</h2>
              <span className="actions">
                <CopyButton text={buildAll(a, items, brief, checklistPlain, questionsPlain)} label="Copy all" />
                <button
                  className="btn"
                  onClick={() => {
                    const blob = new Blob([buildAll(a, items, brief, checklistPlain, questionsPlain)], { type: "text/markdown" });
                    const url = URL.createObjectURL(blob);
                    const el = document.createElement("a");
                    el.href = url;
                    el.download = "project-brief.md";
                    el.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  Download .md
                </button>
              </span>
            </div>
            <p className="small">Brief, checklist, questions and the original request in one Markdown file. Nothing is sent to the client automatically.</p>
          </section>
        </div>
      )}
    </main>
  );
}

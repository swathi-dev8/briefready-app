"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Header from "./Header";
import ClarificationPanel from "./ClarificationPanel";
import ReliabilityReport from "./ReliabilityReport";
import {applyClarification,reconcileDependencies} from "@/lib/clarify";
import {loadSaved,storeSaved,activeId,setActive,type Saved} from "@/lib/storage";
import { Analysis, Item, Status } from "@/lib/types";
import { TYPES } from "@/lib/checklists";
import { SAMPLES } from "@/lib/samples";
import { analyze } from "@/lib/engine";
import {
  buildAll, buildBrief, buildChecklist, buildChecklistText, buildQuestions, questionsToText, visibleItems,
} from "@/lib/derive";

type Tab = "lanes" | "brief" | "checklist" | "questions";
const LANES: { status: Status; title: string; hint: string; chip: string; bar: string }[] = [
  { status: "CONFIRMED", title: "Confirmed", hint: "Stated clearly or recorded by you.", chip: "bg-status-confirmed-bg text-status-confirmed-fg", bar: "border-l-status-confirmed-bg" },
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
    try { return document.execCommand("copy"); } catch { return false; } finally { document.body.removeChild(ta); }
  }
}

function CopyButton({ text, label, icon = "content_copy" }: { text: string; label: string; icon?: string }) {
  const [done, setDone] = useState(false);
  const [failed,setFailed]=useState(false);
  return (
    <button
      type="button"
      className={btn}
      onClick={async () => {
        setFailed(false);
        if (await copy(text)) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } else {setFailed(true);}
      }}
    >
      <span className="material-symbols-outlined text-body-md" aria-hidden="true">{done ? "check" : icon}</span>
      {done ? "Copied" : failed ? "Copy failed — select text manually" : label}
    </button>
  );
}

const titleOf = (a: Analysis) => {
  const d = a.items.find((i) => i.slotId === "deliverable" && i.quote);
  const t = (d?.quote ?? a.text).trim();
  if (!t) return "Untitled request";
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
  const [storageFailed,setStorageFailed]=useState(false);
  const running=useRef(false);
  const mounted=useRef(false);

  useEffect(() => {
    if(mounted.current)return;
    mounted.current=true;
    const history=loadSaved();
    setSaved(history);setLoaded(true);
    if(params.get("sample"))setText(SAMPLES[0].text);
    const active=history.find(s=>s.id===activeId());
    if(active)open(active);
  }, [params]);
  useEffect(() => {
    if(loaded)setStorageFailed(!storeSaved(saved));
  }, [saved,loaded]);
  useEffect(()=>{
    if(!loaded || !curId)return;
    setSaved(xs=>xs.map(s=>s.id===curId?{...s,items,brief,qtext,briefDirty,qDirty,done,tab}:s));
  },[loaded,curId,items,brief,qtext,briefDirty,qDirty,done,tab]);
  useEffect(()=>{
    if(loaded)setActive(view==="review"?curId:null);
  },[loaded,view,curId]);

  const vis = useMemo(() => visibleItems(items), [items]);
  const checklist = useMemo(() => (a ? buildChecklist(a.slots, items) : []), [a, items]);
  const generatedBrief=useMemo(()=>a?buildBrief(a,items):"",[a,items]);
  const generatedQuestions=useMemo(()=>questionsToText(buildQuestions(items)),[items]);
  const draft=briefDirty?brief:generatedBrief;
  const questionDraft=qDirty?qtext:generatedQuestions;
  const exportedBrief=briefDirty?"[Manually edited draft — review before sharing]\n\n"+draft:draft;

  function open(s:Saved) {
    setA(s.analysis);setItems(s.items);setCurId(s.id);
    setBrief(s.brief??"");setBriefDirty(!!s.briefDirty);setQtext(s.qtext??"");setQDirty(!!s.qDirty);
    setDone(s.done??{});setTab(s.tab??"lanes");setNoteOpen(false);setNote("");setError("");setView("review");
    window.scrollTo({top:0});
  }
  function newRequest() {
    if(running.current)return;
    setView("requests");setText("");setType("");setError("");setCurId(null);setA(null);setItems([]);
    setBrief("");setBriefDirty(false);setQtext("");setQDirty(false);setDone({});setTab("lanes");setNote("");setNoteOpen(false);
    window.scrollTo({top:0});
  }
  async function run(src=text,typeOverride=type,replaceId?:string) {
    if(running.current)return;
    setError("");
    if(src.trim().length<10){setError("Please paste a project request first (at least a sentence).");return;}
    if(src.length>8000){setError("Keep the request under 8000 characters.");return;}
    running.current=true;setBusy(true);
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),46000);
    let result:Analysis|null=null;
    try {
      const res=await fetch("/api/analyze",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({text:src,type:typeOverride||undefined}),signal:ctrl.signal});
      const data=await res.json().catch(()=>null);
      if(!res.ok) {
        if(res.status===429)throw new Error("Too many requests. Please wait a minute and try again.");
        if(res.status>=500)throw new TypeError("Server unavailable");
        throw new Error(data?.error??"Invalid request");
      }
      if(!data||!Array.isArray(data.items)||!Array.isArray(data.slots)||!data.stats||typeof data.text!=="string")throw new TypeError("Invalid analysis response");
      result=data as Analysis;
    } catch(e) {
      if(e instanceof TypeError || ctrl.signal.aborted) {
        try {
          const local=analyze(src.trim(),{type:typeOverride||undefined});
          result={...local,stats:{mode:"rules",quotesChecked:local.items.filter(i=>i.quote).length,dropped:0,demoted:0,note:"The server did not complete analysis. Rule-based fallback ran in your browser; check the result."}};
        } catch {setError("Analysis failed. Try a shorter request.");}
      } else setError(e instanceof Error?e.message:"Something went wrong.");
    } finally {clearTimeout(timer);running.current=false;setBusy(false);}
    if(result) {
      const existing=saved.find(s=>s.analysis.text===result!.text&&s.analysis.typeId===result!.typeId&&!s.briefDirty&&!s.qDirty&&!s.items.some(i=>i.edited)&&!Object.values(s.done??{}).some(Boolean));
      const id=replaceId??existing?.id??crypto.randomUUID();
      const s:Saved={id,title:titleOf(result),at:Date.now(),analysis:result,items:result.items,done:{},tab:"lanes"};
      setSaved(xs=>[s,...xs.filter(x=>x.id!==id)].slice(0,12));open(s);
    }
  }
  const update = (id:string,patch:Partial<Item>) => setItems(xs=>reconcileDependencies(xs.map(x=>x.id===id?{...x,...patch,edited:true,verification:"user"}:x)));
  const remove = (id:string)=>setItems(xs=>reconcileDependencies(xs.filter(x=>x.id!==id)));
  const add = (status:Status,t="",label="Added by you")=>setItems(xs=>[...xs,{id:crypto.randomUUID(),text:t,label,kind:"Other",status,source:"user",edited:true,verification:"user",rank:400}]);
  const recordAnswer=(id:string,answer:string)=>setItems(xs=>applyClarification(xs,id,answer));

  // Highlighted original message. Spans are walked in order; overlaps are skipped.
  const marked = useMemo(() => {
    if (!a) return null;
    const spans=vis.filter(i=>!i.edited&&i.source!=="user"&&i.start!==undefined&&i.end!==undefined&&i.status!=="MISSING"&&i.start!>=0&&i.end!<=a.text.length&&i.end!>i.start!);
    const boundaries=[...new Set([0,a.text.length,...spans.flatMap(i=>[i.start!,i.end!])])].sort((x,y)=>x-y);
    return boundaries.slice(0,-1).map((start,k)=>{
      const end=boundaries[k+1], covering=spans.filter(i=>i.start!<=start&&i.end!>=end);
      const selected=covering.find(i=>i.id===hot)??covering.find(i=>i.status==="UNCLEAR")??covering[0];
      const piece=a.text.slice(start,end);
      if(!selected)return <span key={start}>{piece}</span>;
      return <mark key={start} tabIndex={0} title={covering.map(i=>i.label).join("; ")}
        className={`px-0.5 rounded-sm transition-all ${MARK[selected.status]} ${covering.some(i=>i.id===hot)?"quote-active":""}`}
        onMouseEnter={()=>setHot(selected.id)} onMouseLeave={()=>setHot(null)}
        onFocus={()=>setHot(selected.id)} onBlur={()=>setHot(null)}>{piece}</mark>;
    });
  }, [a, vis, hot]);

  const checklistPlain = a ? buildChecklistText(checklist, done) : "";
  const allText = a ? buildAll(a, items, exportedBrief, checklistPlain, questionDraft) : "";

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
        <span className="font-label text-label-sm">{storageFailed?"Storage unavailable":"Saved in browser"}</span>
      </span>
      <button type="button" className={btnPrimary} onClick={newRequest} disabled={busy}>
        <span className="material-symbols-outlined text-body-md" aria-hidden="true">add</span>
        New request
      </button>
    </>
  );

  return (
    <>
      <Header nav={nav} right={right} />
      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-lg py-gutter-lg flex flex-col gap-gutter-xl">
        {storageFailed&&<p role="alert" className="text-dark-error">Browser storage is unavailable or full. Copy your work before closing this tab.</p>}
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
                            <button type="button" className="font-label text-label-lg text-dark-on-surface-variant hover:text-dark-error" onClick={() => {if(!window.confirm("Delete this saved request from this browser?"))return;setSaved(xs=>xs.filter(x=>x.id!==s.id));if(curId===s.id)newRequest();}}>Delete</button>
                            <button type="button" className={btnPrimary} onClick={() => open(s)}>Open</button>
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
              <ReliabilityReport/>
            </section>
          </>
        )}

        {view === "review" && a && (
          <>
            {error&&<p role="alert" className="text-dark-error">{error}</p>}
            {busy&&<p role="status" className="text-dark-on-surface-variant">Reanalysing the request…</p>}
            <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md pb-gutter-md border-b border-dark-outline-variant">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h1 className="font-headline text-headline-lg text-dark-on-surface">{titleOf(a)}</h1>
                  <label className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface font-label text-label-sm">
                    <span className="material-symbols-outlined text-body-sm text-dark-primary" aria-hidden="true">category</span>
                    Project type:
                    <select aria-label="Change project type" value={TYPES.some((t) => t.id === a.typeId) ? a.typeId : ""} disabled={busy}
                      className="bg-transparent border-0 p-0 pr-gutter-lg focus:ring-0 font-label text-label-sm"
                      onChange={(e) => {const next=e.target.value;if((briefDirty||qDirty||items.some(i=>i.edited)||Object.values(done).some(Boolean))&&!window.confirm("Changing project type recalculates the review and clears its manual edits. Continue?"))return;run(a.text,next,curId??undefined);}}>
                      {TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </label>
                </div>
                <p className="text-body-sm text-dark-on-surface-variant">Hover or focus a source phrase or item to highlight it. Review, clarify and copy.</p>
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
                      {a.stats.mode === "model+rules" ? `Independent support checks: ${a.stats.semanticChecked??0}. Context and source wording reviewed. ${a.stats.suppressed??0} irrelevant gaps suppressed.` : a.stats.note ? "" : "The model check did not run, so this is the rule-based engine only."}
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
                      text={tab === "brief" ? exportedBrief : tab === "questions" ? questionDraft : tab === "checklist" ? checklistPlain : allText} />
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
                    {items.some(i=>i.code==="IRRELEVANT"||i.code==="NOT_APPLICABLE")&&<details className={`${card} p-gutter-md`}>
                      <summary className="cursor-pointer text-body-sm text-dark-on-surface-variant">Review omitted suggestions</summary>
                      {items.filter(i=>i.code==="IRRELEVANT"||i.code==="NOT_APPLICABLE").map(i=><div key={i.id} className="border-t border-dark-outline-variant pt-gutter-sm mt-gutter-sm">
                        <p className="text-body-md">{i.label}</p><p className="text-body-sm text-dark-on-surface-variant">{i.reason}{i.raisedBy?` — “${i.raisedBy}”`:""}</p>
                        <button type="button" className={btn} onClick={()=>update(i.id,{code:undefined,status:"MISSING",text:i.label,reason:"Restored by you for review."})}>Restore for review</button>
                      </div>)}
                    </details>}
                    {LANES.map((lane) => {
                      const list = vis.filter((i) => i.status === lane.status);
                      return (
                        <div key={lane.status} className="flex flex-col gap-gutter-sm">
                          <div className="flex items-center gap-gutter-sm">
                            <span className={`px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${lane.chip}`}>{lane.title} · {list.length}</span>
                            <span className="text-body-sm text-dark-on-surface-variant">{lane.hint}</span>
                          </div>
                          {list.map((i) => (
                            <div key={i.id} onMouseEnter={() => setHot(i.id)} onMouseLeave={() => setHot(null)} onFocus={()=>setHot(i.id)} onBlur={()=>setHot(null)}
                              className={`${card} border-l-4 ${lane.bar} p-gutter-md flex flex-col gap-gutter-xs ${hot === i.id ? "quote-active" : ""}`}>
                              <textarea aria-label="Edit item" rows={2} value={i.text} placeholder="Describe this item"
                                onChange={(e) => update(i.id, { text: e.target.value, edited: true })}
                                className="w-full resize-none rounded bg-transparent border border-transparent focus:border-dark-outline-variant px-gutter-xs py-0 font-title text-title-sm text-dark-on-surface" />
                              {i.quote && <p className="font-mono text-mono-sm text-dark-on-surface-variant px-gutter-xs">{i.edited?"Original wording (before your edit): ":""}“{i.quote}”</p>}
                              {i.clarification&&<p className="text-body-sm text-dark-primary px-gutter-xs">Recorded client answer: {i.clarification}</p>}
                              {i.excluded&&<span className="text-body-sm text-dark-secondary px-gutter-xs">Excluded from requested scope</span>}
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
                                    if(st==="CONFIRMED" && i.status!=="CONFIRMED" && (!i.text.trim()||(!i.quote&&i.text===i.label))) {
                                      setError("Enter the client's actual answer before confirming this item, or use Client questions.");return;
                                    }
                                    update(i.id,{status:st,code:undefined,excluded:st==="CONFIRMED"?i.excluded:false});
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
                      <p className="text-body-sm text-dark-on-surface-variant">Confirmed details and user-recorded answers are separated. Unresolved items say “To be confirmed”. Manual text edits are saved separately.</p>
                      <button type="button" className={btn} onClick={() => { if(!briefDirty||window.confirm("Replace your manually edited brief with the current review?")){setBriefDirty(false);setBrief("");} }}>Rebuild from items</button>
                    </div>
                    {briefDirty&&<p role="status" className="text-dark-secondary text-body-sm">Manual edits are saved. Rebuild to incorporate newer changes to the review.</p>}
                    <textarea aria-label="Draft brief" rows={20} value={draft} onChange={(e) => { setBrief(e.target.value); setBriefDirty(true); }}
                      className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-md font-mono text-mono-sm text-dark-on-surface focus:border-dark-primary focus:ring-1 focus:ring-dark-primary" />
                  </div>
                )}

                {tab === "checklist" && (
                  <div role="tabpanel" className={`${card} p-gutter-md flex flex-col gap-gutter-sm`}>
                    <p className="text-body-sm text-dark-on-surface-variant">Confirmed deliverables and project decisions. Tick a row when addressed; an unchecked decision is not automatically confirmed.</p>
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
                      <button type="button" className={btn} onClick={() => { if(!qDirty||window.confirm("Replace your manually edited questions with the current review?")){setQDirty(false);setQtext("");} }}>Rebuild from items</button>
                    </div>
                    {qDirty&&<p role="status" className="text-dark-secondary text-body-sm">Manual edits are saved. Rebuild to sync them with the latest answers.</p>}
                    <textarea aria-label="Questions for the client" rows={16} value={questionDraft} onChange={(e) => { setQtext(e.target.value); setQDirty(true); }}
                      className="w-full rounded bg-dark-surface border border-dark-outline-variant p-gutter-md font-mono text-mono-sm text-dark-on-surface focus:border-dark-primary focus:ring-1 focus:ring-dark-primary" />
                    <ClarificationPanel key={curId} items={items} onAnswer={recordAnswer}/>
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

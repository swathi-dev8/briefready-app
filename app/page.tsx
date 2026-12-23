import Link from "next/link";
import Header from "@/components/Header";
import { analyze } from "@/lib/engine";
import { buildQuestions, visibleItems } from "@/lib/derive";
import { SAMPLES } from "@/lib/samples";

const navLink = "px-gutter-md py-gutter-xs rounded text-dark-on-surface-variant hover:text-dark-on-surface hover:bg-dark-surface-container transition-colors duration-state-change font-label text-label-lg";
const btnPrimary = "inline-flex items-center justify-center gap-gutter-sm rounded-md bg-dark-primary text-dark-on-primary hover:bg-light-inverse-primary transition-colors duration-state-change";

export default function Home() {
  // Real numbers from our own engine on the sample message, not invented figures.
  const sample = SAMPLES[0].text;
  const a = analyze(sample);
  const vis = visibleItems(a.items);
  const c = vis.filter((i) => i.status === "CONFIRMED").length;
  const u = vis.filter((i) => i.status === "UNCLEAR").length;
  const m = vis.filter((i) => i.status === "MISSING").length;
  const qs = buildQuestions(a.items).length;

  return (
    <>
      <Header
        nav={
          <>
            <a href="#how-it-works" className={navLink}>How it works</a>
            <Link href="/app" className={navLink}>Workspace</Link>
          </>
        }
        right={
          <Link href="/app" className={`${btnPrimary} px-gutter-md py-gutter-sm font-label text-label-lg`}>
            Start now <span className="material-symbols-outlined text-body-md" aria-hidden="true">arrow_forward</span>
          </Link>
        }
      />
      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg py-section flex flex-col gap-gutter-xl">
        <section className="flex flex-col items-center text-center gap-gutter-lg pt-gutter-lg">
          <span className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-dark-surface-container-low border border-dark-outline-variant text-dark-primary">
            <span className="material-symbols-outlined text-body-sm" aria-hidden="true">verified_user</span>
            <span className="font-label text-label-sm">No account needed · Briefs are saved in your browser</span>
          </span>
          <h1 className="font-display text-display-lg text-dark-on-surface text-balance max-w-2xl">BriefReady</h1>
          <p className="text-body-lg text-dark-on-surface-variant text-pretty max-w-xl">
            Paste a vague WhatsApp or email request. Get a draft brief built from the client&apos;s exact words, and the questions to ask before you quote.
          </p>

          <figure className="w-full max-w-2xl bg-dark-surface-container-low border border-dark-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-md text-left">
            <figcaption className="font-label text-label-sm text-dark-on-surface-variant">Example request</figcaption>
            <blockquote className="text-body-lg text-dark-on-surface text-pretty">“{sample}”</blockquote>
            <div className="flex flex-wrap gap-gutter-sm">
              <span className="px-gutter-sm py-gutter-xs rounded-full bg-status-confirmed-bg text-status-confirmed-fg font-label text-label-sm">{c} confirmed</span>
              <span className="px-gutter-sm py-gutter-xs rounded-full bg-status-unclear-bg text-status-unclear-fg font-label text-label-sm">{u} unclear</span>
              <span className="px-gutter-sm py-gutter-xs rounded-full bg-status-missing-bg text-status-missing-fg font-label text-label-sm">{m} missing</span>
              <span className="px-gutter-sm py-gutter-xs rounded-full border border-dark-outline-variant text-dark-on-surface-variant font-label text-label-sm">{qs} questions for the client</span>
            </div>
          </figure>

          <div className="flex flex-wrap items-center justify-center gap-gutter-md pt-gutter-xs">
            <Link href="/app" className={`${btnPrimary} px-gutter-xl py-gutter-md font-title text-title-sm`}>
              Start now <span className="material-symbols-outlined text-body-lg" aria-hidden="true">arrow_forward</span>
            </Link>
            <Link href="/app?sample=1" className="inline-flex items-center justify-center rounded-md bg-dark-surface-container-low text-dark-on-surface border border-dark-outline-variant hover:bg-dark-surface-container transition-colors duration-state-change px-gutter-lg py-gutter-md font-label text-label-lg">
              Try the example above
            </Link>
          </div>
        </section>

        <section id="how-it-works" aria-label="What it does" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch pt-gutter-md">
          {[
            ["verified", "Evidence checked by code", "Every quote we show is looked up in the pasted message. If it is not there, it is dropped."],
            ["rule", "Raised because you said…", "A decision the client did not mention is flagged with the phrase that made it relevant, such as a payment gateway."],
            ["quiz", "Questions that get answers", "Vague words like “modern” come with concrete options to pick from, ranked by what blocks a quote first."],
          ].map(([icon, title, body]) => (
            <article key={title} className="h-full bg-dark-surface-container-low border border-dark-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm text-dark-primary">
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">{icon}</span>
                <h2 className="font-title text-title-sm text-dark-on-surface">{title}</h2>
              </div>
              <p className="text-body-sm text-dark-on-surface-variant text-pretty">{body}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="border-t border-dark-outline-variant bg-dark-surface-container-low">
        <div className="max-w-7xl mx-auto px-gutter-lg py-gutter-md flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
          <span className="text-body-sm text-dark-on-surface-variant">Your text is sent to the server for analysis and is not stored there. Saved briefs stay in your browser.</span>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">Team Out of Context</span>
        </div>
      </footer>
    </>
  );
}

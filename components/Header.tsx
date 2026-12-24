import Link from "next/link";
import { ReactNode } from "react";

export default function Header({ nav, right }: { nav?: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 bg-dark-surface-container-low border-b border-dark-outline-variant">
      <div className="max-w-7xl mx-auto px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-lg">
        <div className="flex items-center gap-gutter-xl">
          <Link href="/" className="flex items-center gap-gutter-sm text-dark-on-surface">
            <span className="w-8 h-8 rounded bg-dark-primary text-dark-on-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">fact_check</span>
            </span>
            <span className="font-headline text-headline-md text-dark-on-surface">BriefReady</span>
          </Link>
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-gutter-xs">{nav}</nav>
        </div>
        <div className="flex items-center gap-gutter-sm">{right}</div>
      </div>
    </header>
  );
}

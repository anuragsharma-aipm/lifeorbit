"use client";

import type { ReactNode } from "react";
import { Logo } from "./logo";
import { LanguageSwitch } from "./shell";
import { cn } from "./ui";

/** The frame for screens that come before the main app. */
export function Entry({ children, wide, save }: { children: ReactNode; wide?: boolean; save?: boolean }) {
  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <svg viewBox="0 0 800 800" aria-hidden className="pointer-events-none absolute -end-72 -top-80 size-[50rem] opacity-70">
        {[150, 230, 310, 390].map((r) => <circle key={r} cx="400" cy="400" r={r} fill="none" stroke="var(--line)" strokeWidth="1.5" />)}
        <circle cx="180" cy="470" r="9" fill="var(--violet)" /><circle cx="292" cy="691" r="6" fill="var(--wheel-gold)" /><circle cx="332" cy="535" r="5" fill="var(--wheel-good)" />
      </svg>
      <header className="relative mx-auto flex max-w-5xl items-center justify-between px-5 py-5"><Logo /><LanguageSwitch save={save} /></header>
      <main className={cn("relative mx-auto px-5 pt-4 pb-20 md:pt-10", wide ? "max-w-4xl" : "max-w-xl")}>{children}</main>
    </div>
  );
}

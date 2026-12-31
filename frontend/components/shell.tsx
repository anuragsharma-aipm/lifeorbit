"use client";

import { Bell, BookOpen, Bot, CalendarDays, ChartSpline, CircleDot, ClipboardList, Languages, Menu as MenuIcon, NotebookPen, Orbit as OrbitIcon, Repeat, Settings, Sun, Target } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import { LOCALES } from "@/lib/i18n";
import { useDates, useProfile } from "@/lib/use-names";
import { Logo, Mark } from "./logo";
import { signOut, useApp, useProfileSync } from "./providers";
import { Button, cn, Dialog, Failed, IconButton, Loading, Menu, MenuItem } from "./ui";
import { useErrorText } from "@/lib/api";

const NAV = [
  { key: "today", href: "/today", icon: Sun },
  { key: "orbit", href: "/orbit", icon: OrbitIcon },
  { key: "goals", href: "/goals", icon: Target },
  { key: "habits", href: "/habits", icon: Repeat },
  { key: "team", href: "/team", icon: Bot },
  { key: "insights", href: "/insights", icon: ChartSpline },
  { key: "journal", href: "/journal", icon: NotebookPen },
  { key: "calendar", href: "/calendar", icon: CalendarDays },
  { key: "reviews", href: "/reviews", icon: BookOpen },
  { key: "settings", href: "/settings", icon: Settings },
] as const;
const ON_PHONE = ["today", "orbit", "goals", "habits"];

export function LanguageSwitch({ save }: { save?: boolean }) {
  const { locale, setLocale } = useApp();
  const t = useTranslations("nav");
  const send = useSend((l: string) => ({ path: "/profile", method: "PATCH", body: { locale: l } }), { quiet: true });
  return (
    <Menu trigger={<Button variant="ghost" size="sm" aria-label={t("language")}><Languages size={17} aria-hidden />{LOCALES.find((l) => l.code === locale)?.short}</Button>}>
      {LOCALES.map((l) => <MenuItem key={l.code} lang={l.code} onSelect={async () => { if (save) await send.mutateAsync(l.code).catch(() => undefined); await setLocale(l.code); }}>{l.name}</MenuItem>)}
    </Menu>
  );
}

function Notifications() {
  const t = useTranslations("notifications");
  const nav = useTranslations("nav");
  const { data } = useApi<{ unread: number; items: { id: string; key: string; params: Record<string, string>; href: string; read_at: string | null; created_at: string }[] }>("/notifications", { refetchInterval: 60_000 });
  const read = useSend(() => ({ path: "/notifications/read" }), { quiet: true });
  const dates = useDates();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <IconButton label={data?.unread ? t("unread", { n: data.unread }) : nav("notifications")} onClick={() => setOpen(true)} className="relative">
        <Bell size={18} />
        {!!data?.unread && <span className="absolute end-1.5 top-1.5 size-2.5 rounded-full border-2 border-(--bg) bg-primary" />}
      </IconButton>
      <Dialog open={open} onClose={() => { setOpen(false); if (data?.unread) read.mutate(); }} title={nav("notifications")}>
        {!data?.items.length && <p className="text-sm text-muted">{t("empty")}</p>}
        <ul className="divide-y divide-line">
          {data?.items.map((n) => (
            <li key={n.id}>
              <button className="flex w-full items-center justify-between gap-4 py-3 text-start text-sm" onClick={() => { setOpen(false); read.mutate(); router.push(n.href || "/today"); }}>
                <span className={cn(!n.read_at && "font-semibold")}>{t.has(`k_${n.key}` as never) ? t(`k_${n.key}` as never, n.params as never) : n.key}</span>
                <span className="shrink-0 text-xs text-muted">{dates.ago(n.created_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  const { data: profile, error, refetch } = useProfile();
  const text = useErrorText();
  const path = usePathname();
  const router = useRouter();
  const [more, setMore] = useState(false);
  useProfileSync(profile);
  const early = path.startsWith("/settings"); // open before onboarding too, so that an export can be restored first

  useEffect(() => {
    if (error?.status === 401) router.replace("/login");
    else if (profile && !profile.onboarded && !early) router.replace("/welcome");
  }, [error, profile, router, early]);

  if (error && error.status !== 401) return <main className="mx-auto max-w-md p-6"><Failed text={text(error)} retry={() => refetch()} /></main>;
  if (!profile || (!profile.onboarded && !early)) return <Loading className="min-h-dvh" />;
  const here = (href: string) => path === href || path.startsWith(`${href}/`);
  const link = (n: (typeof NAV)[number], extra?: string) => (
    <Link key={n.key} href={n.href} aria-current={here(n.href) ? "page" : undefined} onClick={() => setMore(false)}
      className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors", here(n.href) ? "bg-primary-soft text-primary" : "text-muted hover:bg-sunken hover:text-ink", extra)}>
      <n.icon size={18} aria-hidden />{t(n.key)}
    </Link>
  );

  return (
    <div className="lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-[70] rounded-xl bg-primary px-4 py-3 text-primary-ink focus:not-sr-only focus:fixed focus:start-3 focus:top-3">{t("skip")}</a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-line px-3 py-5 lg:flex">
        <Link href="/today" className="mb-7 px-3"><Logo /></Link>
        <nav aria-label={t("main")} className="flex flex-1 flex-col gap-0.5 overflow-y-auto">{NAV.map((n) => link(n))}</nav>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line/60 bg-bg/95 px-4 md:px-8 lg:border-0">
          <Link href="/today" className="lg:hidden" aria-label="LifeOrbit"><Mark /></Link>
          <div className="ms-auto flex items-center gap-1">
            <LinkToTrack label={t("track")} />
            <LanguageSwitch save />
            <Notifications />
            <Menu trigger={<button aria-label={t("account")} className="ms-1 grid size-11 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary md:size-9">{(profile.preferred_name || profile.user.email || "?").slice(0, 1).toUpperCase()}</button>}>
              <MenuItem onSelect={() => router.push("/settings/profile")}>{t("profile")}</MenuItem>
              <MenuItem onSelect={() => router.push("/settings/privacy")}>{t("privacy")}</MenuItem>
              <MenuItem onSelect={signOut}>{profile.user.is_demo ? t("leave_demo") : t("sign_out")}</MenuItem>
            </Menu>
          </div>
        </header>
        {profile.user.is_demo && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gold-soft px-4 py-2 text-sm md:px-8">
            <span>{t("demo_note")}</span><button className="font-semibold underline" onClick={signOut}>{t("leave_demo")}</button>
          </div>
        )}
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-5 pb-28 outline-none md:px-8 lg:pb-16">{children}</main>
      </div>
      <nav aria-label={t("main")} className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.filter((n) => ON_PHONE.includes(n.key)).map((n) => (
          <Link key={n.key} href={n.href} aria-current={here(n.href) ? "page" : undefined} className={cn("flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-[0.7rem] font-semibold", here(n.href) ? "text-primary" : "text-muted")}>
            <n.icon size={21} aria-hidden /><span className="max-w-full truncate">{t(`${n.key}_short` as never)}</span>
          </Link>
        ))}
        <button onClick={() => setMore(true)} aria-haspopup="dialog" className="flex min-h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold text-muted"><MenuIcon size={21} aria-hidden />{t("more")}</button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title={t("more")}>
        <nav aria-label={t("more")} className="grid gap-1">
          {NAV.filter((n) => !ON_PHONE.includes(n.key)).map((n) => link(n, "min-h-12 text-base text-ink"))}
          <Link href="/track" onClick={() => setMore(false)} className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium"><ClipboardList size={18} aria-hidden />{t("track")}</Link>
        </nav>
      </Dialog>
    </div>
  );
}
const LinkToTrack = ({ label }: { label: string }) => (
  <Link href="/track" className="hidden min-h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-sunken hover:text-ink sm:flex"><CircleDot size={16} aria-hidden />{label}</Link>
);

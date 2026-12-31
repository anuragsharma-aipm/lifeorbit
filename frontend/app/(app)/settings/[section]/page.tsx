"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useTranslations } from "use-intl";
import { SECTIONS } from "@/components/settings/sections";
import { TextLink } from "@/components/shared";
import { cn, Loading, PageHeader } from "@/components/ui";
import { useProfile } from "@/lib/use-names";

export default function Section() {
  const t = useTranslations("settings");
  const { section } = useParams<{ section: string }>();
  const { data: profile } = useProfile();
  const here = SECTIONS.find((s) => s.key === section);
  if (!here) notFound();
  if (!profile) return <Loading />;
  const Body = here.body;
  return (
    <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">
      <nav aria-label={t("title")} className="hidden lg:block"><ul className="sticky top-20 space-y-0.5">{SECTIONS.filter((s) => s.key !== "admin" || profile.user.role === "admin").map((s) => <li key={s.key}><Link href={`/settings/${s.key}`} aria-current={s.key === section ? "page" : undefined} className={cn("block rounded-lg px-3 py-2 text-sm", s.key === section ? "bg-primary-soft font-semibold text-primary" : "text-muted hover:text-ink")}>{t(`s_${s.key}`)}</Link></li>)}</ul></nav>
      <div className="max-w-3xl min-w-0"><div className="lg:hidden"><TextLink href="/settings">← {t("title")}</TextLink></div><PageHeader title={t(`s_${here.key}`)} intro={t(`s_${here.key}_text`)} /><Body profile={profile} /></div>
    </div>
  );
}

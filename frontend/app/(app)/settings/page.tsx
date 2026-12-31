"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "use-intl";
import { PageHeader } from "@/components/ui";
import { SECTIONS } from "@/components/settings/sections";
import { useProfile } from "@/lib/use-names";

export default function Settings() {
  const t = useTranslations("settings");
  const { data } = useProfile();
  return (
    <>
      <PageHeader title={t("title")} />
      <ul className="grid border-t border-line sm:grid-cols-2 sm:gap-x-10">
        {SECTIONS.filter((s) => s.key !== "admin" || data?.user.role === "admin").map((s) => (
          <li key={s.key} className="border-b border-line"><Link href={`/settings/${s.key}`} className="group flex min-h-18 items-center gap-4 py-3"><s.icon size={20} className="shrink-0 text-primary" aria-hidden /><span className="min-w-0 flex-1"><span className="font-semibold group-hover:text-primary">{t(`s_${s.key}`)}</span><span className="block text-sm text-muted">{t(`s_${s.key}_text`)}</span></span><ChevronRight size={17} className="text-muted rtl:rotate-180" aria-hidden /></Link></li>))}
      </ul>
    </>
  );
}

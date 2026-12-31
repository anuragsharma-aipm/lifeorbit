"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "use-intl";
import { Entry } from "@/components/entry";
import { useApp } from "@/components/providers";
import { Badge, cn } from "@/components/ui";
import { useSend } from "@/lib/api";

const PEOPLE = [
  { key: "anurag", areas: ["career", "learning", "family"] }, { key: "priya", areas: ["learning", "career", "physical"] },
  { key: "rajesh", areas: ["physical", "friendships", "community"] }, { key: "aisha", areas: ["family", "mental", "recreation"] }, { key: "seeker", areas: [] },
] as const;

export default function Demo() {
  const t = useTranslations("demo");
  const area = useTranslations("dimensions");
  const { locale } = useApp();
  const start = useSend<string, { go: string }>((persona) => ({ path: "/demo", body: { persona, locale } }), { keep: true, onSuccess: (r) => { location.href = r.go; } });
  return (
    <Entry wide>
      <h1 className="font-display text-4xl">{t("title")}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t("intro")}</p>
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {PEOPLE.map((p) => (
          <li key={p.key}>
            <button disabled={start.isPending} onClick={() => start.mutate(p.key)} className={cn("group flex w-full items-center gap-5 py-5 text-start", start.isPending && start.variables !== p.key && "opacity-50")}>
              <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-violet/50 font-display text-xl text-primary" aria-hidden>{p.key === "seeker" ? "?" : t(`${p.key}_name`).slice(0, 1)}</span>
              <span className="min-w-0 flex-1">
                <span className="font-display text-xl">{t(`${p.key}_name`)}</span>
                <span className="mt-0.5 block text-sm text-muted">{t(`${p.key}_text`)}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">{p.areas.map((a) => <Badge key={a}>{area(a as never)}</Badge>)}</span>
              </span>
              <ArrowRight className="shrink-0 text-muted transition-transform group-hover:translate-x-1 rtl:rotate-180" size={20} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Entry>
  );
}

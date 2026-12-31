"use client";

import { HeartHandshake } from "lucide-react";
import { useTranslations } from "use-intl";
import { useProfile } from "@/lib/use-names";

// Checked December 2026. Review these before every release: see docs/RESPONSIBLE_AI notes.
const LINES: Record<string, { name: string; phone: string }[]> = {
  GB: [{ name: "Samaritans", phone: "116 123" }],
  IE: [{ name: "Samaritans", phone: "116 123" }],
  IN: [{ name: "Tele-MANAS", phone: "14416" }],
  US: [{ name: "988 Suicide & Crisis Lifeline", phone: "988" }],
};

/** Shown when someone's own words suggest they may be struggling. It never blocks what they were doing. */
export function SupportCard() {
  const t = useTranslations("support");
  const { data } = useProfile();
  const zone = { "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Europe/London": "GB", "Europe/Dublin": "IE" }[data?.timezone ?? ""];
  const lines = LINES[data?.country || zone || ""] ?? [];
  return (
    <section role="status" className="rise rounded-2xl border border-line bg-primary-soft p-5">
      <h2 className="flex items-center gap-2 font-semibold"><HeartHandshake size={19} aria-hidden />{t("title")}</h2>
      <p className="mt-2 text-sm">{t("text")}</p>
      <ul className="mt-3 space-y-1.5 text-sm font-semibold">
        {lines.map((l) => <li key={l.name}>{l.name}: <a className="underline" href={`tel:${l.phone.replace(/ /g, "")}`}>{l.phone}</a></li>)}
        <li><a className="underline" href="https://findahelpline.com" target="_blank" rel="noreferrer">{t("find")}</a></li>
      </ul>
      <p className="mt-3 text-sm">{t("emergency")}</p>
    </section>
  );
}

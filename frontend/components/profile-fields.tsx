"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { api } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { num } from "@/lib/use-names";
import { useApp } from "./providers";
import { Chips, Field, Input, Select, Switch, Textarea } from "./ui";
import { ZoneSelect } from "./zone-select";

const ABOUT = ["life_stage", "values", "responsibilities", "interests", "existing_habits", "aspirations", "challenges", "communication"] as const;
export const COACHING = ["gentle", "direct", "curious", "structured"] as const;
export const COUNTRIES = ["GB", "IN", "US", "CA", "AU", "NZ", "IE", "AE", "SG", "ZA", "DE", "FR", "ES", "IT", "NL", "SE", "NP", "BD", "LK", "PK", "MU", "FJ", "MY", "KE", "NG"];
const MONEY: Record<string, string> = { GB: "GBP", IN: "INR", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", AE: "AED", SG: "SGD", ZA: "ZAR", SE: "SEK", NP: "NPR", BD: "BDT", LK: "LKR", PK: "PKR", MU: "MUR", FJ: "FJD", MY: "MYR", KE: "KES", NG: "NGN" };

export function useProfileForm(p: Profile) {
  const { setLook } = useApp();
  const said = (k: string) => { const v = p.about?.[k]; return Array.isArray(v) ? v.join(", ") : (v ?? ""); };
  const [f, setF] = useState({
    preferred_name: p.preferred_name, timezone: p.timezone, country: p.country, currency: p.currency, weekly_hours: p.weekly_hours?.toString() ?? "",
    coaching_style: p.coaching_style, detail_level: p.detail_level, text_size: p.text_size, reduced_motion: p.reduced_motion, balance_note: p.balance_note ?? "",
    about: Object.fromEntries(ABOUT.map((k) => [k, said(k)])) as Record<string, string>,
  });
  const [problem, setProblem] = useState("");
  const set = (x: Partial<typeof f>) => { setF((old) => ({ ...old, ...x })); if (x.text_size) setLook({ text: x.text_size }); if (x.reduced_motion !== undefined) setLook({ motion: x.reduced_motion ? "reduced" : "auto" }); };
  const save = (more: Record<string, string> = {}) => {
    const words = Object.fromEntries(Object.entries({ ...f.about, ...more }).filter(([k, v]) => v || p.about?.[k]));
    return api<Profile>("/profile", { method: "PATCH", body: { ...f, weekly_hours: num(f.weekly_hours), balance_note: f.balance_note || null, about: { ...(p.about ?? {}), ...words } } });
  };
  return { f, set, save, problem, setProblem };
}

export function ProfileFields({ form, full }: { form: ReturnType<typeof useProfileForm>; full?: boolean }) {
  const t = useTranslations("profile");
  const { locale } = useApp();
  const { f, set } = form;
  const land = new Intl.DisplayNames([locale], { type: "region" });
  const area = (k: (typeof ABOUT)[number]) => <Field key={k} label={t(k)} hint={t(`${k}_hint`)}>{(p) => <Textarea {...p} rows={2} maxLength={2000} value={f.about[k]} onChange={(e) => set({ about: { ...f.about, [k]: e.target.value } })} />}</Field>;
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("preferred_name")}>{(p) => <Input {...p} maxLength={80} value={f.preferred_name} onChange={(e) => set({ preferred_name: e.target.value })} />}</Field>
        <Field label={t("weekly_hours")} hint={t("weekly_hours_hint")}>{(p) => <Input {...p} type="number" min={0} max={112} step="0.5" value={f.weekly_hours} onChange={(e) => set({ weekly_hours: e.target.value })} />}</Field>
        <Field label={t("country")} hint={t("country_hint")}>{(p) => <Select {...p} value={f.country} onChange={(e) => set({ country: e.target.value, currency: MONEY[e.target.value] ?? (e.target.value ? "EUR" : f.currency) })}><option value="">{t("not_said")}</option>{COUNTRIES.map((k) => <option key={k} value={k}>{land.of(k)}</option>)}</Select>}</Field>
        <Field label={t("timezone")}>{(p) => <ZoneSelect id={p.id} value={f.timezone} onChange={(timezone) => set({ timezone })} />}</Field>
      </div>
      <div><h3 className="mb-2 text-sm font-semibold">{t("coaching_style")}</h3>
        <Chips label={t("coaching_style")} value={f.coaching_style} onChange={(coaching_style) => set({ coaching_style })} options={COACHING.map((k) => ({ value: k as string, label: t(`style_${k}`) }))} /></div>
      {full && <>{ABOUT.map(area)}
        <Field label={t("balance_note")} hint={t("balance_note_hint")}>{(p) => <Textarea {...p} rows={2} maxLength={2000} value={f.balance_note} onChange={(e) => set({ balance_note: e.target.value })} />}</Field></>}
      <details className="rounded-xl border border-line px-4 py-1" open={full}>
        <summary className="flex min-h-11 items-center text-sm font-semibold">{t("accessibility")}</summary>
        <div className="pb-3">
          <Switch label={t("large_text")} checked={f.text_size === "large"} onChange={(v) => set({ text_size: v ? "large" : "normal" })} />
          <Switch label={t("reduced_motion")} checked={f.reduced_motion} onChange={(reduced_motion) => set({ reduced_motion })} />
          <Switch label={t("calm")} hint={t("calm_hint")} checked={f.detail_level === "calm"} onChange={(v) => set({ detail_level: v ? "calm" : "full" })} />
        </div>
      </details>
    </div>
  );
}

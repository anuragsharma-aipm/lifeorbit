"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { useApi, useErrorText, useSend } from "@/lib/api";
import { LOCALES } from "@/lib/i18n";
import type { Dashboards as Boards, Profile, Status } from "@/lib/types";
import { ProfileFields, useProfileForm } from "../profile-fields";
import { useApp } from "../providers";
import { TextLink } from "../shared";
import { TemplatePicker } from "../template-picker";
import { Button, Card, CardTitle, Chips, Confirm, Field, Input, Loading, Notice, Switch } from "../ui";

export function usePatchProfile() {
  const c = useTranslations("common");
  return useSend<Record<string, unknown>>((body) => ({ path: "/profile", method: "PATCH", body }), { done: c("saved") });
}

export function PersonalProfile({ profile }: { profile: Profile }) {
  const c = useTranslations("common");
  const t = useTranslations("settings");
  const text = useErrorText();
  const form = useProfileForm(profile);
  const [currency, setCurrency] = useState(profile.currency);
  const patch = usePatchProfile();
  const submit = async () => { try { form.setProblem(""); await form.save(); patch.mutate({ currency: form.f.currency !== profile.currency ? form.f.currency : currency }); } catch (e) { form.setProblem(text(e)); } };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <ProfileFields form={form} full />
      <Field label={t("currency")} hint={t("currency_hint")} className="mt-5 max-w-40">{(p) => <Input {...p} pattern="[A-Z]{3}" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />}</Field>
      {form.problem && <Notice tone="gold" className="mt-4"><span role="alert">{form.problem}</span></Notice>}
      <Button type="submit" className="mt-6" busy={patch.isPending}>{c("save")}</Button>
    </form>
  );
}

export function LanguageSection() {
  const t = useTranslations("settings");
  const { locale, setLocale } = useApp();
  const patch = usePatchProfile();
  return <div className="space-y-4"><Chips label={t("s_language")} value={locale} onChange={async (l) => { await setLocale(l); patch.mutate({ locale: l }); }} options={LOCALES.map((l) => ({ value: l.code, label: l.name }))} /><p className="text-sm text-muted">{t("language_note")}</p></div>;
}

export function Appearance({ profile }: { profile: Profile }) {
  const t = useTranslations("settings");
  const p = useTranslations("profile");
  const patch = usePatchProfile();
  return (
    <div className="space-y-5"><div><h2 className="mb-2 text-sm font-semibold">{t("theme")}</h2><Chips label={t("theme")} value={profile.theme} onChange={(theme) => patch.mutate({ theme })} options={(["system", "light", "dark"] as const).map((k) => ({ value: k, label: t(`th_${k}`) }))} /></div>
      <Switch label={p("large_text")} checked={profile.text_size === "large"} onChange={(v) => patch.mutate({ text_size: v ? "large" : "normal" })} /><Switch label={p("reduced_motion")} checked={profile.reduced_motion} onChange={(reduced_motion) => patch.mutate({ reduced_motion })} /><Switch label={p("calm")} hint={p("calm_hint")} checked={profile.detail_level === "calm"} onChange={(v) => patch.mutate({ detail_level: v ? "calm" : "full" })} />
      <WaterGoal profile={profile} /></div>
  );
}
function WaterGoal({ profile }: { profile: Profile }) {
  const t = useTranslations("settings");
  const c = useTranslations("common");
  const patch = usePatchProfile();
  const [v, setV] = useState(String(profile.water_goal_ml));
  return <form className="flex max-w-sm items-end gap-2" onSubmit={(e) => { e.preventDefault(); patch.mutate({ water_goal_ml: Number(v) }); }}><Field label={t("water_goal")} className="flex-1">{(p) => <Input {...p} type="number" min={250} max={8000} step={50} value={v} onChange={(e) => setV(e.target.value)} />}</Field><Button type="submit" variant="soft">{c("save")}</Button></form>;
}

export function Dashboards() {
  const t = useTranslations("dashboard");
  const c = useTranslations("common");
  const { data } = useApi<Boards>("/dashboards");
  const use = useSend((id: string) => ({ path: `/dashboards/${id}/activate` }), { done: c("saved") });
  const make = useSend((k: string) => ({ path: `/dashboards/from-template/${k}` }), { done: t("made") });
  const del = useSend((id: string) => ({ path: `/dashboards/${id}`, method: "DELETE" }));
  if (!data) return <Loading />;
  const called = (x: { name: string; template: string }) => x.name || t(`t_${x.template}` as never);
  return (
    <div className="space-y-8"><section><h2 className="mb-2 font-semibold">{t("yours")}</h2><ul className="divide-y divide-line border-y border-line">{data.dashboards.map((x) => <li key={x.id} className="flex min-h-13 items-center gap-2 text-sm"><span className="flex-1 font-medium">{called(x)}</span>{x.active ? <span className="text-muted">{t("in_use")}</span> : <><Button size="sm" variant="soft" onClick={() => use.mutate(x.id)}>{t("use")}</Button><Confirm trigger={<Button size="sm" variant="ghost">{c("delete")}</Button>} title={c("delete_sure")} text={c("delete_text", { name: called(x) })} action={c("delete")} onConfirm={() => del.mutate(x.id)} /></>}</li>)}</ul><p className="mt-3 text-sm text-muted">{t("where_edit")} <TextLink href="/today">{t("go_today")}</TextLink></p></section>
      <section><h2 className="mb-3 font-semibold">{t("new_from_template")}</h2><TemplatePicker templates={data.templates} value={null} onChange={(k) => !make.isPending && make.mutate(k)} /></section></div>
  );
}

export function Notifications({ profile }: { profile: Profile }) {
  const t = useTranslations("settings");
  const patch = usePatchProfile();
  const { data } = useApi<Status>("/status");
  const on = (k: string, d = true) => profile.notify?.[k] ?? d;
  return (
    <div className="space-y-6"><section><h2 className="font-semibold">{t("in_app")}</h2><Switch label={t("n_agents")} checked={on("agents")} onChange={(agents) => patch.mutate({ notify: { agents } })} /><Switch label={t("n_reports")} checked={on("reports")} onChange={(reports) => patch.mutate({ notify: { reports } })} /></section>
      <section><h2 className="font-semibold">{t("auto_reviews")}</h2><Switch label={t("auto_weekly")} hint={t("auto_weekly_hint")} checked={profile.reviews?.weekly ?? true} onChange={(weekly) => patch.mutate({ reviews: { weekly } })} /><Switch label={t("auto_monthly")} hint={t("auto_monthly_hint")} checked={profile.reviews?.monthly ?? true} onChange={(monthly) => patch.mutate({ reviews: { monthly } })} /></section>
      <Notice>{t(data?.email ? "email_on" : "email_off")}</Notice><p className="text-sm text-muted">{t("quiet")}</p></div>
  );
}

const TOPICS = ["index", "gap", "habits", "goals", "recovery", "forecast", "missing"] as const;
export function Help() {
  const t = useTranslations("help");
  const { data } = useApi<Status>("/status");
  return (
    <div className="space-y-8">
      <Card><CardTitle>{t("start")}</CardTitle><ul className="list-disc space-y-1 ps-5 text-sm">{([["/today/start", "h_start"], ["/today/close", "h_close"], ["/orbit", "h_orbit"], ["/goals/direction", "h_direction"], ["/team/new", "h_agent"]] as const).map(([href, k]) => <li key={k}><TextLink href={href}>{t(k)}</TextLink></li>)}</ul></Card>
      <section><h2 className="font-display text-2xl">{t("formulas")}</h2><p className="mt-1 mb-3 text-sm text-muted">{t("formulas_text")}</p><div className="divide-y divide-line border-y border-line">{TOPICS.map((k) => <details key={k} className="py-1"><summary className="flex min-h-11 items-center font-medium">{t(`f_${k}`)}</summary><p className="pb-3 text-sm text-muted">{t(`f_${k}_text`)}</p></details>)}</div></section>
      <section className="space-y-2 text-sm"><h2 className="font-display text-2xl">{t("limits")}</h2><p>{t("limits_text")}</p></section>
      <p className="text-sm"><a className="font-semibold text-primary underline" href="https://github.com/anuragsharmasuccess-eng/lifeorbit/tree/main/docs" target="_blank" rel="noreferrer">{t("docs")}</a> <span className="text-muted">LifeOrbit {data?.version}, Apache-2.0</span></p>
    </div>
  );
}

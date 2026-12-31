"use client";

import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { api, useApi, useErrorText } from "@/lib/api";
import type { AgentConfig, Agents, AiSettings, Engine, Provider, Run, Subscription } from "@/lib/types";
import { num, useProfile } from "@/lib/use-names";
import { Avatar } from "./avatar";
import { DayChips } from "./habit-form";
import { RunView, useAgentRun } from "./run-view";
import { FeedForm } from "./source-forms";
import { Button, Chips, cn, Field, Input, Notice, Select, Switch, Textarea } from "./ui";

export const BLANK: AgentConfig = {
  name: "", avatar: "star", template: null, purpose: "", personality: "", instructions: "", knowledge: null, provider_id: null, model: "", use_ai: true, scopes: [], feed_ids: [], keywords: [],
  schedule: { type: "manual", time: "07:00", days: [0], day: 1 }, timezone: "", output_format: "briefing", max_words: 300, notify_app: true, notify_email: false, memory: false, may_propose: false, monthly_cost_limit: null,
};
const STEPS = ["what", "info", "when", "how", "review", "test"] as const;
const clean = (a: AgentConfig): AgentConfig => Object.fromEntries(Object.keys(BLANK).map((k) => [k, a[k as keyof AgentConfig] ?? BLANK[k as keyof AgentConfig]])) as unknown as AgentConfig;

export function AgentBuilder({ from, id }: { from: Partial<AgentConfig>; id?: string }) {
  const t = useTranslations("builder");
  const c = useTranslations("common");
  const s = useTranslations("scopes");
  const text = useErrorText();
  const router = useRouter();
  const [a, setA] = useState<AgentConfig>(() => clean({ ...BLANK, ...from }));
  const [step, setStep] = useState(0);
  const [saved, setSaved] = useState(id);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState((from.keywords ?? []).join(", "));
  const { data: base } = useApi<Agents>("/agents");
  const { data: profile } = useProfile();
  const { data: ai } = useApi<AiSettings>("/ai/settings");
  const { data: subs } = useApi<Subscription[]>("/integrations/subscriptions");
  const { data: providers } = useApi<Provider[]>("/ai/providers");
  const [cost, setCost] = useState<{ engine: Engine | null; tokens_in: number; tokens_out: number; per_run: number | null; per_month: number | null } | null>(null);
  const run = useAgentRun(saved);
  const head = useRef<HTMLHeadingElement>(null);
  const set = (x: Partial<AgentConfig>) => setA((old) => ({ ...old, ...x }));
  const plan = (x: Partial<AgentConfig["schedule"]>) => set({ schedule: { ...a.schedule, ...x } });
  const feeds = (subs ?? []).filter((x) => x.kind === "rss");
  useEffect(() => { if (step) { head.current?.focus(); scrollTo({ top: 0 }); } }, [step]);
  useEffect(() => { if (STEPS[step] === "review") api<typeof cost>("/agents/estimate", { method: "POST", body: { ...a, name: a.name || "–" } }).then(setCost).catch((e) => setProblem(text(e)));
    // Measured once, on arriving at this step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const store = async () => {
    setBusy(true); setProblem("");
    try { const r = await api<{ id: string }>(saved ? `/agents/${saved}` : "/agents", { method: saved ? "PUT" : "POST", body: a }); setSaved(r.id); return r.id; } catch (e) { setProblem(text(e)); return null; } finally { setBusy(false); }
  };
  const next = async () => {
    setProblem("");
    if (step === 0 && !a.name.trim()) return setProblem(t("need_name"));
    if (STEPS[step] === "review" && !(await store())) return;
    setStep(step + 1);
  };
  const activate = async () => { setBusy(true); try { await api(`/agents/${saved}/activate`, { method: "POST", body: {} }); router.push(`/team/${saved}`); } catch (e) { setProblem(text(e)); setBusy(false); } };

  return (
    <div className="mx-auto max-w-2xl">
      <ol className="mb-7 grid grid-cols-6 gap-1.5">{STEPS.map((k, i) => <li key={k}><button disabled={i > step} onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined} className="w-full text-start disabled:cursor-default"><span className={cn("block h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-line")} /><span className={cn("mt-1.5 hidden text-xs sm:block", i === step ? "font-semibold" : "text-muted")}>{t(`step_${k}`)}</span><span className="sr-only sm:hidden">{t(`step_${k}`)}</span></button></li>)}</ol>
      <h2 ref={head} tabIndex={-1} className="mb-1 font-display text-3xl outline-none">{t(`q_${STEPS[step]}`)}</h2><p className="mb-6 text-muted">{t(`q_${STEPS[step]}_hint`)}</p>

      {step === 0 && <div className="space-y-5">
        <Field label={c("name")}>{(p) => <Input {...p} maxLength={80} value={a.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <div role="radiogroup" aria-label={t("avatar")} className="flex flex-wrap gap-1.5">{base?.avatars.map((x) => <button key={x} type="button" role="radio" aria-checked={a.avatar === x} aria-label={t(`av_${x}` as never)} onClick={() => set({ avatar: x })} className={cn("rounded-full p-1", a.avatar === x && "bg-primary")}><Avatar name={x} size={38} /></button>)}</div>
        <Field label={t("purpose")}>{(p) => <Input {...p} maxLength={500} value={a.purpose} onChange={(e) => set({ purpose: e.target.value })} />}</Field>
        <Field label={t("instructions")} hint={t("instructions_hint")}>{(p) => <Textarea {...p} rows={7} maxLength={8000} value={a.instructions} onChange={(e) => set({ instructions: e.target.value })} />}</Field>
        <Field label={t("knowledge")} hint={t("knowledge_hint")}>{(p) => <Textarea {...p} rows={3} maxLength={20000} value={a.knowledge ?? ""} onChange={(e) => set({ knowledge: e.target.value || null })} />}</Field></div>}

      {step === 1 && <div>
        <ul className="divide-y divide-line border-y border-line">{base?.scopes.map((k) => <li key={k}><Switch label={s(k as never)} hint={k === "journal" ? t("journal_warning") : t(`scope_${k}` as never)} checked={a.scopes.includes(k)} onChange={(on) => set({ scopes: on ? [...a.scopes, k] : a.scopes.filter((x) => x !== k) })} /></li>)}</ul>
        {a.scopes.includes("news") && <section className="mt-6 space-y-4 rounded-2xl border border-line bg-surface p-5"><h3 className="font-semibold">{t("feeds")}</h3><p className="text-sm text-muted">{t("feeds_hint")}</p>
          {feeds.map((x) => <label key={x.id} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" className="size-4.5 accent-(--primary)" checked={!a.feed_ids.length || a.feed_ids.includes(x.id)} disabled={feeds.length === 1 || (a.feed_ids.length === 1 && a.feed_ids[0] === x.id)} onChange={(e) => { const now = a.feed_ids.length ? a.feed_ids : feeds.map((y) => y.id); set({ feed_ids: e.target.checked ? [...now, x.id] : now.filter((y) => y !== x.id) }); }} />{x.name}</label>)}
          <Field label={t("keywords")} hint={t("keywords_hint")}>{(p) => <Input {...p} value={words} onChange={(e) => { setWords(e.target.value); set({ keywords: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }); }} />}</Field><FeedForm kind="rss" /></section>}</div>}

      {step === 2 && <div className="space-y-5">
        <Chips label={t("step_when")} value={a.schedule.type} onChange={(type) => plan({ type })} options={["manual", "daily", "weekly", "monthly"].map((k) => ({ value: k, label: t(`sch_${k}` as never) }))} />
        {a.schedule.type === "weekly" && <DayChips label={t("days")} value={a.schedule.days} onChange={(days) => days.length && plan({ days })} />}
        {a.schedule.type === "monthly" && <Field label={t("day_of_month")} className="max-w-40">{(p) => <Input {...p} type="number" min={1} max={28} value={a.schedule.day} onChange={(e) => plan({ day: Math.min(28, Math.max(1, Number(e.target.value) || 1)) })} />}</Field>}
        {a.schedule.type !== "manual" && <Field label={c("time")} hint={t("time_hint", { zone: (a.timezone || profile?.timezone || "").replace(/_/g, " ") })} className="max-w-60">{(p) => <Input {...p} type="time" required value={a.schedule.time} onChange={(e) => e.target.value && plan({ time: e.target.value })} />}</Field>}
        <div className="border-t border-line pt-3"><Switch label={t("notify_app")} checked={a.notify_app} onChange={(notify_app) => set({ notify_app })} /><Switch label={t("notify_email")} hint={t("notify_email_hint")} disabled={profile?.user.is_demo} checked={a.notify_email} onChange={(notify_email) => set({ notify_email })} /></div></div>}

      {step === 3 && <div className="space-y-5">
        <Field label={t("personality")} hint={t("personality_hint")}>{(p) => <Input {...p} maxLength={300} value={a.personality} onChange={(e) => set({ personality: e.target.value })} />}</Field>
        <div><h3 className="mb-2 text-sm font-semibold">{t("format")}</h3><Chips label={t("format")} value={a.output_format} onChange={(output_format) => set({ output_format })} options={["briefing", "bullets", "detailed", "reflection"].map((k) => ({ value: k, label: t(`f_${k}` as never) }))} /></div>
        <Field label={t("length")} className="max-w-60">{(p) => <Input {...p} type="number" min={50} max={2000} step={50} value={a.max_words} onChange={(e) => set({ max_words: Math.min(2000, Math.max(50, Number(e.target.value) || 300)) })} />}</Field>
        <Switch label={t("may_propose")} hint={t("may_propose_hint")} checked={a.may_propose} onChange={(may_propose) => set({ may_propose })} />
        <Switch label={t("memory")} hint={t("memory_hint")} checked={a.memory} onChange={(memory) => set({ memory })} />
        <div className="border-t border-line pt-4"><Switch label={t("use_ai")} hint={ai?.configured ? t("use_ai_hint") : t("no_ai_hint")} checked={a.use_ai} onChange={(use_ai) => set({ use_ai })} />
          {a.use_ai && !!providers?.length && <div className="mt-3 grid gap-4 sm:grid-cols-2"><Field label={t("provider")}>{(p) => <Select {...p} value={a.provider_id ?? ""} onChange={(e) => set({ provider_id: e.target.value || null, model: "" })}><option value="">{t("default_provider")}</option>{providers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>{a.provider_id && <Field label={t("model")} hint={t("model_hint")}>{(p) => <Input {...p} maxLength={200} placeholder={providers.find((x) => x.id === a.provider_id)?.model} value={a.model} onChange={(e) => set({ model: e.target.value })} />}</Field>}
            <Field label={t("limit")} hint={t("limit_hint")}>{(p) => <Input {...p} type="number" min={0} step="any" value={a.monthly_cost_limit ?? ""} onChange={(e) => set({ monthly_cost_limit: num(e.target.value) })} />}</Field></div>}</div></div>}

      {step === 4 && <div className="space-y-6"><div className="flex items-center gap-4"><Avatar name={a.avatar} size={54} /><div><p className="font-display text-xl">{a.name}</p><p className="text-sm text-muted">{a.purpose}</p></div></div>
        <Permissions scopes={a.scopes} all={base?.scopes ?? []} propose={a.may_propose} />
        <section><h3 className="font-semibold">{t("cost")}</h3>{cost ? <p className="mt-1 text-sm text-muted">{!cost.engine ? t("cost_free") : cost.engine.local ? t("cost_local", { model: cost.engine.model }) : cost.per_run === null ? t("cost_unknown", { model: cost.engine.model, tokens: cost.tokens_in + cost.tokens_out }) : t("cost_about", { model: cost.engine.model, provider: cost.engine.provider, run: cost.per_run.toFixed(4), month: (cost.per_month ?? 0).toFixed(2) })}</p> : <p className="text-sm text-muted">{c("loading")}</p>}</section></div>}

      {step === 5 && <div className="space-y-5"><Button size="lg" busy={run.busy} onClick={() => run.start(true)}>{run.busy ? t("testing") : t("run_test")}</Button>{run.problem && <Notice tone="gold"><span role="alert">{run.problem}</span></Notice>}{run.run && <RunView run={run.run as Run} />}
        {run.run?.status === "done" && <div className="flex flex-wrap gap-2 border-t border-line pt-5"><Button size="lg" busy={busy} onClick={activate}>{t("activate")}</Button><Button size="lg" variant="outline" onClick={() => router.push(`/team/${saved}`)}>{t("keep_draft")}</Button></div>}</div>}

      {problem && <Notice tone="gold" className="mt-5"><span role="alert">{problem}</span></Notice>}
      <div className="mt-8 flex gap-2">{step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}><ArrowLeft size={16} className="rtl:rotate-180" aria-hidden />{c("back")}</Button>}{step < 5 && <Button busy={busy} onClick={next}>{step === 4 ? t("save_test") : c("next")}<ArrowRight size={16} className="rtl:rotate-180" aria-hidden /></Button>}</div>
    </div>
  );
}

export function Permissions({ scopes, all, propose }: { scopes: string[]; all: string[]; propose: boolean }) {
  const t = useTranslations("builder");
  const s = useTranslations("scopes");
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <section><h3 className="font-semibold">{t("can_read")}</h3>{scopes.length ? <ul className="mt-1 list-disc ps-5 text-sm text-muted">{scopes.map((k) => <li key={k}>{s(k as never)}</li>)}</ul> : <p className="mt-1 text-sm text-muted">{t("reads_nothing")}</p>}{propose && <p className="mt-2 text-sm text-muted">{t("can_suggest")}</p>}</section>
      <section><h3 className="flex items-center gap-1.5 font-semibold"><Lock size={14} aria-hidden />{t("cannot")}</h3><ul className="mt-1 list-disc ps-5 text-sm text-muted">{all.filter((k) => !scopes.includes(k)).map((k) => <li key={k}>{t("read_not", { what: s(k as never) })}</li>)}<li>{t("no_send")}</li><li>{t("no_buy")}</li><li>{t("no_change")}</li></ul></section>
    </div>
  );
}

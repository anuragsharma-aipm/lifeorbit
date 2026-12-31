"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { TextLink } from "@/components/shared";
import { SupportCard } from "@/components/support";
import { Button, Failed, Field, IconButton, Input, Loading, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { DayChips } from "@/components/habit-form";
import { LEVELS } from "@/components/goal-form";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { AiSettings } from "@/lib/types";
import { num, useDimensionName, useOrbit, useProfile } from "@/lib/use-names";

interface PlanGoal { title: string; level: string; motivation: string; dimension: string; kind: string; baseline: number | null; target: number | null; unit: string; measurement: string; target_date: string | null; weekly_hours: number | null; obstacles: string; minimum_action: string; recovery_plan: string; milestones: string[]; depends_on: string[]; resources: string; review_frequency: string }
interface PlanHabit { title: string; cue: string; minimum: string; dimension: string; days: number[] }
interface Plan { goals: PlanGoal[]; habits: PlanHabit[]; note: string }
interface Session { id: string; mode: "ai" | "guided"; messages: { role: string; text?: string; question?: string }[]; answered: number; total: number; ready: boolean; plan: Plan | null; support: boolean }

export default function Direction() {
  const t = useTranslations("direction");
  const g = useTranslations("goals");
  const text = useErrorText();
  const { data, error, refetch, isLoading } = useApi<Session | null>("/direction");
  const { data: ai } = useApi<AiSettings>("/ai/settings");
  const start = useSend<boolean>((useAi) => ({ path: "/direction", body: { ai: useAi } }));
  if (error) return <Failed text={text(error)} retry={() => refetch()} />;
  if (isLoading) return <Loading className="min-h-96" />;
  return (
    <div className="mx-auto max-w-2xl">
      <TextLink href="/goals">← {g("title")}</TextLink>
      <PageHeader title={t("title")} intro={t("intro")} />
      {data ? (data.plan ? <PlanEditor key={data.id} s={data} plan={data.plan} /> : <Talk s={data} />) : (
        <div className="space-y-4">
          <p className="text-muted">{t("how")}</p>
          <div className="flex flex-wrap gap-2"><Button size="lg" busy={start.isPending && !start.variables} onClick={() => start.mutate(false)}>{t("start_guided")}</Button>
            {ai?.configured && <Button size="lg" variant="outline" busy={start.isPending && start.variables} onClick={() => start.mutate(true)}>{t("start_ai")}</Button>}</div>
          <p className="text-sm text-muted">{ai?.configured ? t("ai_note") : t("no_ai_note")}</p>
        </div>)}
    </div>
  );
}

function Talk({ s }: { s: Session }) {
  const t = useTranslations("direction");
  const c = useTranslations("common");
  const [text, setText] = useState("");
  const [support, setSupport] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const answer = useSend<void, Session>(() => ({ path: `/direction/${s.id}/answer`, body: { text: text.trim() } }), { onSuccess: (r) => { setText(""); if (r.support) setSupport(true); } });
  const plan = useSend(() => ({ path: `/direction/${s.id}/plan` }));
  const close = useSend(() => ({ path: `/direction/${s.id}/close` }));
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [s.messages.length]);
  const all = s.mode === "guided" && s.answered >= s.total;
  return (
    <div>
      <div className="space-y-5" aria-live="polite">
        {s.messages.map((m, i) => (m.role === "user" ? <p key={i} className="ms-auto w-fit max-w-[88%] rounded-2xl rounded-ee-md bg-primary-soft px-4 py-3 whitespace-pre-wrap">{m.text}</p> : <p key={i} className="max-w-[92%] font-display text-xl leading-snug whitespace-pre-wrap">{m.question ? t(`q_${m.question}` as never) : m.text}</p>))}
        {support && <SupportCard />}
      </div>
      <div ref={end} />
      {!all && (
        <form className="mt-6" onSubmit={(e) => { e.preventDefault(); if (text.trim()) answer.mutate(); }}>
          <Textarea aria-label={t("your_answer")} placeholder={t("your_answer")} rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="mt-3 flex flex-wrap items-center gap-2"><Button type="submit" busy={answer.isPending} disabled={!text.trim()}>{answer.isPending && s.mode === "ai" ? t("thinking") : c("next")}</Button>{s.mode === "guided" && <span className="text-sm text-muted">{c("of", { a: s.answered + 1, b: s.total })}</span>}</div>
        </form>)}
      <div className="mt-8 flex flex-wrap gap-2 border-t border-line pt-5">{s.ready && <Button size="lg" busy={plan.isPending} onClick={() => plan.mutate()}>{plan.isPending ? t("planning") : t("make_plan")}</Button>}<Button variant="ghost" onClick={() => close.mutate()}>{t("start_over")}</Button></div>
    </div>
  );
}

/** The person edits, removes or keeps each part. Nothing exists until they approve it. */
function PlanEditor({ s, plan }: { s: Session; plan: Plan }) {
  const t = useTranslations("direction");
  const g = useTranslations("goals");
  const h = useTranslations("habits");
  const c = useTranslations("common");
  const name = useDimensionName();
  const router = useRouter();
  const { data: orbit } = useOrbit();
  const { data: profile } = useProfile();
  const [goals, setGoals] = useState(() => plan.goals.map((x, id) => ({ ...x, id })));
  const [habits, setHabits] = useState(() => plan.habits.map((x, id) => ({ ...x, id })));
  const approve = useSend(() => ({ path: `/direction/${s.id}/approve`, body: { note: plan.note, goals: goals.map(({ id: _, ...x }) => x), habits: habits.map(({ id: _, ...x }) => x) } }), { done: t("approved"), onSuccess: () => router.push("/goals") });
  const again = useSend(() => ({ path: `/direction/${s.id}/close` }));
  const change = (id: number, x: Partial<PlanGoal>) => setGoals((r) => r.map((y) => (y.id === id ? { ...y, ...x } : y)));
  const changeH = (id: number, x: Partial<PlanHabit>) => setHabits((r) => r.map((y) => (y.id === id ? { ...y, ...x } : y)));
  const hours = goals.reduce((n, x) => n + (x.weekly_hours ?? 0), 0);
  const areas = (id: string, value: string, on: (v: string) => void) => <Select id={id} value={value} onChange={(e) => on(e.target.value)}><option value="">{c("no_area")}</option>{orbit?.dimensions.map((d) => <option key={d.id}>{name(d)}</option>)}</Select>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); approve.mutate(); }}>
      <h2 className="font-display text-2xl">{t("plan_title")}</h2><p className="mt-1 mb-5 text-muted">{t("plan_hint")}</p>
      {plan.note && <Notice tone="gold" className="mb-5">{plan.note}</Notice>}
      {profile?.weekly_hours != null && hours > profile.weekly_hours && <Notice tone="gold" className="mb-5">{g("over", { need: hours, have: profile.weekly_hours })}</Notice>}
      <ol className="space-y-6 border-s-2 border-violet/50 ps-5">{goals.map((x) => (
        <li key={x.id} className="relative space-y-3"><span className="absolute -start-[1.65rem] top-1.5 size-2.5 rounded-full bg-violet" aria-hidden />
          <div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-muted">{g(`l_${x.level}` as never)}</h3><IconButton label={g("remove_named", { name: x.title })} onClick={() => setGoals(goals.filter((y) => y.id !== x.id))}><Trash2 size={16} /></IconButton></div>
          <Textarea aria-label={g("f_title")} required rows={2} maxLength={200} value={x.title} onChange={(e) => change(x.id, { title: e.target.value })} className="font-semibold" />
          <details><summary className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{t("details")}</summary>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <Field label={g("level")}>{(p) => <Select {...p} value={x.level} onChange={(e) => change(x.id, { level: e.target.value })}>{LEVELS.map((k) => <option key={k} value={k}>{g(`l_${k}`)}</option>)}</Select>}</Field>
              <Field label={g("area")}>{(p) => areas(p.id, x.dimension, (dimension) => change(x.id, { dimension }))}</Field>
              <Field label={g("target_date")}>{(p) => <Input {...p} type="date" value={x.target_date ?? ""} onChange={(e) => change(x.id, { target_date: e.target.value || null })} />}</Field>
              <Field label={g("weekly_hours")}>{(p) => <Input {...p} type="number" min={0} max={80} step="0.5" value={x.weekly_hours ?? ""} onChange={(e) => change(x.id, { weekly_hours: num(e.target.value) })} />}</Field>
              {(["motivation", "minimum_action", "obstacles", "recovery_plan"] as const).map((k) => <Field key={k} className="sm:col-span-2" label={g(k)} hint={g(`${k}_hint`)}>{(p) => <Textarea {...p} rows={2} maxLength={500} value={x[k]} onChange={(e) => change(x.id, { [k]: e.target.value })} />}</Field>)}
            </div></details>
        </li>))}</ol>
      {habits.length > 0 && <section className="mt-8 space-y-5"><h3 className="font-display text-xl">{h("title")}</h3>{habits.map((x) => <div key={x.id} className="space-y-3 rounded-2xl border border-line bg-surface p-4"><div className="flex gap-2"><Input aria-label={h("f_title")} required maxLength={160} value={x.title} onChange={(e) => changeH(x.id, { title: e.target.value })} /><IconButton label={g("remove_named", { name: x.title })} onClick={() => setHabits(habits.filter((y) => y.id !== x.id))}><Trash2 size={16} /></IconButton></div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label={h("cue")}>{(p) => <Input {...p} maxLength={200} value={x.cue} onChange={(e) => changeH(x.id, { cue: e.target.value })} />}</Field><Field label={h("minimum")}>{(p) => <Input {...p} maxLength={200} value={x.minimum} onChange={(e) => changeH(x.id, { minimum: e.target.value })} />}</Field></div><DayChips label={h("on_days")} value={x.days} onChange={(days) => changeH(x.id, { days })} /></div>)}</section>}
      <div className="mt-8 flex flex-wrap gap-2"><Button type="submit" size="lg" busy={approve.isPending} disabled={!goals.length}>{t("approve", { n: goals.length + habits.length })}</Button><Button size="lg" variant="ghost" onClick={() => again.mutate()}>{t("start_over")}</Button></div>
    </form>
  );
}

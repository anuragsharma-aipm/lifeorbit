"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { AddTask, ScaleFive, TaskRow } from "@/components/shared";
import { SupportCard } from "@/components/support";
import { Button, Failed, Field, Input, LinkButton, Loading, PageHeader, Textarea } from "@/components/ui";
import { HabitToday } from "@/components/widgets";
import { api, useApi, useErrorText, useSend } from "@/lib/api";
import type { Checkin, Task, Today } from "@/lib/types";
import { addDays } from "@/lib/use-names";

export function StartDay() {
  const text = useErrorText();
  const { data: d, error, refetch } = useApi<Today>("/today");
  if (error && !d) return <Failed text={text(error)} retry={() => refetch()} />;
  return d ? <StartForm d={d} /> : <Loading />;
}

function StartForm({ d }: { d: Today }) {
  const t = useTranslations("daily");
  const router = useRouter();
  const [f, setF] = useState({ mood: d.checkin?.mood ?? null, energy: d.checkin?.energy ?? null, sleep: d.checkin?.sleep_hours?.toString() ?? "", intention: d.checkin?.intention ?? "" });
  const [support, setSupport] = useState(false);
  const save = useSend<void, Checkin>(() => ({ path: `/checkins/${d.date}`, method: "PATCH", body: { mood: f.mood, energy: f.energy, sleep_hours: f.sleep ? Number(f.sleep) : null, intention: f.intention.trim() || null, start: true } }), { onSuccess: (r) => (r.support ? setSupport(true) : router.push("/today")) });
  const top = d.tasks.filter((x) => x.top);
  const habits = d.habits.filter((h) => h.due_today && !h.today);
  if (support) return <div className="mx-auto max-w-xl space-y-5"><SupportCard /><LinkButton href="/today">{t("to_today")}</LinkButton></div>;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("start_title")} intro={t("start_intro")} />
      <div className="space-y-7">
        <section><h2 className="mb-2 font-semibold">{t("q_mood")}</h2><ScaleFive kind="mood" value={f.mood} onChange={(mood) => setF({ ...f, mood })} /></section>
        <section><h2 className="mb-2 font-semibold">{t("q_energy")}</h2><ScaleFive kind="energy" value={f.energy} onChange={(energy) => setF({ ...f, energy })} /></section>
        <Field label={t("q_sleep")}>{(p) => <Input {...p} type="number" inputMode="decimal" min={0} max={24} step="0.25" className="max-w-40" value={f.sleep} onChange={(e) => setF({ ...f, sleep: e.target.value })} />}</Field>
        <Field label={t("q_intention")}>{(p) => <Input {...p} maxLength={500} placeholder={t("q_intention_hint")} value={f.intention} onChange={(e) => setF({ ...f, intention: e.target.value })} />}</Field>
        <section><h2 className="font-semibold">{t("q_priorities")}</h2><p className="mb-2 text-sm text-muted">{f.energy !== null && f.energy <= 2 ? t("q_priorities_low") : t("q_priorities_hint")}</p><ul>{top.map((x) => <TaskRow key={x.id} task={x} today={d.date} />)}</ul>{top.length < 3 && <AddTask date={d.date} top placeholder={t("add_priority")} />}</section>
        {habits.length > 0 && <section><h2 className="mb-1 font-semibold">{t("habits_today")}</h2><ul>{habits.map((h) => <HabitToday key={h.id} h={h} date={d.date} />)}</ul></section>}
        <Button size="lg" className="w-full" busy={save.isPending} onClick={() => save.mutate()}>{t("begin")}</Button>
      </div>
    </div>
  );
}

const QUESTIONS = ["well", "learned", "struggled", "mattered", "grateful", "tomorrow"] as const;

export function CloseDay() {
  const text = useErrorText();
  const { data: d, error, refetch } = useApi<Today>("/today");
  if (error && !d) return <Failed text={text(error)} retry={() => refetch()} />;
  return d ? <CloseForm d={d} /> : <Loading />;
}

function CloseForm({ d }: { d: Today }) {
  const t = useTranslations("daily");
  const c = useTranslations("common");
  const [step, setStep] = useState(0);
  const [a, setA] = useState<Record<string, string>>(d.checkin?.evening ?? {});
  const [support, setSupport] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const open = d.tasks.filter((x) => !x.done_at), done = d.tasks.filter((x) => x.done_at);
  const habits = d.habits.filter((h) => h.due_today);
  const save = useSend<boolean, Checkin>((close) => ({ path: `/checkins/${d.date}`, method: "PATCH", body: { evening: a, close } }), { onSuccess: (r) => { setSupport(!!r.support); setStep(7); } });
  useEffect(() => { box.current?.focus(); }, [step]);
  const advance = () => (step === 5 ? setStep(6) : setStep(step + 1));

  if (step === 7) {
    const doneHabits = habits.filter((h) => h.today === "done" || h.today === "small").length;
    return (
      <div className="rise mx-auto max-w-xl space-y-6">
        {support && <SupportCard />}
        <h1 className="font-display text-4xl">{t("closed_title")}</h1>
        <ul className="space-y-1.5 text-muted">
          {done.length > 0 && <li>{t("sum_tasks", { n: done.length })}</li>}{habits.length > 0 && <li>{t("sum_habits", { a: doneHabits, b: habits.length })}</li>}
          {a.mattered && <li>{t("e_mattered")} <span className="text-ink">{a.mattered}</span></li>}{a.grateful && <li>{t("e_grateful")} <span className="text-ink">{a.grateful}</span></li>}
          {done.length + doneHabits === 0 && <li>{t("sum_quiet")}</li>}
        </ul>
        {a.tomorrow?.trim() && <PlanTomorrow text={a.tomorrow} date={addDays(d.date, 1)} />}
        <LinkButton href="/today">{t("to_today")}</LinkButton>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("close_title")} intro={t("close_intro")} />
      <div className="mb-6 flex gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={7} aria-valuenow={step + 1} aria-label={c("step", { a: step + 1, b: 7 })}>{Array.from({ length: 7 }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-primary" : "bg-line"}`} />)}</div>
      {step < 6 ? (
        <form key={step} className="rise" onSubmit={(e) => { e.preventDefault(); advance(); }}>
          <label htmlFor="answer" className="font-display text-2xl leading-snug">{t(`e_${QUESTIONS[step]}`)}</label>
          <Textarea id="answer" ref={box} className="mt-4 text-base" rows={3} maxLength={2000} value={a[QUESTIONS[step]] ?? ""} onChange={(e) => setA({ ...a, [QUESTIONS[step]]: e.target.value })} />
          <div className="mt-4 flex flex-wrap gap-2">{step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}>{c("back")}</Button>}<Button type="submit">{a[QUESTIONS[step]]?.trim() ? c("next") : c("skip")}</Button><Button variant="ghost" onClick={() => setStep(6)}>{t("finish_now")}</Button></div>
        </form>
      ) : (
        <div className="rise space-y-6">
          {open.length > 0 && <section><h2 className="font-semibold">{t("still_open")}</h2><p className="mb-1 text-sm text-muted">{t("still_open_hint")}</p><ul>{open.map((x) => <TaskRow key={x.id} task={x} today={d.date}><LetGo id={x.id} /></TaskRow>)}</ul></section>}
          {habits.length > 0 && <section><h2 className="font-semibold">{t("habits_today")}</h2><ul>{habits.map((h) => <HabitToday key={h.id} h={h} date={d.date} />)}</ul></section>}
          <div className="flex gap-2"><Button variant="outline" onClick={() => setStep(5)}>{c("back")}</Button><Button size="lg" busy={save.isPending} onClick={() => save.mutate(true)}>{t("close_now")}</Button></div>
        </div>
      )}
    </div>
  );
}
function LetGo({ id }: { id: string }) {
  const t = useTranslations("daily");
  const go = useSend(() => ({ path: `/tasks/${id}`, method: "DELETE" }), { done: t("let_go_done") });
  return <Button size="sm" variant="ghost" onClick={() => go.mutate()}>{t("let_go")}</Button>;
}

/** Offers a plan for tomorrow made from the person's own answer. Nothing is added until they say so. */
function PlanTomorrow({ text, date }: { text: string; date: string }) {
  const t = useTranslations("daily");
  const say = useErrorText();
  const [rows, setRows] = useState(() => text.split(/\n|[.;।]\s+/).map((x) => x.trim().replace(/[.।]$/, "")).filter(Boolean).slice(0, 3).map((x) => x.slice(0, 200)));
  const [state, setState] = useState<"open" | "busy" | "done">("open");
  const [problem, setProblem] = useState("");
  if (state === "done") return <p role="status" className="font-medium text-good">{t("plan_added")}</p>;
  const add = async () => {
    setState("busy"); setProblem("");
    try { for (const title of rows.filter((r) => r.trim())) await api<Task>("/tasks", { method: "POST", body: { title: title.trim(), date, top: true } }); setState("done"); } catch (e) { setProblem(say(e)); setState("open"); }
  };
  return (
    <section className="rounded-2xl border border-line bg-surface p-5"><h2 className="font-semibold">{t("plan_tomorrow")}</h2><p className="mb-3 text-sm text-muted">{t("plan_tomorrow_hint")}</p>
      <div className="space-y-2">{rows.map((r, i) => <Input key={i} aria-label={t("add_priority")} maxLength={200} value={r} onChange={(e) => setRows(rows.map((x, j) => (j === i ? e.target.value : x)))} />)}</div>
      {problem && <p role="alert" className="mt-2 text-sm text-danger">{problem}</p>}<Button className="mt-3" variant="soft" busy={state === "busy"} disabled={!rows.some((r) => r.trim())} onClick={add}>{t("plan_add")}</Button></section>
  );
}

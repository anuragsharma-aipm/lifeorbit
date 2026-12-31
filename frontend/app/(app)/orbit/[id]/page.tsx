"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { LineTrend } from "@/components/charts";
import { GoalForm } from "@/components/goal-form";
import { HabitForm } from "@/components/habit-form";
import { SuggestionCard, TextLink } from "@/components/shared";
import { SupportCard } from "@/components/support";
import { Button, Card, CardTitle, Failed, Field, Loading, PageHeader, Slider, Textarea } from "@/components/ui";
import { GoalLine } from "@/components/widgets";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Dimension, Goal, Habit, Suggestion } from "@/lib/types";
import { useDates, useDimensionName } from "@/lib/use-names";

interface Work { dimension: Dimension; history: { date: string; rating: number; desired: number | null; reflection: string | null }[]; goals: Goal[]; habits: Habit[]; minutes_90: number; suggestions: Suggestion[] }

export default function Area() {
  const { id } = useParams<{ id: string }>();
  const text = useErrorText();
  const { data, error, refetch } = useApi<Work>(`/life/dimensions/${id}`);
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  return data ? <View key={data.dimension.id} w={data} /> : <Loading className="min-h-96" />;
}

function View({ w }: { w: Work }) {
  const t = useTranslations("orbit");
  const o = useTranslations("onboarding");
  const h = useTranslations("habits");
  const g = useTranslations("goals");
  const name = useDimensionName();
  const dates = useDates();
  const d = w.dimension;
  const [r, setR] = useState({ rating: d.rating, desired: d.desired, weight: d.weight, reflection: "" });
  const [support, setSupport] = useState(false);
  const [form, setForm] = useState<"goal" | "habit" | null>(null);
  const save = useSend<void, { support: boolean }>(() => ({ path: "/life/assessments", body: { ratings: [{ dimension_id: d.id, ...r, reflection: r.reflection || null }] } }), { done: t("rated"), onSuccess: (x) => { setSupport(x.support); setR({ ...r, reflection: "" }); } });
  const notes = w.history.filter((x) => x.reflection).reverse();
  return (
    <>
      <TextLink href="/orbit">← {t("title")}</TextLink>
      <PageHeader title={name(d)} intro={d.description || t("area_intro", { h: Math.round(w.minutes_90 / 60) })} />
      {support && <div className="mb-6"><SupportCard /></div>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card><CardTitle>{t("today_feels")}</CardTitle>
          <div className="space-y-2"><Slider label={o("now")} value={r.rating} onChange={(rating) => setR({ ...r, rating, desired: r.desired ?? Math.min(10, rating + 2) })} /><Slider label={o("wanted")} value={r.desired} onChange={(desired) => setR({ ...r, desired })} /><Slider label={o("importance")} min={0} value={r.weight} onChange={(weight) => setR({ ...r, weight })} />
            <Field label={t("reflection")}>{(p) => <Textarea {...p} maxLength={4000} placeholder={t("reflection_hint")} value={r.reflection} onChange={(e) => setR({ ...r, reflection: e.target.value })} />}</Field></div>
          <Button className="mt-4" busy={save.isPending} disabled={r.rating === null} onClick={() => save.mutate()}>{t("save")}</Button></Card>
        <Card><CardTitle>{t("over_time")}</CardTitle>{w.history.length > 1 ? <LineTrend label={t("over_time")} domain={[0, 10]} data={w.history.map((x) => ({ date: x.date, a: x.rating, b: x.desired }))} names={{ a: o("now"), b: o("wanted") }} /> : <p className="text-sm text-muted">{t("history_soon")}</p>}</Card>
        <Card><CardTitle action={<Button size="sm" variant="soft" onClick={() => setForm("goal")}>{g("new")}</Button>}>{g("title")}</CardTitle>{w.goals.length ? w.goals.map((x) => <GoalLine key={x.id} g={x} />) : <p className="text-sm text-muted">{t("no_goals")}</p>}</Card>
        <Card><CardTitle action={<Button size="sm" variant="soft" onClick={() => setForm("habit")}>{h("new")}</Button>}>{h("title")}</CardTitle>{w.habits.length ? <ul className="space-y-2 text-sm">{w.habits.map((x) => <li key={x.id} className="flex justify-between gap-3"><span className="font-medium">{x.title}</span><span className="text-muted">{x.eligible ? h("x_of_y", { a: x.completed, b: x.eligible }) : h("too_early")}</span></li>)}</ul> : <p className="text-sm text-muted">{t("no_habits")}</p>}</Card>
      </div>
      {w.suggestions.length > 0 && <section className="mt-6 space-y-3"><h2 className="font-display text-2xl">{t("notice")}</h2>{w.suggestions.map((s) => <SuggestionCard key={s.signature} s={s} />)}</section>}
      {notes.length > 0 && <section className="mt-8"><h2 className="mb-3 font-display text-2xl">{t("reflections")}</h2><ul className="space-y-4">{notes.map((x) => <li key={x.date} className="border-s-2 border-violet ps-4 text-sm"><p className="text-xs text-muted">{dates.full(x.date)} · {x.rating}/10</p><p className="mt-1 whitespace-pre-wrap">{x.reflection}</p></li>)}</ul></section>}
      {form === "goal" && <GoalForm dimension={d.id} onClose={() => setForm(null)} />}
      {form === "habit" && <HabitForm dimension={d.id} onClose={() => setForm(null)} />}
    </>
  );
}

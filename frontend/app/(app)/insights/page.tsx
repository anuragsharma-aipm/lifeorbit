"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { LineTrend, RadarCompare, StackedWeeks } from "@/components/charts";
import { GoalMap, MilestoneLine } from "@/components/goal-map";
import { SuggestionCard } from "@/components/shared";
import { Bar, Chips, cn, Failed, Loading, PageHeader } from "@/components/ui";
import { useApi, useErrorText } from "@/lib/api";
import type { Goal, Milestone, PeriodSummary, Suggestion } from "@/lib/types";
import { addDays, mondayOf, useDates, useDimensionName, useOrbit, useProfile } from "@/lib/use-names";

interface Series { heatmap: { date: string; done: number; eligible: number }[]; checkins: { date: string; mood: number | null; energy: number | null; sleep: number | null; water: number | null }[]; weeks: ({ week: string } & Record<string, number>)[] }

export default function Insights() {
  const t = useTranslations("analytics");
  const o = useTranslations("onboarding");
  const kinds = useTranslations("kinds");
  const text = useErrorText();
  const f = useFormatter();
  const dates = useDates();
  const name = useDimensionName();
  const [period, setPeriod] = useState("month");
  const { data: profile } = useProfile();
  const { data: orbit } = useOrbit();
  const { data, error, refetch } = useApi<{ current: PeriodSummary; previous: PeriodSummary }>(`/analytics/summary?period=${period}`);
  const { data: series } = useApi<Series>("/analytics/series?days=182");
  const { data: goals } = useApi<{ goals: Goal[]; completed: number; average: number | null; counted: number; milestones: Milestone[] }>("/analytics/goals");
  const { data: hints } = useApi<Suggestion[]>("/insights");
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data || !series || !goals || !orbit || !profile) return <Loading className="min-h-96" />;
  const a = data.current, b = data.previous;
  const n = (v: number | null, d = 1) => (v === null ? "–" : f.number(v, { maximumFractionDigits: d }));
  const pct = (v: number | null) => (v === null ? "–" : `${n(v, 0)}%`);
  const full = profile.detail_level === "full";
  const share = (x: { done: number; total: number }) => (x.total ? (x.done / x.total) * 100 : null);
  const figures: { key: string; now: string; before: string; how: string }[] = [
    { key: "index", now: n(a.index, 0), before: n(b.index, 0), how: t("how_index", { gap: n(a.gap) }) },
    { key: "habits", now: pct(a.habits.percent), before: pct(b.habits.percent), how: t("how_habits", { done: a.habits.completed, planned: a.habits.eligible, rest: a.habits.rest, unknown: a.habits.unknown }) },
    { key: "recovery", now: pct(a.recovery.percent), before: pct(b.recovery.percent), how: t("how_recovery", { back: a.recovery.recovered, missed: a.recovery.missed }) },
    { key: "commitments", now: pct(share(a.commitments)), before: pct(share(b.commitments)), how: t("how_commitments", a.commitments) },
    { key: "movement", now: t("min", { n: a.minutes.by_kind.exercise ?? 0 }), before: t("min", { n: b.minutes.by_kind.exercise ?? 0 }), how: t("how_minutes") },
    { key: "learning", now: t("min", { n: (a.minutes.by_kind.learning ?? 0) + (a.minutes.by_kind.reading ?? 0) }), before: t("min", { n: (b.minutes.by_kind.learning ?? 0) + (b.minutes.by_kind.reading ?? 0) }), how: t("how_minutes") },
    { key: "sleep", now: a.sleep === null ? "–" : t("hrs", { n: n(a.sleep) }), before: b.sleep === null ? "–" : t("hrs", { n: n(b.sleep) }), how: t("how_checkins", { n: a.checkins }) },
    { key: "mood", now: n(a.mood), before: n(b.mood), how: t("how_checkins", { n: a.checkins }) },
    { key: "energy", now: n(a.energy), before: n(b.energy), how: t("how_checkins", { n: a.checkins }) },
    { key: "milestones", now: String(a.milestones.reached), before: String(b.milestones.reached), how: t("how_milestones", { due: a.milestones.due, done: a.milestones.due_done }) },
  ];
  const shown = full ? figures : figures.filter((x) => ["index", "habits", "movement", "sleep"].includes(x.key));
  // Three groups keep the chart readable. The table below it has every kind.
  const groups: Record<string, string[]> = { work: ["work"], people: ["family", "social", "service"], self: ["exercise", "learning", "reading", "rest", "hobby", "other"] };
  const weeks = series.weeks.slice(-13).map((w) => ({ date: w.week, ...Object.fromEntries(Object.entries(groups).map(([g, ks]) => [g, ks.reduce((s, k) => s + (w[k] ?? 0), 0)])) })) as unknown as ({ date: string } & Record<string, number>)[];
  const months = series.checkins.slice(-90);
  const most = a.minutes.by_dimension[0]?.minutes ?? 1;
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")} />
      {!!hints?.length && <section className="mb-10"><h2 className="mb-3 font-display text-2xl">{t("noticed")}</h2><div className="grid gap-3 md:grid-cols-2">{hints.map((s) => <SuggestionCard key={s.signature} s={s} />)}</div></section>}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-2xl">{t("numbers")}</h2><Chips label={t("period")} value={period} onChange={setPeriod} options={["day", "week", "month", "quarter", "year"].map((k) => ({ value: k, label: t(`p_${k}` as never) }))} /></div>
        <p className="mb-3 text-sm text-muted">{dates.full(a.start)} – {dates.full(a.end)}</p>
        <dl className="grid grid-cols-1 border-t border-line sm:grid-cols-2 sm:gap-x-8">{shown.map((x) => (
          <div key={x.key} className="border-b border-line py-3"><div className="flex items-baseline justify-between gap-3"><dt className="text-sm font-medium">{t(`f_${x.key}` as never)}</dt><dd className="text-end"><span className="text-xl font-semibold">{x.now}</span><span className="ms-2 text-xs text-muted">{t("before", { v: x.before })}</span></dd></div>
            <details className="text-xs text-muted"><summary className="inline-flex min-h-7 items-center font-semibold text-primary">{t("working")}</summary><p className="pb-1">{x.how}</p></details></div>))}</dl>
        <p className="mt-3 text-sm text-muted">{t("missing")}</p>
      </section>
      <Part title={t("heat")} text={t("heat_text")}><Heatmap days={series.heatmap} today={profile.today} /></Part>
      {months.length > 1 && <div className="grid gap-x-10 lg:grid-cols-2"><Part title={t("feel")} text={t("feel_text")}><LineTrend label={t("feel")} domain={[1, 5]} data={months.map((c) => ({ date: c.date, a: c.mood, b: c.energy }))} names={{ a: t("f_mood"), b: t("f_energy") }} /></Part><Part title={t("f_sleep")} text={t("sleep_text")}><LineTrend label={t("f_sleep")} domain={[0, "auto"]} data={months.map((c) => ({ date: c.date, a: c.sleep }))} names={{ a: t("hours") }} /></Part></div>}
      <div className="grid gap-x-10 lg:grid-cols-2">
        {weeks.length > 0 && <Part title={t("time")} text={t("time_text")}><StackedWeeks label={t("time")} data={weeks} names={{ work: kinds("work"), people: t("g_people"), self: t("g_self") }} /></Part>}
        {a.minutes.by_dimension.length > 0 && <Part title={t("where")} text={t("where_text", { h: n(a.minutes.total / 60) })}><ul className="space-y-3">{a.minutes.by_dimension.map((d) => <li key={d.id ?? "x"} className="text-sm"><span className="mb-1 flex justify-between gap-3"><span>{name(d) || t("unlinked")}</span><span className="text-muted">{t("hrs", { n: n(d.minutes / 60) })}</span></span><Bar percent={(d.minutes / most) * 100} label={name(d) || t("unlinked")} /></li>)}</ul></Part>}
      </div>
      {orbit.dimensions.some((d) => d.rating !== null) && <Part title={t("radar")} text={t("radar_text")}><div className="max-w-2xl"><RadarCompare label={t("radar")} names={{ now: o("now"), wanted: o("wanted") }} data={orbit.dimensions.map((d) => ({ area: name(d), now: d.rating, wanted: d.desired }))} /></div></Part>}
      {goals.goals.length > 0 && <Part title={t("goals")} text={goals.average === null ? t("goals_none") : t("goals_text", { avg: n(goals.average, 0), n: goals.counted, done: goals.completed })}><GoalMap goals={goals.goals} /></Part>}
      {goals.milestones.some((m) => m.due || m.done_on) && <Part title={t("timeline")} text={t("timeline_text")}><MilestoneLine items={goals.milestones} goals={goals.goals} today={profile.today} /></Part>}
      <p className="mt-10 text-sm text-muted">{t("not_medical")} <Link className="font-semibold text-primary underline" href="/settings/help">{t("formulas")}</Link></p>
    </>
  );
}

const Part = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <section className="mt-12 min-w-0"><h2 className="font-display text-2xl">{title}</h2><p className="mt-1 mb-4 max-w-2xl text-sm text-muted">{text}</p>{children}</section>;

function Heatmap({ days, today }: { days: { date: string; done: number; eligible: number }[]; today: string }) {
  const t = useTranslations("analytics");
  const dates = useDates();
  const by = new Map(days.map((d) => [d.date, d]));
  const start = addDays(mondayOf(today), -25 * 7);
  const weeks = Array.from({ length: 26 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const shade = (d: string) => { const x = by.get(d); if (!x || !x.eligible) return null; return x.done / x.eligible; };
  const say = (d: string) => { const x = by.get(d); return `${dates.long(d)}: ${x ? t("heat_day", { a: x.done, b: x.eligible }) : t("heat_none")}`; };
  const known = days.length;
  return (
    <div>
      <div className="overflow-x-auto pb-2" tabIndex={0} role="region" aria-label={t("heat")}><div className="flex w-max gap-1" role="img" aria-label={t("heat_label", { n: known })}>
        {weeks.map((w) => <div key={w[0]} className="flex flex-col gap-1"><span className="h-4 w-3.5 overflow-visible text-[0.65rem] whitespace-nowrap text-muted">{w.some((d) => d.endsWith("-01")) || w === weeks[0] ? dates.day(w.find((d) => d.endsWith("-01")) ?? w[0]).replace(/[\d०-९\s.]/g, "") : ""}</span>
          {w.map((d) => { const s = shade(d); return <span key={d} title={d <= today ? say(d) : undefined} className={cn("size-3.5 rounded-[3px]", d > today ? "opacity-0" : s === null ? "border border-line" : "bg-(--s1)")} style={s !== null && d <= today ? { opacity: 0.18 + s * 0.82 } : undefined} />; })}</div>)}
      </div></div>
      <p className="mt-2 flex items-center gap-2 text-xs text-muted"><span className="size-3 rounded-[3px] border border-line" />{t("heat_none")}<span className="ms-3">{t("less")}</span>{[0.18, 0.45, 0.72, 1].map((x) => <span key={x} className="size-3 rounded-[3px] bg-(--s1)" style={{ opacity: x }} />)}<span>{t("more")}</span></p>
    </div>
  );
}

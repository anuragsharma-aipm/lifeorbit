"use client";

import { ArrowRight, Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Minus, Moon, Plus, Snowflake, Star, Sun } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { useSend } from "@/lib/api";
import type { Goal, Habit, Today } from "@/lib/types";
import { addDays, daysBetween, localDay, mondayOf, useDates, useOrbit, useProfile } from "@/lib/use-names";
import { AgentOutput } from "./agent-output";
import { Avatar } from "./avatar";
import { AddTask, CheckCircle, ScaleFive, TaskRow, TextLink } from "./shared";
import { Bar, Button, Card, CardTitle, cn, Empty, IconButton, Input, LinkButton, Ring } from "./ui";
import { useRouter } from "next/navigation";
import { Wheel, WheelKey } from "./wheel";

type P = { d: Today };

export function useMoney(currency: string) {
  const f = useFormatter();
  return (n: number) => f.number(n, { style: "currency", currency, maximumFractionDigits: n % 1 ? 2 : 0 });
}

function Box({ type, children, action }: { type: string; children: ReactNode; action?: ReactNode }) {
  const t = useTranslations("dashboard");
  return <Card className="h-full"><CardTitle action={action}>{t(`w_${type}` as never)}</CardTitle>{children}</Card>;
}

/** A small bar for each day. Days with nothing recorded show a dot, so they are not mistaken for zero. */
export function DayBars({ days, max, unit, goal }: { days: { date: string; value: number | null }[]; max: number; unit: (n: number) => string; goal?: number }) {
  const t = useTranslations("daily");
  const dates = useDates();
  const top = Math.max(max, ...days.map((d) => d.value ?? 0), 1);
  return (
    <div className="relative">
      <ol className="flex h-20 items-end gap-1.5">
        {days.map((d) => (
          <li key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${dates.day(d.date)}: ${d.value === null ? t("not_recorded") : unit(d.value)}`}>
            {d.value === null ? <span className="mb-0.5 size-1 rounded-full bg-muted/50" /> : <span className="w-full max-w-5 rounded-t-[4px] bg-(--s1)" style={{ height: `${Math.max(3, (d.value / top) * 100)}%` }} />}
            <span className="sr-only">{dates.long(d.date)}: {d.value === null ? t("not_recorded") : unit(d.value)}</span>
          </li>
        ))}
      </ol>
      {goal !== undefined && <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted" style={{ bottom: `${(goal / top) * 100}%` }} aria-hidden />}
      <div className="mt-1 flex gap-1.5" aria-hidden>{days.map((d) => <span key={d.date} className="flex-1 text-center text-[0.65rem] text-muted">{dates.weekday(d.date, "narrow")}</span>)}</div>
    </div>
  );
}
const lastDays = (today: string, n: number) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));

function Greeting({ d }: P) {
  const t = useTranslations("daily");
  const { data: p } = useProfile();
  const dates = useDates();
  const part = d.hour < 5 ? "night" : d.hour < 12 ? "morning" : d.hour < 17 ? "afternoon" : "evening";
  const name = p?.preferred_name ? "named" : "plain";
  const open = d.tasks.filter((x) => !x.done_at).length;
  const due = d.habits.filter((h) => h.due_today && !h.today).length;
  return (
    <div className="flex flex-col justify-between gap-5 py-2 md:flex-row md:items-end">
      <div>
        <p className="text-sm font-semibold text-muted">{dates.long(d.date)}</p>
        <h1 className="mt-1 font-display text-3xl leading-tight md:text-[2.6rem]">{t(`hello_${part}_${name}`, { name: p?.preferred_name ?? "" })} {d.checkin?.closed_at ? t("rest_well") : part === "evening" || part === "night" ? t("ask_evening") : t("ask_day")}</h1>
        {d.checkin?.intention ? <p className="mt-2 text-muted">{t("todays_intention")}: <span className="font-medium text-ink">{d.checkin.intention}</span></p>
          : <p className="mt-2 text-muted">{open + due === 0 ? t("glance_clear") : t("glance", { tasks: open, habits: due })}</p>}
      </div>
      <div className="flex shrink-0 gap-2">
        {!d.checkin?.started_at && d.hour < 18 && <LinkButton href="/today/start"><Sun size={16} aria-hidden />{t("start_title")}</LinkButton>}
        {(d.hour >= 17 || d.checkin?.started_at) && !d.checkin?.closed_at && <LinkButton variant={d.hour >= 17 ? "primary" : "outline"} href="/today/close"><Moon size={16} aria-hidden />{t("close_title")}</LinkButton>}
      </div>
    </div>
  );
}

function Priorities({ d }: P) {
  const t = useTranslations("daily");
  const top = d.tasks.filter((x) => x.top);
  return (
    <Box type="priorities">
      {top.length === 0 && <p className="text-sm text-muted">{t("no_priorities")}</p>}
      <ul>{top.map((x) => <TaskRow key={x.id} task={x} today={d.date} />)}</ul>
      {top.length < 3 && <AddTask date={d.date} top placeholder={t("add_priority")} />}
    </Box>
  );
}
function Actions({ d }: P) {
  const t = useTranslations("daily");
  const rows = d.tasks.filter((x) => !x.top);
  return <Box type="actions">{rows.length === 0 && <p className="text-sm text-muted">{t("no_tasks")}</p>}<ul>{rows.slice(0, 8).map((x) => <TaskRow key={x.id} task={x} today={d.date}>{!x.done_at && <Star1 id={x.id} />}</TaskRow>)}</ul><AddTask date={d.date} /></Box>;
}
function Star1({ id }: { id: string }) {
  const t = useTranslations("daily");
  const { data: p } = useProfile();
  const set = useSend(() => ({ path: `/tasks/${id}`, method: "PATCH", body: { top: true, date: p!.today } }));
  return <IconButton label={t("make_priority")} onClick={() => set.mutate()}><Star size={16} /></IconButton>;
}
function Week({ d }: P) {
  const t = useTranslations("daily");
  const done = d.week_tasks.filter((x) => x.done_at).length;
  return (
    <Box type="week" action={d.week_tasks.length > 0 && <span className="text-sm text-muted">{t("kept", { done, total: d.week_tasks.length })}</span>}>
      {d.week_tasks.length === 0 && <p className="text-sm text-muted">{t("no_week")}</p>}
      <ul>{d.week_tasks.map((x) => <TaskRow key={x.id} task={x} today={d.date} />)}</ul>
      <AddTask date={mondayOf(d.date)} scope="week" placeholder={t("add_week")} />
    </Box>
  );
}

function OrbitWidget() {
  const { data } = useOrbit();
  const t = useTranslations("orbit");
  const router = useRouter();
  if (!data) return <Box type="orbit">{null}</Box>;
  const rated = data.dimensions.some((x) => x.rating !== null);
  return (
    <Box type="orbit" action={<TextLink href="/orbit">{t("open")}</TextLink>}>
      <Wheel dimensions={data.dimensions} index={data.index} onSelect={(id) => router.push(`/orbit/${id}`)} className="mx-auto w-full max-w-sm" />
      {rated ? <div className="mt-2 flex justify-center"><WheelKey /></div> : <div className="mt-3 text-center"><LinkButton size="sm" variant="soft" href="/orbit?rate=1">{t("rate_first")}</LinkButton></div>}
    </Box>
  );
}

export function GoalLine({ g }: { g: Goal }) {
  const t = useTranslations("goals");
  const dates = useDates();
  return (
    <Link href={`/goals/${g.id}`} className="group block py-2">
      <span className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 font-medium group-hover:text-primary">{g.title}</span>
        <span className="shrink-0 text-xs text-muted">{g.progress.percent !== null ? t("percent", { n: Math.round(g.progress.percent) }) : t("no_measure")}{g.target_date ? ` · ${dates.day(g.target_date)}` : ""}</span></span>
      <span className="mt-1.5 block"><Bar percent={g.progress.percent} label={g.title} /></span>
    </Link>
  );
}
function Goals({ d }: P) {
  const t = useTranslations("goals");
  return <Box type="goals" action={<TextLink href="/goals">{t("all")}</TextLink>}>{d.goals.length ? d.goals.slice(0, 5).map((g) => <GoalLine key={g.id} g={g} />) : <Empty action={<LinkButton size="sm" variant="soft" href="/goals/direction">{t("find_direction")}</LinkButton>}>{t("empty_short")}</Empty>}</Box>;
}

export function HabitToday({ h, date }: { h: Habit; date: string }) {
  const t = useTranslations("habits");
  const log = useSend((status: string | null) => ({ path: `/habits/${h.id}/log`, method: "PUT", body: { date, status } }));
  const done = h.today === "done" || h.today === "small";
  return (
    <li className="flex items-center gap-3 py-1.5">
      <CheckCircle on={done} busy={log.isPending} label={h.title} onClick={() => log.mutate(done ? null : "done")} />
      <span className="min-w-0 flex-1 text-sm"><span className={cn("font-medium", done && "text-muted")}>{h.title}</span>
        {h.cue && !done && <span className="block text-xs text-muted">{h.cue}</span>}
        {h.today && h.today !== "done" && <span className="block text-xs text-muted">{t(`s_${h.today}` as never)}</span>}</span>
      {h.minimum && !h.today && <Button size="sm" variant="ghost" title={h.minimum} onClick={() => log.mutate("small")}>{t("small_version")}</Button>}
    </li>
  );
}
function Habits({ d }: P) {
  const t = useTranslations("habits");
  const rows = d.habits.filter((h) => h.due_today);
  return <Box type="habits" action={<TextLink href="/habits">{t("all")}</TextLink>}>{rows.length ? <ul>{rows.map((h) => <HabitToday key={h.id} h={h} date={d.date} />)}</ul> : <Empty action={d.habits.length ? undefined : <LinkButton size="sm" variant="soft" href="/habits">{t("new")}</LinkButton>}>{t(d.habits.length ? "none_today" : "empty")}</Empty>}</Box>;
}
function Consistency({ d }: P) {
  const t = useTranslations("habits");
  return (
    <Box type="consistency">
      {!d.habits.length && <p className="text-sm text-muted">{t("empty")}</p>}
      <ul className="space-y-3">{d.habits.filter((h) => !h.paused).slice(0, 6).map((h) => (
        <li key={h.id} className="flex items-center gap-3">
          <Ring percent={h.consistency} size={46} label={t("ring", { title: h.title, n: h.consistency ?? 0 })}><span className="text-[0.7rem]">{h.consistency === null ? "–" : Math.round(h.consistency)}</span></Ring>
          <span className="min-w-0 text-sm"><span className="font-medium">{h.title}</span><span className="block text-xs text-muted">{h.eligible ? t("x_of_y", { a: h.completed, b: h.eligible }) : t("too_early")}</span></span>
        </li>))}</ul>
    </Box>
  );
}

function Activity({ d }: P) {
  const t = useTranslations("daily");
  const c = useTranslations("common");
  const days = lastDays(d.date, 7).map((date) => { const v = d.activity.filter((a) => a.date === date && a.kind === "exercise").reduce((n, a) => n + a.minutes, 0); return { date, value: v || null }; });
  const total = days.reduce((n, x) => n + (x.value ?? 0), 0);
  return <Box type="activity" action={<TextLink href="/track">{t("log")}</TextLink>}><p className="mb-3 text-sm text-muted"><span className="text-2xl font-semibold text-ink">{total}</span> {t("minutes_week")}</p><DayBars days={days} max={30} unit={(n) => c("minutes", { n })} /></Box>;
}
function Sleep({ d }: P) {
  const t = useTranslations("daily");
  const patch = usePatch(d);
  const [v, setV] = useState("");
  const days = lastDays(d.date, 7).map((date) => ({ date, value: d.checkins.find((x) => x.date === date)?.sleep_hours ?? null }));
  const now = d.checkin?.sleep_hours;
  return (
    <Box type="sleep">
      {now != null ? <p className="mb-3 text-sm text-muted"><span className="text-2xl font-semibold text-ink">{now}</span> {t("hours_last_night")}</p> : (
        <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v) patch.mutate({ sleep_hours: Number(v) }); }}><Input type="number" min={0} max={24} step="0.25" aria-label={t("sleep_hours")} placeholder={t("sleep_hours")} value={v} onChange={(e) => setV(e.target.value)} /><Button type="submit" variant="soft" disabled={!v}>{t("save")}</Button></form>)}
      <DayBars days={days} max={8} unit={(n) => t("h", { n })} />
    </Box>
  );
}
const usePatch = (d: Today) => useSend<Record<string, unknown>>((body) => ({ path: `/checkins/${d.date}`, method: "PATCH", body }));
function Mood({ d }: P) {
  const t = useTranslations("daily");
  const patch = usePatch(d);
  return <Box type="mood"><div className="space-y-4">{(["mood", "energy"] as const).map((k) => <div key={k}><p className="mb-1.5 text-sm font-medium">{t(k)}</p><ScaleFive kind={k} value={d.checkin?.[k]} onChange={(v) => patch.mutate({ [k]: v })} /></div>)}</div></Box>;
}
function Hydration({ d }: P) {
  const t = useTranslations("daily");
  const { data: p } = useProfile();
  const patch = usePatch(d);
  const f = useFormatter();
  const now = d.checkin?.water_ml ?? 0, goal = p?.water_goal_ml ?? 2000;
  return (
    <Box type="hydration">
      <div className="flex items-center gap-4">
        <Ring percent={Math.min(100, (now / goal) * 100)} size={78} label={t("water_ring", { now, goal })}>{f.number(now / 1000, { maximumFractionDigits: 2 })}</Ring>
        <div><p className="text-sm text-muted">{t("water_of", { goal: f.number(goal / 1000, { maximumFractionDigits: 2 }) })}</p>
          <div className="mt-2 flex gap-1.5"><IconButton label={t("water_less")} disabled={!now} onClick={() => patch.mutate({ water_ml: Math.max(0, now - 250) })}><Minus size={16} /></IconButton><Button size="sm" variant="soft" aria-label={t("water_more")} onClick={() => patch.mutate({ water_ml: now + 250 })}><Plus size={16} aria-hidden />{t("glass")}</Button></div></div>
      </div>
    </Box>
  );
}

const skyKey = (c: number): keyof typeof SKY => (c <= 1 ? "clear" : c === 2 ? "part" : c === 3 ? "cloud" : c < 50 ? "fog" : c >= 95 ? "storm" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "snow" : "rain");
const SKY = { clear: Sun, part: CloudSun, cloud: Cloud, fog: CloudFog, storm: CloudLightning, snow: Snowflake, rain: CloudRain };
function SkyIcon({ code }: { code: number }) {
  const I = SKY[skyKey(code)];
  return <I size={38} className="text-gold" aria-hidden />;
}
function WeatherBox({ d }: P) {
  const t = useTranslations("daily");
  const dates = useDates();
  const again = useSend(() => ({ path: "/integrations/weather/refresh" }));
  const w = d.weather;
  if (w.state === "off") return <Box type="weather"><Empty action={<LinkButton size="sm" variant="soft" href="/settings/integrations">{t("weather_set")}</LinkButton>}>{t("weather_off")}</Empty></Box>;
  if (w.state === "stale" || !w.now || !w.days) return <Box type="weather"><Empty action={<Button size="sm" variant="soft" busy={again.isPending} onClick={() => again.mutate()}>{t("weather_refresh")}</Button>}>{t("weather_stale")}</Empty></Box>;
  return (
    <Box type="weather">
      <div className="flex items-center gap-4"><SkyIcon code={w.now.code} /><div><p className="text-2xl font-semibold">{Math.round(w.now.temperature)}°</p><p className="text-sm text-muted">{t(`sky_${skyKey(w.now.code)}`)}, {w.place}</p></div></div>
      <ul className="mt-3 space-y-1 text-sm">{w.days.map((x, i) => <li key={x.date} className="flex justify-between gap-2"><span>{i ? t("tomorrow") : t("today")}</span><span className="text-muted">{Math.round(x.low)}° – {Math.round(x.high)}°{x.rain !== null ? ` · ${t("rain", { n: x.rain })}` : ""}</span></li>)}</ul>
      <p className="mt-3 text-xs text-muted">{t("weather_time", { time: dates.moment(w.fetched_at!) })} <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> (CC BY 4.0)</p>
    </Box>
  );
}

function EventRows({ d, only }: P & { only?: string }) {
  const t = useTranslations("daily");
  const dates = useDates();
  const { data: p } = useProfile();
  const rows = d.events.filter((e) => !only || e.category === only);
  if (!rows.length) return <Empty action={<TextLink href="/calendar">{t("open_calendar")}</TextLink>}>{t(only ? "no_family" : "no_events")}</Empty>;
  return (
    <ul className="space-y-2.5">{rows.slice(0, 6).map((e) => {
      const day = localDay(e.starts_at, p?.timezone ?? "UTC");
      return <li key={e.id} className="flex gap-3 text-sm"><span className="w-20 shrink-0 text-muted">{day <= d.date ? t("today") : dates.day(day)}{!e.all_day && <span className="block text-xs">{dates.time(e.starts_at)}</span>}</span><span className="min-w-0 font-medium">{e.title}{e.location && <span className="block text-xs font-normal text-muted">{e.location}</span>}</span></li>;
    })}</ul>
  );
}
const Calendar = ({ d }: P) => { const t = useTranslations("daily"); return <Box type="calendar" action={<TextLink href="/calendar">{t("open_calendar")}</TextLink>}><EventRows d={d} /></Box>; };
function Family({ d }: P) {
  const t = useTranslations("daily");
  const minutes = d.activity.filter((a) => a.kind === "family").reduce((n, a) => n + a.minutes, 0);
  return <Box type="family"><EventRows d={d} only="family" />{minutes > 0 && <p className="mt-4 text-sm text-muted">{t("family_time", { h: Math.floor(minutes / 60), m: minutes % 60 })}</p>}</Box>;
}
function Finance({ d }: P) {
  const t = useTranslations("track");
  const cat = useTranslations("money");
  const money = useMoney(d.money.currency);
  return (
    <Box type="finance" action={<TextLink href="/track?tab=money">{t("log")}</TextLink>}>
      <div className="flex gap-8"><div><p className="text-xl font-semibold">{money(d.money.spent)}</p><p className="text-xs text-muted">{t("spent")}</p></div><div><p className="text-xl font-semibold">{money(d.money.income)}</p><p className="text-xs text-muted">{t("income")}</p></div></div>
      <ul className="mt-4 space-y-3">{d.money.budgets.map((b) => <li key={b.category} className="text-sm"><span className="mb-1 flex justify-between"><span>{cat(b.category as never)}</span><span className="text-muted">{t("of_budget", { spent: money(b.spent), limit: money(b.limit) })}</span></span><Bar percent={Math.min(100, (b.spent / b.limit) * 100)} label={cat(b.category as never)} /></li>)}</ul>
    </Box>
  );
}
function Learning({ d }: P) {
  const t = useTranslations("daily");
  const rows = d.reading.filter((r) => r.kind === "course");
  const minutes = d.activity.filter((a) => a.kind === "learning").reduce((n, a) => n + a.minutes, 0);
  return <Box type="learning" action={<TextLink href="/track?tab=learning">{t("log")}</TextLink>}><p className="mb-2 text-sm text-muted"><span className="text-2xl font-semibold text-ink">{minutes}</span> {t("minutes_week")}</p><Reads rows={rows} /></Box>;
}
function Reads({ rows }: { rows: Today["reading"] }) {
  return <ul className="space-y-3">{rows.map((r) => <li key={r.id} className="text-sm"><span className="font-medium">{r.title}</span>{r.author && <span className="text-muted"> · {r.author}</span>}{r.total && <span className="mt-1.5 block"><Bar percent={Math.min(100, (r.progress / r.total) * 100)} label={r.title} /></span>}</li>)}</ul>;
}
function Reading({ d }: P) {
  const t = useTranslations("daily");
  const rows = d.reading.filter((r) => r.kind === "book");
  return <Box type="reading" action={<TextLink href="/track?tab=learning">{t("log")}</TextLink>}>{rows.length ? <Reads rows={rows} /> : <p className="text-sm text-muted">{t("no_reading")}</p>}<p className="mt-3 text-sm text-muted">{t("books_year", { n: d.books_this_year })}</p></Box>;
}
function Journal({ d }: P) {
  const t = useTranslations("journal");
  const dates = useDates();
  return <Box type="journal" action={<TextLink href="/journal">{t("write")}</TextLink>}>{d.journal ? <div className="text-sm"><p className="text-xs text-muted">{dates.day(d.journal.date)}</p>{d.journal.title && <p className="font-medium">{d.journal.title}</p>}<p className="mt-1 line-clamp-4 text-muted">{d.journal.excerpt}</p></div> : <p className="text-sm text-muted">{t("empty")}</p>}</Box>;
}
function Milestones({ d }: P) {
  const t = useTranslations("goals");
  const dates = useDates();
  return <Box type="milestones">{d.milestones.length ? <ul className="space-y-2.5">{d.milestones.map((m) => <li key={m.id} className="flex gap-3 text-sm"><span className={cn("w-16 shrink-0", m.due < d.date ? "font-semibold text-gold" : "text-muted")}>{dates.day(m.due)}</span><Link href={`/goals/${m.goal_id}`} className="min-w-0 font-medium hover:text-primary">{m.title}<span className="block text-xs font-normal text-muted">{m.goal}</span></Link></li>)}</ul> : <p className="text-sm text-muted">{t("no_milestones_due")}</p>}</Box>;
}
function Countdown({ d }: P) {
  const t = useTranslations("daily");
  const { data: p } = useProfile();
  const rows = d.countdowns.map((e) => ({ ...e, n: daysBetween(d.date, localDay(e.starts_at, p?.timezone ?? "UTC")) })).filter((e) => e.n >= 0);
  return <Box type="countdown">{rows.length ? <ul className="space-y-3">{rows.map((e) => <li key={e.id} className="flex items-center gap-4"><span className="font-display text-3xl text-primary">{e.n}</span><span className="text-sm"><span className="block font-medium">{e.title}</span><span className="text-muted">{t("days_to_go", { n: e.n })}</span></span></li>)}</ul> : <Empty action={<TextLink href="/calendar">{t("open_calendar")}</TextLink>}>{t("no_countdown")}</Empty>}</Box>;
}
function AgentsBox({ d }: P) {
  const t = useTranslations("team");
  const dates = useDates();
  const latest = [...new Map([...d.agent_runs].reverse().map((r) => [r.agent_id, r])).values()].reverse();
  if (!latest.length) return <Box type="agents"><Empty action={<LinkButton size="sm" variant="soft" href="/team">{t("meet")}</LinkButton>}>{t("no_updates")}</Empty></Box>;
  return (
    <Box type="agents" action={<TextLink href="/team">{t("all")}</TextLink>}>
      <div className="flex flex-col gap-5">{latest.slice(0, 2).map((r) => <article key={r.id}><Link href={`/team/${r.agent_id}`} className="mb-2 flex items-center gap-2.5 text-sm font-semibold hover:text-primary"><Avatar name={r.avatar} size={30} />{r.agent}<span className="ms-auto text-xs font-normal text-muted">{dates.ago(r.at)}</span></Link><div className="line-clamp-6"><AgentOutput text={r.output} /></div></article>)}</div>
    </Box>
  );
}
function News({ d }: P) {
  const t = useTranslations("daily");
  const dates = useDates();
  return <Box type="news">{d.news.length ? <ul className="space-y-3">{d.news.map((n) => <li key={n.url} className="text-sm"><a href={n.url} target="_blank" rel="noreferrer nofollow" className="font-medium hover:text-primary hover:underline">{n.title}</a><span className="block text-xs text-muted">{n.source}{n.published_at ? ` · ${dates.day(n.published_at)}` : ""}</span></li>)}</ul> : <Empty action={<LinkButton size="sm" variant="soft" href="/settings/integrations">{t("add_feed")}</LinkButton>}>{t(d.has_feeds ? "no_news" : "no_feeds")}</Empty>}</Box>;
}
function Reflection({ d }: P) {
  const t = useTranslations("daily");
  const n = (Date.parse(d.date) / 864e5) % 7;
  return <div className="flex h-full flex-col justify-between gap-5 rounded-2xl bg-primary-soft p-5"><p className="font-display text-xl leading-snug">{t(`reflect_${n}` as never)}</p><LinkButton size="sm" variant="outline" className="self-start" href={`/journal?prompt=${n}`}>{t("write_about")}</LinkButton></div>;
}
function Gratitude({ d }: P) {
  const t = useTranslations("daily");
  const [v, setV] = useState("");
  const add = useSend(() => ({ path: "/journal", body: { date: d.date, kind: "gratitude", body: v.trim() } }), { onSuccess: () => setV("") });
  return <Box type="gratitude"><form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) add.mutate(); }}><Input value={v} maxLength={500} aria-label={t("grateful_for")} placeholder={t("grateful_for")} onChange={(e) => setV(e.target.value)} /><Button type="submit" variant="soft" disabled={!v.trim()}>{t("save")}</Button></form><ul className="mt-3 space-y-2 text-sm text-muted">{d.gratitude.map((g, i) => <li key={i}>{g.body}</li>)}</ul></Box>;
}
function Next({ d }: P) {
  const t = useTranslations("next");
  const n = d.next;
  const task = useSend(() => ({ path: `/tasks/${n.task_id}/done?done=true` }), { done: t("well_done") });
  const habit = useSend(() => ({ path: `/habits/${n.habit_id}/log`, method: "PUT", body: { date: d.date, status: n.key === "habit_small" ? "small" : "done" } }), { done: t("well_done") });
  return (
    <section className="flex h-full flex-col justify-between gap-4 rounded-2xl bg-[#0b1220] p-5 text-[#f8f7f4] dark:border dark:border-line dark:bg-surface">
      <div><h2 className="text-[0.95rem] font-semibold">{t("title")}</h2><p className="mt-2 font-display text-xl leading-snug">{t(`${n.key}_text` as never, n.params as never)}</p><p className="mt-2 text-sm opacity-80">{t(`${n.key}_why` as never)}</p></div>
      {n.task_id || n.habit_id ? <Button className="self-start bg-[#f8f7f4] text-[#0b1220]" onClick={() => (n.task_id ? task.mutate() : habit.mutate())}>{t("done")}</Button>
        : <LinkButton className="self-start bg-[#f8f7f4] text-[#0b1220]" href={n.href}>{t(`${n.key}_go` as never)}<ArrowRight size={16} className="rtl:rotate-180" aria-hidden /></LinkButton>}
    </section>
  );
}

export const WIDGETS: Record<string, (p: P) => ReactNode> = {
  greeting: Greeting, priorities: Priorities, orbit: OrbitWidget, actions: Actions, goals: Goals, week: Week, habits: Habits, consistency: Consistency, activity: Activity,
  sleep: Sleep, mood: Mood, hydration: Hydration, weather: WeatherBox, calendar: Calendar, family: Family, finance: Finance, learning: Learning, reading: Reading, journal: Journal,
  milestones: Milestones, countdown: Countdown, agents: AgentsBox, news: News, reflection: Reflection, gratitude: Gratitude, next: Next,
};

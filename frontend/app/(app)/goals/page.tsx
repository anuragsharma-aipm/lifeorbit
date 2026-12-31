"use client";

import { Compass } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { GoalForm, LEVELS } from "@/components/goal-form";
import { Badge, Bar, Button, cn, Failed, LinkButton, Loading, Notice, PageHeader, TabPanel, Tabs } from "@/components/ui";
import { useApi, useErrorText } from "@/lib/api";
import type { Goal } from "@/lib/types";
import { useDates, useDimensionName, useOrbit } from "@/lib/use-names";

interface Check { planned_hours: number; available_hours: number | null; over: boolean; blocked: { id: string; goal: string; waiting_for: string[] }[]; competing: { id: string; title: string; weekly_hours: number }[]; without_estimate: number }

export default function Goals() {
  const t = useTranslations("goals");
  const text = useErrorText();
  const f = useFormatter();
  const { data, error, refetch } = useApi<Goal[]>("/goals");
  const { data: check } = useApi<Check>("/goals/check");
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState("active");
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data) return <Loading className="min-h-96" />;
  const sets: Record<string, Goal[]> = { active: data.filter((g) => ["active", "proposed", "paused"].includes(g.status)), completed: data.filter((g) => g.status === "completed"), archived: data.filter((g) => g.status === "archived") };
  const rows = sets[tab];
  const ids = new Set(rows.map((g) => g.id));
  const order = (g: Goal) => LEVELS.indexOf(g.level as never);
  const roots = rows.filter((g) => !g.parent_id || !ids.has(g.parent_id)).sort((a, b) => order(a) - order(b));
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")}><LinkButton variant="outline" href="/goals/direction"><Compass size={16} aria-hidden />{t("find_direction")}</LinkButton><Button onClick={() => setAdding(true)}>{t("new")}</Button></PageHeader>
      {!data.length ? (
        <section className="max-w-xl py-6"><p className="font-display text-2xl leading-snug">{t("empty")}</p><p className="mt-3 text-muted">{t("empty_text")}</p><div className="mt-6 flex flex-wrap gap-2"><LinkButton size="lg" href="/goals/direction">{t("find_direction")}</LinkButton><Button size="lg" variant="outline" onClick={() => setAdding(true)}>{t("know_already")}</Button></div></section>
      ) : (
        <>
          {tab === "active" && check && (check.over || check.blocked.length > 0 || check.competing.length > 0) && (
            <Notice tone="gold" className="mb-6 space-y-1.5">
              {check.over && <p>{t("over", { need: check.planned_hours, have: check.available_hours ?? 0 })}</p>}
              {check.competing.length > 0 && <p>{t("competing", { goals: f.list(check.competing.map((g) => `“${g.title}”`)) })}</p>}
              {check.blocked.map((b) => <p key={b.id}>{t("blocked", { goal: b.goal, other: f.list(b.waiting_for.map((x) => `“${x}”`)) })}</p>)}
            </Notice>)}
          <Tabs value={tab} onChange={setTab} tabs={Object.keys(sets).map((k) => ({ value: k, label: `${t(`tab_${k}` as never)} (${sets[k].length})` }))}><TabPanel value={tab}>
          {rows.length === 0 && <p className="text-muted">{t("none_here")}</p>}
          <ul className="space-y-1">{roots.map((g) => <Branch key={g.id} g={g} all={rows} depth={0} />)}</ul></TabPanel></Tabs>
        </>
      )}
      {adding && <GoalForm onClose={() => setAdding(false)} />}
    </>
  );
}

function Branch({ g, all, depth }: { g: Goal; all: Goal[]; depth: number }) {
  const t = useTranslations("goals");
  const dates = useDates();
  const name = useDimensionName();
  const { data: orbit } = useOrbit();
  const area = orbit?.dimensions.find((d) => d.id === g.dimension_id);
  const kids = all.filter((x) => x.parent_id === g.id);
  return (
    <li>
      <Link href={`/goals/${g.id}`} className={cn("grid gap-2 rounded-xl px-3 py-3.5 hover:bg-sunken sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-center", depth === 0 && "border-t border-line")}>
        <span className="min-w-0">
          <span className="text-xs text-muted">{t(`l_${g.level}` as never)}{area ? ` · ${name(area)}` : ""}</span>
          <span className={cn("block font-semibold", g.kind === "direction" && "font-display text-xl font-normal")}>{g.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">{g.target_date && <span>{t("by", { date: dates.full(g.target_date) })}</span>}{g.status !== "active" && <Badge tone={g.status === "completed" ? "good" : "plain"}>{t(`st_${g.status}` as never)}</Badge>}</span>
        </span>
        {g.kind !== "direction" && <span><span className="mb-1 block text-end text-xs text-muted">{g.progress.percent !== null ? t("percent", { n: Math.round(g.progress.percent) }) : t("no_measure")}</span><Bar percent={g.progress.percent} label={g.title} /></span>}
      </Link>
      {kids.length > 0 && <ul className={cn("ms-3 border-s border-line ps-2", depth > 2 && "ms-0")}>{kids.map((k) => <Branch key={k.id} g={k} all={all} depth={depth + 1} />)}</ul>}
    </li>
  );
}

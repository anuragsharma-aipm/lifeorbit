"use client";

import Link from "next/link";
import { useTranslations } from "use-intl";
import type { Goal, Milestone } from "@/lib/types";
import { daysBetween, useDates } from "@/lib/use-names";
import { LEVELS } from "./goal-form";
import { cn } from "./ui";

/** Goals in columns from the general to the specific. A solid line is "part of" and a dashed one is "waits for". */
export function GoalMap({ goals }: { goals: Goal[] }) {
  const t = useTranslations("goals");
  const cols = LEVELS.filter((l) => goals.some((g) => g.level === l)).map((l) => ({ l, rows: goals.filter((g) => g.level === l) }));
  const W = 210, H = 66, GX = 60, GY = 16, TOP = 28;
  const at = new Map<string, { x: number; y: number }>();
  cols.forEach((c, i) => c.rows.forEach((g, j) => at.set(g.id, { x: i * (W + GX), y: TOP + j * (H + GY) })));
  const height = TOP + Math.max(...cols.map((c) => c.rows.length)) * (H + GY), width = cols.length * (W + GX) - GX;
  const lines = goals.flatMap((g) => [...(g.parent_id && at.has(g.parent_id) ? [{ a: g.parent_id, b: g.id, dash: false }] : []), ...g.dependencies.filter((d) => at.has(d)).map((d) => ({ a: d, b: g.id, dash: true }))]);
  const hasDash = lines.some((l) => l.dash);
  return (
    <div>
      <div className="overflow-x-auto pb-2" tabIndex={0} role="region" aria-label={t("map")}>
        <div className="relative" style={{ width, height }}>
          <svg width={width} height={height} className="absolute inset-0" aria-hidden>{lines.map((l) => { const p = at.get(l.a)!, q = at.get(l.b)!; const same = p.x === q.x; const x1 = same ? p.x + W : Math.min(p.x, q.x) + W, x2 = same ? q.x + W : Math.max(p.x, q.x); const [u, v] = p.x <= q.x ? [p, q] : [q, p]; const y1 = u.y + H / 2, y2 = v.y + H / 2; return <path key={`${l.a}${l.b}${l.dash}`} d={same ? `M${x1} ${y1}C${x1 + 34} ${y1} ${x2 + 34} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1 + 30} ${y1} ${x2 - 30} ${y2} ${x2} ${y2}`} fill="none" stroke={l.dash ? "var(--violet)" : "var(--muted)"} strokeWidth={1.5} strokeDasharray={l.dash ? "5 4" : undefined} opacity={l.dash ? 1 : 0.55} />; })}</svg>
          {cols.map((c, i) => <h3 key={c.l} className="absolute top-0 text-xs font-semibold text-muted" style={{ left: i * (W + GX) }}>{t(`l_${c.l}`)}</h3>)}
          {goals.map((g) => { const p = at.get(g.id)!; return <Link key={g.id} href={`/goals/${g.id}`} className={cn("absolute flex flex-col justify-center overflow-hidden rounded-xl border bg-surface px-3 text-sm hover:border-primary", g.status === "completed" ? "border-(--good)" : "border-line")} style={{ left: p.x, top: p.y, width: W, height: H }}><span className="line-clamp-2 leading-tight font-medium">{g.title}</span><span className="text-xs text-muted">{g.status !== "active" ? t(`st_${g.status}` as never) : g.progress.percent !== null ? t("percent", { n: Math.round(g.progress.percent) }) : ""}</span></Link>; })}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap gap-4 text-xs text-muted"><span className="flex items-center gap-2"><span className="w-5 border-t-2 border-muted/60" />{t("part_of")}</span>{hasDash && <span className="flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-violet" />{t("waits_for")}</span>}</p>
    </div>
  );
}

export function MilestoneLine({ items, goals, today }: { items: Milestone[]; goals: Goal[]; today: string }) {
  const t = useTranslations("goals");
  const dates = useDates();
  const rows = items.filter((m) => m.due || m.done_on).map((m) => ({ ...m, at: (m.done_on ?? m.due)!, goal: goals.find((g) => g.id === m.goal_id) })).filter((m) => m.goal).sort((a, b) => a.at.localeCompare(b.at));
  return (
    <ol className="border-s-2 border-line">{rows.map((m, i) => {
      const crossing = m.at >= today && (i === 0 || rows[i - 1].at < today);
      return <li key={m.id} className="relative ps-6">{crossing && <p className="relative -ms-6 mb-2 py-1 ps-6 text-xs font-semibold text-primary"><span className="absolute start-[-5px] top-2.5 size-2 rounded-full bg-primary" aria-hidden />{t("today")}</p>}
        <span className={cn("absolute start-[-7px] size-3 rounded-full border-2", m.done_on ? "border-(--good) bg-(--good)" : "border-muted bg-bg", crossing ? "bottom-7" : "top-1.5")} aria-hidden /><div className="pb-4 text-sm"><span className="text-muted">{dates.day(m.at)}</span> <Link href={`/goals/${m.goal_id}`} className="font-medium hover:text-primary">{m.title}</Link><span className="block text-xs text-muted">{m.goal!.title}{m.done_on ? ` · ${t("reached")}` : m.at < today ? ` · ${t("date_passed")}` : ` · ${t("in_days", { n: daysBetween(today, m.at) })}`}</span></div></li>;
    })}</ol>
  );
}

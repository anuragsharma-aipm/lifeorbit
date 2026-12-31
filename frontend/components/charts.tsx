"use client";

import { useState } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFormatter, useTranslations } from "use-intl";
import { useDates } from "@/lib/use-names";
import { Button } from "./ui";

type Row = { date: string } & Record<string, number | string | null>;
const COLOURS = ["var(--s1)", "var(--s2)", "var(--s3)"];
const tip = { contentStyle: { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12, color: "var(--ink)", fontSize: 13 }, labelStyle: { color: "var(--muted)" }, itemStyle: { color: "var(--ink)" } };
const axis = { tick: { fill: "var(--muted)", fontSize: 11 }, axisLine: false, tickLine: false } as const;
const legend = (v: string) => <span style={{ color: "var(--ink)", fontSize: 12 }}>{v}</span>;

/** Every chart can be read as a table, so nothing depends on seeing colour or shape. */
function WithTable({ label, head, rows, children }: { label: string; head: string[]; rows: (string | number)[][]; children: React.ReactNode }) {
  const t = useTranslations("common");
  const [table, setTable] = useState(false);
  return (
    <figure className="min-w-0">
      {table ? <div className="max-h-72 overflow-auto rounded-xl border border-line" tabIndex={0} role="region" aria-label={label}><table className="w-full text-sm"><thead className="sticky top-0 bg-surface"><tr>{head.map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium text-muted">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((x, j) => (j ? <td key={j} className="px-3 py-1.5">{x}</td> : <th key={j} scope="row" className="px-3 py-1.5 text-start font-normal">{x}</th>))}</tr>)}</tbody></table></div>
        : <div role="img" aria-label={label}>{children}</div>}
      <figcaption className="mt-1 text-end"><Button size="sm" variant="ghost" onClick={() => setTable(!table)}>{t(table ? "show_chart" : "show_table")}</Button></figcaption>
    </figure>
  );
}

export function LineTrend({ data, names, domain, label, goal, height = 230 }: { data: Row[]; names: Record<string, string>; domain?: [number, number | "auto"]; label: string; goal?: number | null; height?: number }) {
  const t = useTranslations("common");
  const dates = useDates();
  const f = useFormatter();
  const keys = Object.keys(names);
  const show = (v: unknown) => (v === null || v === undefined ? "–" : f.number(Number(v), { maximumFractionDigits: 1 }));
  return (
    <WithTable label={label} head={[t("date"), ...keys.map((k) => names[k])]} rows={data.map((r) => [dates.day(r.date), ...keys.map((k) => show(r[k]))])}>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="date" tickFormatter={dates.day} minTickGap={36} {...axis} /><YAxis domain={domain ?? ["auto", "auto"]} width={52} tickFormatter={(v: number) => f.number(v, { maximumFractionDigits: 1 })} {...axis} />
          <Tooltip {...tip} labelFormatter={(d) => dates.full(String(d))} formatter={(v, k) => [show(v), k]} />
          {goal != null && <ReferenceLine y={goal} stroke="var(--violet)" strokeDasharray="5 4" />}
          {keys.length > 1 && <Legend formatter={legend} iconType="plainline" />}
          {keys.map((k, i) => <Line key={k} dataKey={k} name={names[k]} stroke={COLOURS[i]} strokeWidth={2} dot={data.length < 20 ? { r: 3, fill: COLOURS[i], strokeWidth: 0 } : false} activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} connectNulls isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </WithTable>
  );
}

export function StackedWeeks({ data, names, label }: { data: Row[]; names: Record<string, string>; label: string }) {
  const t = useTranslations("common");
  const dates = useDates();
  const keys = Object.keys(names);
  return (
    <WithTable label={label} head={[t("date"), ...keys.map((k) => names[k])]} rows={data.map((r) => [dates.day(r.date), ...keys.map((k) => Number(r[k] ?? 0))])}>
      <ResponsiveContainer width="100%" height={250}>
        <BarChart data={data} margin={{ top: 8, right: 4, left: -14, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" tickFormatter={dates.day} minTickGap={20} {...axis} /><YAxis width={48} {...axis} />
          <Tooltip {...tip} cursor={{ fill: "var(--sunken)" }} labelFormatter={(d) => t("week_of", { date: dates.day(String(d)) })} formatter={(v, k) => [t("minutes", { n: Number(v) }), k]} />
          <Legend formatter={legend} iconType="square" />
          {keys.map((k, i) => <RBar key={k} dataKey={k} name={names[k]} stackId="a" fill={COLOURS[i]} stroke="var(--surface)" strokeWidth={1} radius={i === keys.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={34} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </WithTable>
  );
}

export function RadarCompare({ data, names, label }: { data: { area: string; now: number | null; wanted: number | null }[]; names: { now: string; wanted: string }; label: string }) {
  const t = useTranslations("common");
  return (
    <WithTable label={label} head={[t("name"), names.now, names.wanted]} rows={data.map((d) => [d.area, d.now ?? "–", d.wanted ?? "–"])}>
      <ResponsiveContainer width="100%" height={340}>
        <RadarChart data={data} outerRadius="66%"><PolarGrid stroke="var(--line)" /><PolarAngleAxis dataKey="area" tick={{ fill: "var(--ink)", fontSize: 10 }} tickFormatter={(s: string) => (s.length > 18 ? `${s.slice(0, 17)}…` : s)} /><PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
          <Radar dataKey="wanted" name={names.wanted} stroke="var(--s2)" strokeWidth={2} strokeDasharray="5 4" fill="none" isAnimationActive={false} /><Radar dataKey="now" name={names.now} stroke="var(--s1)" strokeWidth={2} fill="var(--s1)" fillOpacity={0.16} isAnimationActive={false} />
          <Legend formatter={legend} iconType="plainline" /><Tooltip {...tip} /></RadarChart>
      </ResponsiveContainer>
    </WithTable>
  );
}

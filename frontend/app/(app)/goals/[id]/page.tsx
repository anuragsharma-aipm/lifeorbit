"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { LineTrend } from "@/components/charts";
import { GoalForm } from "@/components/goal-form";
import { CheckCircle, TextLink } from "@/components/shared";
import { Badge, Button, Card, CardTitle, cn, Confirm, Failed, Field, IconButton, Input, Loading, PageHeader, Ring } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { GoalDetail } from "@/lib/types";
import { num, useDates, useDimensionName, useOrbit, useProfile } from "@/lib/use-names";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const text = useErrorText();
  const { data, error, refetch } = useApi<GoalDetail>(`/goals/${id}`);
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  return data ? <View g={data} /> : <Loading className="min-h-96" />;
}

function View({ g }: { g: GoalDetail }) {
  const t = useTranslations("goals");
  const c = useTranslations("common");
  const f = useFormatter();
  const dates = useDates();
  const name = useDimensionName();
  const router = useRouter();
  const { data: orbit } = useOrbit();
  const { data: profile } = useProfile();
  const [editing, setEditing] = useState(false);
  const [entry, setEntry] = useState({ value: "", note: "", date: "" });
  const [ms, setMs] = useState({ title: "", due: "" });
  const [step, setStep] = useState("");
  const status = useSend((s: string) => ({ path: `/goals/${g.id}`, method: "PATCH", body: { status: s } }), { done: t("saved") });
  const remove = useSend(() => ({ path: `/goals/${g.id}`, method: "DELETE" }), { onSuccess: () => router.push("/goals") });
  const log = useSend(() => ({ path: `/goals/${g.id}/updates`, body: { value: num(entry.value), note: entry.note, date: entry.date || null } }), { done: t("logged"), onSuccess: () => setEntry({ value: "", note: "", date: "" }) });
  const addMs = useSend(() => ({ path: `/goals/${g.id}/milestones`, body: { title: ms.title.trim(), due: ms.due || null } }), { onSuccess: () => setMs({ title: "", due: "" }) });
  const setDone = useSend<{ id: string; done: boolean }>((v) => ({ path: `/goals/${g.id}/milestones/${v.id}`, method: "PATCH", body: { done: v.done } }));
  const delMs = useSend((id: string) => ({ path: `/goals/${g.id}/milestones/${id}`, method: "DELETE" }));
  const addTask = useSend(() => ({ path: "/tasks", body: { title: step.trim(), date: profile!.today, goal_id: g.id, dimension_id: g.dimension_id } }), { done: t("task_added"), onSuccess: () => setStep("") });
  const area = orbit?.dimensions.find((d) => d.id === g.dimension_id);
  const p = g.progress;
  const numeric = g.kind === "numeric" || g.kind === "maintenance";
  const points = g.updates.filter((u) => u.value !== null);
  const n = (v: number | null) => (v === null ? "–" : f.number(v, { maximumFractionDigits: 2 }));
  const facts = (["motivation", "minimum_action", "obstacles", "recovery_plan", "resources", "measurement"] as const).filter((k) => g[k]);
  return (
    <>
      <TextLink href="/goals">← {t("title")}</TextLink>
      <PageHeader title={g.title} intro={[t(`l_${g.level}` as never), area ? name(area) : "", g.target_date ? t("by", { date: dates.full(g.target_date) }) : ""].filter(Boolean).join(" · ")}>
        {g.status === "proposed" && <Button onClick={() => status.mutate("active")}>{t("approve")}</Button>}
        {g.status === "active" && g.kind !== "direction" && <Button variant="soft" onClick={() => status.mutate("completed")}>{t("complete")}</Button>}
        {g.status === "active" && <Button variant="outline" onClick={() => status.mutate("paused")}>{t("pause")}</Button>}
        {["paused", "completed", "archived"].includes(g.status) && <Button variant="outline" onClick={() => status.mutate("active")}>{t("resume")}</Button>}
        <Button variant="outline" onClick={() => setEditing(true)}>{c("edit")}</Button>
      </PageHeader>
      {g.status !== "active" && <p className="-mt-4 mb-5"><Badge tone={g.status === "completed" ? "good" : "plain"}>{t(`st_${g.status}` as never)}</Badge></p>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          {g.kind !== "direction" && (
            <Card>
              <div className="flex items-center gap-5"><Ring percent={p.percent} size={92} label={g.title}><span className="text-lg">{p.percent === null ? "–" : t("percent", { n: Math.round(p.percent) })}</span></Ring>
                <div className="min-w-0 text-sm">{numeric && <p className="text-lg font-semibold">{t("at", { current: n(g.current), target: n(g.target), unit: g.unit })}</p>}
                  <details><summary className="inline-flex min-h-8 items-center text-xs font-semibold text-primary">{t("how_calculated")}</summary><p className="mt-1 text-muted">{t(`m_${p.method}` as never, Object.fromEntries(Object.entries(p.inputs).map(([k, v]) => [k, typeof v === "number" ? n(v) : (v ?? "–")])) as never)}</p></details>
                  {g.projected_finish && g.status === "active" && <p className="mt-1 text-muted">{t("projected", { date: dates.full(g.projected_finish) })}</p>}</div></div>
              {numeric && points.length > 1 && <div className="mt-5"><LineTrend label={t("history")} data={points.map((u) => ({ date: u.date, a: u.value }))} names={{ a: g.unit || t("value") }} goal={g.target} /></div>}
              {numeric && g.status === "active" && (
                <form className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[8rem_1fr_9.5rem_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); log.mutate(); }}>
                  <Field label={g.kind === "numeric" ? t("new_total") : t("reading")}>{(q) => <Input {...q} type="number" step="any" required value={entry.value} onChange={(e) => setEntry({ ...entry, value: e.target.value })} />}</Field>
                  <Field label={c("note")}>{(q) => <Input {...q} maxLength={2000} value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} />}</Field>
                  <Field label={c("date")}>{(q) => <Input {...q} type="date" max={profile?.today} value={entry.date || profile?.today || ""} onChange={(e) => setEntry({ ...entry, date: e.target.value })} />}</Field>
                  <Button type="submit" busy={log.isPending}>{t("log")}</Button>
                </form>)}
            </Card>)}
          <Card><CardTitle>{t("milestones")}</CardTitle>
            <ul>{g.milestones.map((x) => <li key={x.id} className="flex items-center gap-3 py-1"><CheckCircle on={!!x.done_on} label={x.title} onClick={() => setDone.mutate({ id: x.id, done: !x.done_on })} /><span className={cn("min-w-0 flex-1 text-sm", x.done_on && "text-muted")}>{x.title}<span className="block text-xs text-muted">{x.done_on ? t("reached_on", { date: dates.day(x.done_on) }) : x.due ? t("by", { date: dates.day(x.due) }) : ""}</span></span><IconButton label={t("remove_named", { name: x.title })} onClick={() => delMs.mutate(x.id)}><X size={15} /></IconButton></li>)}</ul>
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (ms.title.trim()) addMs.mutate(); }}><Input className="min-w-40 flex-1" maxLength={200} aria-label={t("add_milestone")} placeholder={t("add_milestone")} value={ms.title} onChange={(e) => setMs({ ...ms, title: e.target.value })} /><Input type="date" className="w-40" aria-label={t("due_date")} value={ms.due} onChange={(e) => setMs({ ...ms, due: e.target.value })} /><Button type="submit" variant="soft" disabled={!ms.title.trim()}>{c("add")}</Button></form></Card>
          <Card><CardTitle>{t("actions")}</CardTitle><ul className="space-y-1.5 text-sm">{g.tasks.map((x) => <li key={x.id} className="flex gap-3"><span className="w-16 shrink-0 text-muted">{dates.day(x.date)}</span><span className={cn(x.done && "text-muted line-through")}>{x.title}</span></li>)}{g.habits.map((h) => <li key={h.id} className="flex gap-3"><span className="w-16 shrink-0 text-muted">{t("habit")}</span><Link href="/habits" className="hover:text-primary">{h.title}</Link></li>)}</ul>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (step.trim()) addTask.mutate(); }}><Input maxLength={200} aria-label={t("add_step")} placeholder={g.minimum_action || t("add_step")} value={step} onChange={(e) => setStep(e.target.value)} /><Button type="submit" variant="soft" disabled={!step.trim()}>{c("add")}</Button></form></Card>
        </div>
        <div className="space-y-5">
          {facts.map((k) => <section key={k} className="border-s-2 border-line ps-4"><h2 className="text-sm font-semibold">{t(k)}</h2><p className="mt-0.5 text-sm whitespace-pre-wrap text-muted">{g[k]}</p></section>)}
          {!facts.length && <p className="text-sm text-muted">{t("no_facts")}</p>}
          {g.updates.some((u) => u.note) && <section><h2 className="mb-2 text-sm font-semibold">{t("notes")}</h2><ul className="space-y-2 text-sm">{[...g.updates].reverse().filter((u) => u.note).map((u) => <li key={u.id}><span className="text-xs text-muted">{dates.day(u.date)}{u.value !== null ? ` · ${n(u.value)} ${g.unit}` : ""}</span><br />{u.note}</li>)}</ul></section>}
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">{g.status !== "archived" && <Button size="sm" variant="ghost" onClick={() => status.mutate("archived")}>{t("archive")}</Button>}<Confirm trigger={<Button size="sm" variant="ghost">{c("delete")}</Button>} title={c("delete_sure")} text={c("delete_text", { name: g.title })} action={c("delete")} onConfirm={() => remove.mutate()} /></div>
        </div>
      </div>
      {editing && <GoalForm goal={g} onClose={() => setEditing(false)} />}
    </>
  );
}

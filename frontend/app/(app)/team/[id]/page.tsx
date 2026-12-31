"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { AgentBuilder } from "@/components/agent-builder";
import { Avatar } from "@/components/avatar";
import { Memory } from "@/components/memory";
import { RunView, useAgentRun } from "@/components/run-view";
import { TextLink } from "@/components/shared";
import { Badge, Button, Card, CardTitle, Confirm, Failed, Loading, Notice } from "@/components/ui";
import { api, useApi, useErrorText, useSend } from "@/lib/api";
import { download } from "@/lib/download";
import type { AgentDetail } from "@/lib/types";
import { useDates } from "@/lib/use-names";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const text = useErrorText();
  const { data, error, refetch } = useApi<AgentDetail>(`/agents/${id}`);
  const [editing, setEditing] = useState(false);
  const c = useTranslations("common");
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data) return <Loading className="min-h-96" />;
  return editing ? <><Button variant="ghost" className="mb-4" onClick={() => setEditing(false)}>{c("cancel")}</Button><AgentBuilder from={data} id={data.id} /></> : <View a={data} onEdit={() => setEditing(true)} />;
}

function View({ a, onEdit }: { a: AgentDetail; onEdit: () => void }) {
  const t = useTranslations("team");
  const b = useTranslations("builder");
  const c = useTranslations("common");
  const s = useTranslations("scopes");
  const dates = useDates();
  const router = useRouter();
  const run = useAgentRun(a.id);
  const [open, setOpen] = useState<string | null>(null);
  const go = useSend<string>((what) => ({ path: `/agents/${a.id}/${what}` }), { done: c("saved") });
  const revoke = useSend<string>((scope) => ({ path: `/agents/${a.id}/revoke`, body: { scopes: [scope] } }), { done: t("revoked") });
  const remove = useSend(() => ({ path: `/agents/${a.id}`, method: "DELETE" }), { onSuccess: () => router.push("/team") });
  const past = a.runs.filter((r) => r.status === "done" || r.status === "failed");
  const shown = run.run ?? past.find((r) => r.id === open) ?? past[0];
  const when = a.schedule.type === "manual" ? b("sch_manual") : a.schedule.type === "daily" ? t("daily_at", { time: a.schedule.time }) : a.schedule.type === "weekly" ? t("weekly_at", { days: a.schedule.days.map((d) => dates.weekdayName(d)).join(", "), time: a.schedule.time }) : t("monthly_at", { day: a.schedule.day, time: a.schedule.time });
  return (
    <>
      <TextLink href="/team">← {t("title")}</TextLink>
      <header className="mb-7 flex flex-wrap items-start justify-between gap-4"><div className="flex min-w-0 items-center gap-4"><Avatar name={a.avatar} size={64} /><div className="min-w-0"><h1 className="font-display text-3xl">{a.name}</h1><p className="text-sm text-muted">{a.purpose}</p><p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted"><Badge tone={a.status === "active" ? "good" : "plain"}>{t(`st_${a.status}` as never)}</Badge>{when}{a.next_run_at && a.schedule.type !== "manual" ? ` · ${t("next_run", { time: dates.moment(a.next_run_at) })}` : ""}</p></div></div>
        <div className="flex flex-wrap gap-2"><Button busy={run.busy} onClick={() => run.start(!a.tested_at)}>{run.busy ? t("working") : a.tested_at ? t("run_now") : b("run_test")}</Button>{a.status === "active" ? <Button variant="outline" onClick={() => go.mutate("pause")}>{t("pause")}</Button> : <Button variant="outline" disabled={!a.tested_at} onClick={() => go.mutate("activate")}>{t("activate")}</Button>}<Button variant="outline" onClick={onEdit}>{c("edit")}</Button></div></header>
      {run.problem && <Notice tone="gold" className="mb-5"><span role="alert">{run.problem}</span></Notice>}
      {!a.tested_at && <Notice className="mb-5">{t("needs_test")}</Notice>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>{shown ? <><p className="mb-2 text-sm text-muted">{shown.finished_at && dates.moment(shown.finished_at)} · {t(`tr_${shown.trigger}` as never)}</p><RunView key={shown.id} run={shown} /></> : <p className="text-muted">{t("no_runs")}</p>}
          {past.length > 1 && <section className="mt-6"><h2 className="mb-1 font-semibold">{t("history")}</h2><ul className="divide-y divide-line">{past.map((r) => <li key={r.id}><button className="flex min-h-11 w-full items-center justify-between gap-3 text-start text-sm hover:text-primary" onClick={() => { setOpen(r.id); scrollTo({ top: 0, behavior: "smooth" }); }}><span>{r.finished_at && dates.moment(r.finished_at)}</span><span className="text-muted">{t(`tr_${r.trigger}` as never)}{r.status === "failed" ? ` · ${t("failed")}` : ""}</span></button></li>)}</ul></section>}</div>
        <div className="space-y-5">
          <Card><CardTitle>{t("access")}</CardTitle><ul>{a.scopes.map((k) => <li key={k} className="flex min-h-10 items-center justify-between gap-2 text-sm"><span>{s(k as never)}</span><Button size="sm" variant="ghost" aria-label={t("revoke_named", { what: s(k as never) })} onClick={() => revoke.mutate(k)}>{t("revoke")}</Button></li>)}{!a.scopes.length && <li className="text-sm text-muted">{b("reads_nothing")}</li>}</ul>
            <details className="mt-2 text-sm"><summary className="inline-flex min-h-9 items-center font-semibold text-primary">{b("cannot")}</summary><ul className="mt-1 list-disc ps-5 text-muted">{a.restricted.map((k) => <li key={k}>{b("read_not", { what: s(k as never) })}</li>)}<li>{b("no_send")}</li><li>{b("no_buy")}</li><li>{b("no_change")}</li></ul></details></Card>
          <Card><CardTitle>{t("ai_used")}</CardTitle><p className="text-sm text-muted">{a.engine ? `${a.engine.provider}, ${a.engine.model}. ${t(a.engine.local ? "stays_local" : "goes_out")}` : t("without_ai")}</p>{a.engine && <p className="mt-1 text-sm text-muted">{t("cost_month", { cost: a.cost_this_month.toFixed(3) })}</p>}</Card>
          {(a.memory || a.memories.length > 0) && <Card><CardTitle>{t("memories")}</CardTitle>{a.memories.length ? <ul className="space-y-2">{a.memories.map((m) => <Memory key={m.id} m={m} />)}</ul> : <p className="text-sm text-muted">{t("no_memories")}</p>}</Card>}
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="ghost" onClick={async () => { const f = await api<{ key: string }>(`/agents/${a.id}/export`); download(`${f.key}.agent.json`, JSON.stringify(f, null, 2), "application/json"); }}>{t("export")}</Button><Confirm trigger={<Button size="sm" variant="ghost">{c("delete")}</Button>} title={c("delete_sure")} text={c("delete_text", { name: a.name })} action={c("delete")} onConfirm={() => remove.mutate()} /></div>
          <p className="text-xs text-muted">{t("export_hint")}</p>
        </div>
      </div>
    </>
  );
}

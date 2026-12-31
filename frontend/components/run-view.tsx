"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { api, useErrorText, useSend } from "@/lib/api";
import type { Run } from "@/lib/types";
import { useDates } from "@/lib/use-names";
import { AgentOutput } from "./agent-output";
import { TestProblem } from "./provider-form";
import { Badge, Button, Notice } from "./ui";

/** Starts a run in the background worker, and follows it until it ends. */
export function useAgentRun(id: string | undefined) {
  const t = useTranslations("team");
  const text = useErrorText();
  const client = useQueryClient();
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const start = async (test = false) => {
    setBusy(true); setProblem(""); setRun(null);
    try {
      const { run_id } = await api<{ run_id: string }>(`/agents/${id}/run?test=${test}`, { method: "POST", body: {} });
      for (let i = 0; i < 240 && alive.current; i++) {
        await new Promise((r) => setTimeout(r, i < 10 ? 700 : 2000));
        const now = await api<Run>(`/agents/runs/${run_id}`);
        if (now.status === "done" || now.status === "failed") { setRun(now); void client.invalidateQueries(); break; }
        if (i === 20 && now.status === "queued") setProblem(t("worker_slow"));
      }
    } catch (e) { setProblem(text(e)); }
    setBusy(false);
  };
  return { run, busy, problem, start };
}

export function RunView({ run }: { run: Run }) {
  const t = useTranslations("team");
  const s = useTranslations("scopes");
  const dates = useDates();
  const [r, setR] = useState(run);
  const decide = useSend<{ index: number; accept: boolean }, Run>((body) => ({ path: `/agents/runs/${r.id}/proposals`, body }), { onSuccess: setR });
  if (r.status === "failed") return <Notice tone="gold"><p role="alert"><TestProblem code={r.error ?? "unexpected"} /></p>{r.error_detail && <details className="mt-1 text-xs"><summary>{t("technical")}</summary><p className="mt-1 break-words">{r.error_detail}</p></details>}</Notice>;
  if (r.status !== "done") return <p className="text-sm text-muted" role="status">{t("working")}</p>;
  return (
    <article className="rounded-2xl border border-line bg-surface p-5">
      <AgentOutput text={r.output ?? ""} />
      {!!r.proposals?.length && <section className="mt-5"><h3 className="text-sm font-semibold">{t("proposals")}</h3><ul className="mt-2 space-y-2">{r.proposals.map((p, i) => <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-sm"><span className="min-w-40 flex-1">{p.title}<span className="block text-xs text-muted">{dates.day(p.date)}</span></span>{p.state === "pending" ? <><Button size="sm" variant="soft" onClick={() => decide.mutate({ index: i, accept: true })}>{t("accept")}</Button><Button size="sm" variant="ghost" onClick={() => decide.mutate({ index: i, accept: false })}>{t("decline")}</Button></> : <Badge tone={p.state === "accepted" ? "good" : "plain"}>{t(`p_${p.state}` as never)}</Badge>}</li>)}</ul></section>}
      {r.sources.length > 0 && <section className="mt-5"><h3 className="text-sm font-semibold">{t("sources")}</h3><ol className="mt-2 space-y-1.5 text-sm">{r.sources.map((x) => <li key={x.n} className="flex gap-2"><span className="text-muted">[{x.n}]</span><a href={x.url} target="_blank" rel="noreferrer nofollow" className="min-w-0 hover:text-primary hover:underline">{x.title} <ExternalLink size={11} className="inline" aria-hidden /><span className="block text-xs text-muted">{x.source}{x.published_at ? ` · ${dates.moment(x.published_at)}` : ""}</span></a></li>)}</ol></section>}
      <p className="mt-5 border-t border-line pt-3 text-xs text-muted">{r.engine && r.engine !== "built-in" ? t("made_by", { engine: r.engine }) : t("made_without_ai")}{r.scopes.length > 0 && <> {t("read", { scopes: r.scopes.map((k) => s(k as never)).join(", ") })}</>}{r.cost !== null && r.engine ? ` $${r.cost.toFixed(4)}` : ""}</p>
    </article>
  );
}

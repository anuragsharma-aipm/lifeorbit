"use client";

import { Download } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { AgentOutput } from "@/components/agent-output";
import { TextLink } from "@/components/shared";
import { Button, Card, Confirm, Failed, Field, Input, Loading, Menu, MenuItem, PageHeader, Textarea } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Report } from "@/lib/types";
import { useDates } from "@/lib/use-names";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const text = useErrorText();
  const { data, error, refetch } = useApi<Report>(`/reports/${id}`);
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  return data ? <View key={data.id} r={data} /> : <Loading className="min-h-96" />;
}

const WEEKLY = ["continue", "stop", "start"] as const;
const MONTHLY = ["decisions", "opportunities", "resources", "changes", ...WEEKLY] as const;

function View({ r }: { r: Report }) {
  const t = useTranslations("reviews");
  const c = useTranslations("common");
  const dates = useDates();
  const router = useRouter();
  const ideas = r.content.suggested_priorities;
  const [n, setN] = useState<Record<string, string>>(r.notes ?? {});
  const save = useSend(() => ({ path: `/reports/${r.id}`, method: "PATCH", body: { notes: n } }), { done: c("saved") });
  const plan = useSend<void, { added: number }>(() => ({ path: `/reports/${r.id}/plan-week` }), { done: t("planned") });
  const remove = useSend(() => ({ path: `/reports/${r.id}`, method: "DELETE" }), { onSuccess: () => router.push("/reviews") });
  const prompts = r.kind === "monthly" ? MONTHLY : WEEKLY;
  const any = [1, 2, 3].some((i) => n[`priority${i}`]?.trim());
  const file = (f: string) => { location.href = `/api/v1/reports/${r.id}/export/${f}`; };
  return (
    <>
      <TextLink href="/reviews">← {t("title")}</TextLink>
      <PageHeader title={t(`${r.kind}_title` as never)} intro={`${dates.full(r.start)} – ${dates.full(r.end)}`}>
        <Menu trigger={<Button variant="outline"><Download size={16} aria-hidden />{t("export")}</Button>}><MenuItem onSelect={() => file("pdf")}>PDF</MenuItem><MenuItem onSelect={() => file("md")}>Markdown</MenuItem><MenuItem onSelect={() => file("json")}>JSON</MenuItem></Menu>
      </PageHeader>
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <article className="space-y-8">
          {r.content.ai_summary && <Card><h2 className="mb-2 font-semibold">{t("s_ai")}</h2><AgentOutput text={r.content.ai_summary} /><p className="mt-3 text-xs text-muted">{t("ai_note", { engine: r.content.ai_engine ?? "" })}</p></Card>}
          {r.content.sections.map((s) => <section key={s.key}><h2 className="font-display text-xl">{t(`s_${s.key}` as never)}</h2>{s.lines.length ? s.key === "summary" ? <div className="mt-1.5 space-y-1">{s.lines.map((l, i) => <p key={i}>{l}</p>)}</div> : <ul className="mt-1.5 list-disc space-y-1 ps-5 marker:text-violet">{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="mt-1 text-sm text-muted">{t("none")}</p>}</section>)}
        </article>
        <Card className="lg:sticky lg:top-20">
          <h2 className="font-display text-xl">{t("your_turn")}</h2><p className="mt-1 mb-4 text-sm text-muted">{t("your_turn_hint")}</p>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <fieldset className="space-y-2"><legend className="mb-1.5 text-sm font-semibold">{t("priorities")}</legend>{[1, 2, 3].map((i) => <Input key={i} maxLength={200} aria-label={t("priority_n", { n: i })} placeholder={ideas[i - 1] ? t("idea", { text: ideas[i - 1] }) : t("priority_n", { n: i })} value={n[`priority${i}`] ?? ""} onChange={(e) => setN({ ...n, [`priority${i}`]: e.target.value })} />)}</fieldset>
            {prompts.map((k) => <Field key={k} label={t(`n_${k}`)}>{(p) => <Textarea {...p} rows={2} maxLength={4000} value={n[k] ?? ""} onChange={(e) => setN({ ...n, [k]: e.target.value })} />}</Field>)}
            <Field label={t("n_thoughts")}>{(p) => <Textarea {...p} rows={3} maxLength={4000} value={n.thoughts ?? ""} onChange={(e) => setN({ ...n, thoughts: e.target.value })} />}</Field>
            <div className="flex flex-wrap gap-2"><Button type="submit" busy={save.isPending}>{c("save")}</Button><Button variant="soft" disabled={!any || save.isPending} busy={plan.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => plan.mutate() })}>{t("plan_week")}</Button></div>
          </form>
        </Card>
      </div>
      <div className="mt-10"><Confirm trigger={<Button size="sm" variant="ghost">{c("delete")}</Button>} title={c("delete_sure")} text={t("delete_text")} action={c("delete")} onConfirm={() => remove.mutate()} /></div>
    </>
  );
}

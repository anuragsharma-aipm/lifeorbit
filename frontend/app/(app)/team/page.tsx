"use client";

import Link from "next/link";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Avatar } from "@/components/avatar";
import { Badge, Button, Failed, LinkButton, Loading, PageHeader } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Agent, Agents } from "@/lib/types";
import { useDates } from "@/lib/use-names";

export default function Team() {
  const t = useTranslations("team");
  const text = useErrorText();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const { data, error, refetch } = useApi<Agents>("/agents");
  const bring = useSend<unknown, Agent>((body) => ({ path: "/agents/import", body }), { done: t("imported"), onSuccess: (a) => router.push(`/team/${a.id}`) });
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data) return <Loading className="min-h-96" />;
  const used = new Set(data.agents.map((a) => a.template));
  const read = async (f?: File) => { if (!f) return; try { bring.mutate(JSON.parse(await f.text())); } catch { toast.error(text(null)); } };
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")}><Button variant="outline" busy={bring.isPending} onClick={() => file.current?.click()}>{t("import")}</Button><LinkButton href="/team/new">{t("create")}</LinkButton>
        <input ref={file} type="file" accept="application/json,.json" hidden aria-label={t("import")} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} /></PageHeader>
      {data.agents.length > 0 && <ul className="divide-y divide-line border-y border-line">{data.agents.map((a) => <Row key={a.id} a={a} />)}</ul>}
      <section className={data.agents.length ? "mt-12" : ""}>
        <h2 className="font-display text-2xl">{t(data.agents.length ? "more_people" : "first_people")}</h2><p className="mt-1 mb-5 max-w-2xl text-sm text-muted">{t("templates_hint")}</p>
        <ul className="grid gap-x-8 sm:grid-cols-2">{data.templates.filter((x) => !used.has(x.template)).map((x) => <li key={x.template} className="border-t border-line"><Link href={`/team/new?template=${x.template}`} className="group flex gap-4 py-4"><Avatar name={x.avatar} size={44} /><span className="min-w-0"><span className="font-semibold group-hover:text-primary">{x.name}</span><span className="mt-0.5 block text-sm text-muted">{x.purpose}</span></span></Link></li>)}</ul>
      </section>
    </>
  );
}

function Row({ a }: { a: Agent }) {
  const t = useTranslations("team");
  const dates = useDates();
  return (
    <li><Link href={`/team/${a.id}`} className="group flex items-start gap-4 py-5"><Avatar name={a.avatar} size={48} />
      <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="font-semibold group-hover:text-primary">{a.name}</span><Badge tone={a.status === "active" ? "good" : "plain"}>{t(`st_${a.status}` as never)}</Badge></span><span className="mt-0.5 block text-sm text-muted">{a.purpose}</span>
        <span className="mt-1.5 block text-xs text-muted">{[a.next_run_at && a.schedule.type !== "manual" ? t("next_run", { time: dates.moment(a.next_run_at) }) : "", a.last_run?.at ? t("last_run", { time: dates.ago(a.last_run.at) }) : "", a.engine ? a.engine.model : t("no_ai")].filter(Boolean).join(" · ")}</span></span></Link></li>
  );
}

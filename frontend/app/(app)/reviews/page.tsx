"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { Button, Card, Failed, Loading, PageHeader, Switch } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { AiSettings, Report } from "@/lib/types";
import { addDays, mondayOf, useDates, useProfile } from "@/lib/use-names";

export default function Reviews() {
  const t = useTranslations("reviews");
  const text = useErrorText();
  const dates = useDates();
  const router = useRouter();
  const { data: profile } = useProfile();
  const { data: ai } = useApi<AiSettings>("/ai/settings");
  const { data, error, refetch } = useApi<Report[]>("/reports");
  const [useAi, setUseAi] = useState(false);
  const make = useSend<{ kind: string; on: string }, Report>((v) => ({ path: "/reports", body: { ...v, ai: useAi } }), { onSuccess: (r) => router.push(`/reviews/${r.id}`) });
  if (error && !data) return <Failed text={text(error)} retry={() => refetch()} />;
  if (!data || !profile) return <Loading className="min-h-96" />;
  const lastWeek = addDays(mondayOf(profile.today), -1), lastMonth = addDays(`${profile.today.slice(0, 7)}-01`, -1);
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")} />
      <div className="grid gap-4 md:grid-cols-2">
        {(["weekly", "monthly"] as const).map((k) => <Card key={k} className="flex flex-col justify-between gap-5"><div><h2 className="font-display text-2xl">{t(`${k}_title`)}</h2><p className="mt-1 text-sm text-muted">{t(`${k}_text`)}</p></div>
          <div className="flex flex-wrap gap-2"><Button busy={make.isPending && make.variables?.kind === k} onClick={() => make.mutate({ kind: k, on: profile.today })}>{t(`this_${k}`)}</Button><Button variant="outline" disabled={make.isPending} onClick={() => make.mutate({ kind: k, on: k === "weekly" ? lastWeek : lastMonth })}>{t(`last_${k}`)}</Button></div></Card>)}
      </div>
      {ai?.configured && <div className="mt-4 max-w-xl"><Switch label={t("with_ai")} hint={t("with_ai_hint")} checked={useAi} onChange={setUseAi} /></div>}
      {data.length > 0 && <section className="mt-10"><h2 className="mb-2 font-display text-2xl">{t("past")}</h2><ul className="divide-y divide-line">{data.map((r) => <li key={r.id}><Link href={`/reviews/${r.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2 hover:text-primary"><span className="font-medium">{t(`${r.kind}_title` as never)}</span><span className="text-sm text-muted">{dates.day(r.start)} – {dates.full(r.end)}</span></Link></li>)}</ul></section>}
    </>
  );
}

"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useTranslations } from "use-intl";
import { AgentBuilder } from "@/components/agent-builder";
import { TextLink } from "@/components/shared";
import { Button, Loading, Notice, PageHeader, Textarea } from "@/components/ui";
import { useApi, useSend } from "@/lib/api";
import type { AgentConfig, Agents, AiSettings } from "@/lib/types";

export default function Page() {
  return <Suspense fallback={<Loading />}><NewAgent /></Suspense>;
}

function NewAgent() {
  const t = useTranslations("builder");
  const team = useTranslations("team");
  const key = useSearchParams().get("template");
  const { data } = useApi<Agents>("/agents");
  const { data: ai } = useApi<AiSettings>("/ai/settings");
  const [words, setWords] = useState("");
  const [start, setStart] = useState<{ draft: Partial<AgentConfig>; method: string } | null>(null);
  const draft = useSend<void, { method: string; draft: AgentConfig }>(() => ({ path: "/agents/draft", body: { text: words.trim(), ai: !!ai?.configured } }), { keep: true, onSuccess: (r) => { setStart(r); scrollTo({ top: 0 }); } });
  if (!data) return <Loading className="min-h-96" />;
  const template = key ? data.templates.find((x) => x.template === key) : undefined;
  const from = template ?? start?.draft;
  return (
    <>
      <div className="mx-auto max-w-2xl"><TextLink href="/team">← {team("title")}</TextLink></div>
      {from ? <>{start?.method === "rules" && <Notice className="mx-auto mb-6 max-w-2xl">{t("rules_note")}</Notice>}<AgentBuilder from={from} /></> : (
        <div className="mx-auto max-w-2xl">
          <PageHeader title={t("title")} intro={t("intro")} />
          <form onSubmit={(e) => { e.preventDefault(); draft.mutate(); }}><Textarea aria-label={t("describe")} rows={5} maxLength={2000} className="text-base md:text-base" placeholder={t("describe_example")} value={words} onChange={(e) => setWords(e.target.value)} />
            <div className="mt-4 flex flex-wrap gap-2"><Button type="submit" size="lg" busy={draft.isPending} disabled={words.trim().length < 5}>{draft.isPending ? t("drafting") : t("draft")}</Button><Button size="lg" variant="ghost" onClick={() => setStart({ draft: {}, method: "blank" })}>{t("from_blank")}</Button></div></form>
        </div>)}
    </>
  );
}

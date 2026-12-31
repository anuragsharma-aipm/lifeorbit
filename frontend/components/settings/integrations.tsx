"use client";

import { useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { Subscription } from "@/lib/types";
import { useDates } from "@/lib/use-names";
import { TestProblem } from "../provider-form";
import { FeedForm, WeatherForm } from "../source-forms";
import { TextLink } from "../shared";
import { Badge, Button, Card, CardTitle, Loading } from "../ui";

const TONE: Record<string, "good" | "plain" | "gold"> = { connected: "good", disconnected: "plain", needs_setup: "gold" };

export function Integrations() {
  const t = useTranslations("integrations");
  const { data } = useApi<{ key: string; state: string; method: string }[]>("/integrations");
  if (!data) return <Loading />;
  const state = (k: string) => data.find((x) => x.key === k)?.state ?? "disconnected";
  const badge = (k: string) => <Badge tone={TONE[state(k)] ?? "plain"}>{t(`st_${state(k)}` as never)}</Badge>;
  const later = data.filter((x) => ["coming_soon", "needs_infrastructure"].includes(x.state));
  return (
    <div className="space-y-5">
      <Card id="weather"><CardTitle action={badge("weather")}>{t("weather")}</CardTitle><WeatherForm /></Card>
      <Card><CardTitle action={badge("rss")}>{t("rss")}</CardTitle><Sources kind="rss" /><FeedForm kind="rss" /></Card>
      <Card><CardTitle action={badge("google_calendar")}>{t("calendars")}</CardTitle><Sources kind="ics" /><FeedForm kind="ics" /></Card>
      <Card><CardTitle action={badge("csv")}>{t("csv")}</CardTitle><p className="text-sm text-muted">{t("csv_text")}</p><TextLink href="/settings/data">{t("open_data")}</TextLink></Card>
      <Card><CardTitle action={badge("email")}>{t("email")}</CardTitle><p className="text-sm text-muted">{t(state("email") === "connected" ? "email_on" : "email_off")}</p></Card>
      <section><h2 className="mb-1 font-display text-2xl">{t("later")}</h2><p className="mb-3 text-sm text-muted">{t("later_text")}</p><ul className="grid sm:grid-cols-2 sm:gap-x-8">{later.map((x) => <li key={x.key} className="flex min-h-12 items-center justify-between gap-3 border-b border-line text-sm"><span>{t(`i_${x.key}` as never)}</span><span className="text-xs text-muted">{t(`st_${x.state}` as never)}</span></li>)}</ul><p className="mt-4 text-sm text-muted">{t("manual")} <TextLink href="/track">{t("go_track")}</TextLink></p></section>
    </div>
  );
}

export function Sources({ kind }: { kind?: string }) {
  const t = useTranslations("integrations");
  const c = useTranslations("common");
  const dates = useDates();
  const { data } = useApi<Subscription[]>("/integrations/subscriptions");
  const again = useSend((id: string) => ({ path: `/integrations/subscriptions/${id}/refresh` }));
  const off = useSend((id: string) => ({ path: `/integrations/subscriptions/${id}`, method: "DELETE" }));
  const rows = data?.filter((x) => !kind || x.kind === kind) ?? [];
  if (!rows.length) return null;
  return <ul className="mb-5 divide-y divide-line border-b border-line">{rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 py-2 text-sm"><span className="min-w-40 flex-1"><span className="font-medium">{x.name}</span><span className="block text-xs text-muted">{x.last_error ? <TestProblem code={x.last_error} /> : x.last_ok_at ? t("updated", { when: dates.ago(x.last_ok_at) }) : ""}</span></span><Button size="sm" variant="ghost" busy={again.isPending && again.variables === x.id} onClick={() => again.mutate(x.id)}>{t("refresh")}</Button><Button size="sm" variant="ghost" onClick={() => off.mutate(x.id)}>{c("remove")}</Button></li>)}</ul>;
}

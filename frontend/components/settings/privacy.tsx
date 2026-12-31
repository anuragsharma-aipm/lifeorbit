"use client";

import Link from "next/link";
import { useState } from "react";
import { useFormatter, useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { useDates } from "@/lib/use-names";
import { Avatar } from "../avatar";
import { Memory } from "../memory";
import { TextLink } from "../shared";
import { Badge, Button, Card, CardTitle, Dialog, Field, Input, Loading, Notice, Select, Switch } from "../ui";
import { useAiSettings } from "./ai-providers";
import { usePatchProfile } from "./general";
import { Sources } from "./integrations";

interface Privacy { stored: { key: string; count: number }[]; agents: { id: string; name: string; avatar: string; status: string; scopes: string[] }[]; memories: { id: string; agent: string; content: string; created_at: string }[]; shared: { destination: string; provider: string; calls: number; last: string; categories: string[] }[]; weather: boolean; sources: { id: string }[] }

function AgentAccess({ rows }: { rows: Privacy["agents"] }) {
  const t = useTranslations("privacy");
  const s = useTranslations("scopes");
  const revoke = useSend<{ id: string; scopes: string[] }>((v) => ({ path: `/agents/${v.id}/revoke`, body: { scopes: v.scopes } }), { done: t("revoked") });
  if (!rows.length) return <p className="text-sm text-muted">{t("no_agents")}</p>;
  return <ul className="divide-y divide-line">{rows.map((a) => <li key={a.id} className="py-4 first:pt-0"><div className="flex items-center gap-3"><Avatar name={a.avatar} size={34} /><Link href={`/team/${a.id}`} className="flex-1 font-semibold hover:text-primary">{a.name}</Link>{a.scopes.length > 0 && <Button size="sm" variant="ghost" onClick={() => revoke.mutate({ id: a.id, scopes: a.scopes })}>{t("revoke_all")}</Button>}</div>
    <div className="mt-2 flex flex-wrap gap-2">{a.scopes.length ? a.scopes.map((k) => <button key={k} onClick={() => revoke.mutate({ id: a.id, scopes: [k] })} aria-label={t("revoke_named", { what: s(k as never), agent: a.name })} className="min-h-9 rounded-full border border-line px-3 text-xs hover:border-danger hover:text-danger">{s(k as never)} ×</button>) : <span className="text-sm text-muted">{t("no_access")}</span>}</div></li>)}</ul>;
}

export function AgentPermissions() {
  const t = useTranslations("privacy");
  const { data } = useApi<Privacy>("/data/privacy");
  return data ? <div className="space-y-5"><Card><AgentAccess rows={data.agents} /></Card><Notice>{t("agents_never")}</Notice></div> : <Loading />;
}

const KEEP = ["agent_runs", "notifications", "ai_usage", "journal", "audit"] as const;
export function PrivacyCentre({ profile }: { profile: Profile }) {
  const t = useTranslations("privacy");
  const s = useTranslations("scopes");
  const a = useTranslations("aiset");
  const f = useFormatter();
  const dates = useDates();
  const { data } = useApi<Privacy>("/data/privacy");
  const { data: log } = useApi<{ id: string; action: string; detail: Record<string, unknown>; at: string }[]>("/data/audit");
  const { data: ai, save } = useAiSettings();
  const patch = usePatchProfile();
  if (!data || !ai) return <Loading />;
  return (
    <div className="space-y-6">
      <Card><CardTitle>{t("stored")}</CardTitle><ul className="grid grid-cols-2 gap-x-6 text-sm sm:grid-cols-3">{data.stored.map((x) => <li key={x.key} className="flex justify-between border-b border-line py-2"><span>{t(`st_${x.key}` as never)}</span><span className="font-semibold">{f.number(x.count)}</span></li>)}</ul><p className="mt-3 text-sm text-muted">{t("stored_text")}</p></Card>
      <Card><CardTitle>{t("shared")}</CardTitle>{data.shared.length ? <ul className="space-y-3">{data.shared.map((x) => <li key={x.destination} className="text-sm"><p className="font-semibold">{x.provider} <span className="font-normal text-muted">({x.destination})</span></p><p className="text-muted">{t("shared_line", { n: x.calls, when: dates.ago(x.last) })} {f.list(x.categories.map((k) => (s.has(k as never) ? s(k as never) : a.has(`cat_${k}` as never) ? a(`cat_${k}` as never) : k)))}</p></li>)}</ul> : <p className="text-sm text-muted">{t("shared_none")}</p>}{data.weather && <p className="mt-3 text-sm text-muted">{t("weather")}</p>}
        <div className="mt-3 border-t border-line pt-2"><Switch label={a("local_only")} hint={a("local_only_hint")} checked={ai.local_only} onChange={(local_only) => save.mutate({ local_only })} /><Switch label={a("journal")} hint={a("journal_hint")} checked={ai.journal_external} onChange={(journal_external) => save.mutate({ journal_external })} /></div><p className="mt-2 text-sm text-muted">{t("no_training")}</p></Card>
      <Card><CardTitle>{t("agents")}</CardTitle><AgentAccess rows={data.agents} /></Card>
      <Card><CardTitle>{t("memories")}</CardTitle>{data.memories.length ? <ul className="space-y-3">{data.memories.map((m) => <li key={m.id}><p className="mb-1 text-xs text-muted">{m.agent} · {dates.day(m.created_at)}</p><ul><Memory m={m} /></ul></li>)}</ul> : <p className="text-sm text-muted">{t("no_memories")}</p>}</Card>
      {data.sources.length > 0 && <Card><CardTitle>{t("sources")}</CardTitle><Sources /></Card>}
      <Card><CardTitle>{t("retention")}</CardTitle><p className="mb-3 text-sm text-muted">{t("retention_text")}</p><div className="grid gap-4 sm:grid-cols-2">{KEEP.map((k) => <Field key={k} label={t(`r_${k}`)}>{(p) => <Select {...p} value={String(profile.retention?.[k] ?? 0)} onChange={(e) => patch.mutate({ retention: { [k]: Number(e.target.value) } })}>{[0, 30, 90, 365, 730].map((d) => <option key={d} value={d}>{d ? t("after_days", { n: d }) : t("never")}</option>)}</Select>}</Field>)}</div></Card>
      <Card><CardTitle>{t("audit")}</CardTitle><ul className="max-h-72 divide-y divide-line overflow-y-auto text-sm" tabIndex={0}>{log?.map((x) => <li key={x.id} className="flex justify-between gap-4 py-2"><span>{t.has(`a_${x.action}` as never) ? t(`a_${x.action}` as never) : x.action}{typeof x.detail?.name === "string" ? `: ${x.detail.name}` : ""}</span><span className="shrink-0 text-xs text-muted">{dates.moment(x.at)}</span></li>)}</ul></Card>
      <Card><CardTitle>{t("leave")}</CardTitle><p className="mb-3 text-sm text-muted">{t("leave_text")}</p><TextLink href="/settings/data">{t("export_first")}</TextLink><div className="mt-3 flex flex-wrap gap-2"><Danger what="erase" /><Danger what="account" /></div></Card>
      <p className="text-xs text-muted">{t("legal")} <Badge>{t("not_reviewed")}</Badge></p>
    </div>
  );
}

function Danger({ what }: { what: "erase" | "account" }) {
  const t = useTranslations("privacy");
  const c = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const go = useSend(() => ({ path: what === "erase" ? "/data/erase" : "/auth/delete-account", body: { password } }), { keep: true, onSuccess: () => { location.href = what === "erase" ? "/welcome" : "/login"; } });
  return (
    <><Button variant="danger" onClick={() => setOpen(true)}>{t(`${what}_button`)}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t(`${what}_title`)} description={t(`${what}_text`)}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}><Field label={c("password")}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field><Button type="submit" variant="danger" busy={go.isPending}>{t(`${what}_button`)}</Button></form></Dialog></>
  );
}

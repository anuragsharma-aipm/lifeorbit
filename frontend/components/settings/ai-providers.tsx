"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { useApi, useSend } from "@/lib/api";
import type { AiSettings, Provider } from "@/lib/types";
import { num, useDates } from "@/lib/use-names";
import { ProviderForm, TestProblem } from "../provider-form";
import { Badge, Button, Card, CardTitle, Confirm, Dialog, Field, Input, Loading, Notice, Select, Switch } from "../ui";

interface Use { at: string; provider: string; destination: string; local: boolean; model: string; purpose: string; agent: string | null; categories: string[]; tokens_in: number; tokens_out: number; cost: number | null; ok: boolean }
export const saveable = (s: AiSettings) => ({ default_provider: s.default_provider, fallback_provider: s.fallback_provider, routes: s.routes, local_only: s.local_only, journal_external: s.journal_external, daily_limit: s.daily_limit, monthly_limit: s.monthly_limit });
export function useAiSettings() {
  const c = useTranslations("common");
  const { data } = useApi<AiSettings>("/ai/settings");
  const save = useSend<Partial<AiSettings>>((x) => ({ path: "/ai/settings", method: "PUT", body: { ...saveable(data!), ...x } }), { done: c("saved") });
  return { data, save };
}

export function AiProviders() {
  const t = useTranslations("aiset");
  const a = useTranslations("ai");
  const c = useTranslations("common");
  const dates = useDates();
  const { data: s, save } = useAiSettings();
  const { data: rows } = useApi<Provider[]>("/ai/providers");
  const { data: usage } = useApi<Use[]>("/ai/usage");
  const [form, setForm] = useState<Provider | "new" | null>(null);
  const remove = useSend((id: string) => ({ path: `/ai/providers/${id}`, method: "DELETE" }));
  if (!s || !rows) return <Loading />;
  const pick = (id: string, value: string | null, none: string, on: (v: string | null) => void, not?: string | null) => <Select id={id} value={value ?? ""} onChange={(e) => on(e.target.value || null)}><option value="">{none}</option>{rows.filter((r) => r.id !== not).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>;
  return (
    <div className="space-y-6">
      {!rows.length && <Notice>{t("none")}</Notice>}
      {rows.map((r) => (
        <Card key={r.id}><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-semibold">{r.name} {s.default_provider === r.id && <Badge tone="primary">{t("default")}</Badge>} {r.local && <Badge tone="good">{t("local")}</Badge>}</h2><p className="text-sm break-all text-muted">{r.model || t("no_model")} · {r.base_url.replace(/^https?:\/\//, "")}</p>
          <p className="mt-1 text-xs text-muted">{r.last_test ? r.last_test.ok ? t("tested", { when: dates.ago(r.last_test.at) }) : <TestProblem code={r.last_test.code ?? ""} /> : t("never_tested")}</p></div>
          <div className="flex gap-1"><Button size="sm" variant="soft" onClick={() => setForm(r)}>{c("edit")}</Button><Confirm trigger={<Button size="sm" variant="ghost">{c("remove")}</Button>} title={t("remove_title", { name: r.name })} text={t("remove_text")} action={c("remove")} onConfirm={() => remove.mutate(r.id)} /></div></div></Card>))}
      <Button onClick={() => setForm("new")}>{t("add")}</Button><Notice tone="gold">{a("fees")}</Notice>
      {rows.length > 0 && (
        <Card><CardTitle>{t("choose")}</CardTitle>
          <div className="grid gap-4 sm:grid-cols-2"><Field label={t("default_provider")}>{(p) => pick(p.id, s.default_provider, c("none"), (v) => save.mutate({ default_provider: v }))}</Field><Field label={t("fallback")} hint={t("fallback_hint")}>{(p) => pick(p.id, s.fallback_provider, t("no_fallback"), (v) => save.mutate({ fallback_provider: v }), s.default_provider)}</Field></div>
          <h3 className="mt-6 text-sm font-semibold">{t("routes")}</h3><p className="mb-3 text-xs text-muted">{t("routes_hint")}</p>
          <div className="space-y-3">{s.purposes.map((k) => <Route key={`${k}${s.routes[k]?.provider_id}${s.routes[k]?.model}`} k={k} s={s} rows={rows} onSave={(routes) => save.mutate({ routes })} />)}</div></Card>)}
      <Card><CardTitle>{t("limits")}</CardTitle><Limits key={`${s.daily_limit}${s.monthly_limit}`} s={s} onSave={(x) => save.mutate(x)} /></Card>
      <Card><CardTitle>{t("privacy")}</CardTitle><Switch label={t("local_only")} hint={t("local_only_hint")} checked={s.local_only} onChange={(local_only) => save.mutate({ local_only })} /><Switch label={t("journal")} hint={t("journal_hint")} checked={s.journal_external} onChange={(journal_external) => save.mutate({ journal_external })} /></Card>
      <Card><CardTitle>{t("usage")}</CardTitle><p className="text-sm">{t("spend", { today: s.usage.today.toFixed(3), month: s.usage.month.toFixed(2) })}</p>
        {s.usage.providers.length > 0 && <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[26rem] text-sm"><thead className="text-muted"><tr>{["u_provider", "u_calls", "u_in", "u_out", "u_cost"].map((k) => <th key={k} scope="col" className="py-1.5 pe-3 text-start font-medium">{t(k as never)}</th>)}</tr></thead><tbody>{s.usage.providers.map((x) => <tr key={x.provider} className="border-t border-line"><th scope="row" className="py-1.5 text-start font-medium">{x.provider}</th><td>{x.calls}</td><td>{x.tokens_in}</td><td>{x.tokens_out}</td><td>${x.cost.toFixed(3)}{x.unpriced ? ` · ${t("unpriced", { n: x.unpriced })}` : ""}</td></tr>)}</tbody></table></div>}
        {!!usage?.length && <details className="mt-3"><summary className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{t("every_call")}</summary><UsageList rows={usage} /></details>}</Card>
      <Dialog open={!!form} onClose={() => setForm(null)} title={form === "new" ? t("add") : form ? form.name : ""} wide>{form && <ProviderForm key={form === "new" ? "new" : form.id} provider={form === "new" ? undefined : form} onSaved={() => setForm(null)} />}</Dialog>
    </div>
  );
}

export function UsageList({ rows }: { rows: Use[] }) {
  const t = useTranslations("aiset");
  const s = useTranslations("scopes");
  const dates = useDates();
  return <ul className="mt-2 max-h-80 divide-y divide-line overflow-y-auto text-xs" tabIndex={0}>{rows.map((x, i) => <li key={i} className="py-2"><span className="font-semibold">{dates.moment(x.at)}</span> · {x.provider} ({x.model}) · {x.agent ?? t(`pu_${x.purpose}` as never)}{!x.ok && ` · ${t("failed")}`}<span className="block text-muted">{t("sent_to", { where: x.destination })} {x.categories.map((k) => (s.has(k as never) ? s(k as never) : t.has(`cat_${k}` as never) ? t(`cat_${k}` as never) : k)).join(", ")}</span></li>)}</ul>;
}

function Route({ k, s, rows, onSave }: { k: string; s: AiSettings; rows: Provider[]; onSave: (r: AiSettings["routes"]) => void }) {
  const t = useTranslations("aiset");
  const r = s.routes[k];
  const [model, setModel] = useState(r?.model ?? "");
  const put = (provider_id: string, m: string) => { const next = { ...s.routes }; if (provider_id) next[k] = { provider_id, model: m }; else delete next[k]; onSave(next); };
  return <div className="grid items-end gap-2 sm:grid-cols-[1fr_1fr]"><Field label={t(`pu_${k}` as never)}>{(p) => <Select {...p} value={r?.provider_id ?? ""} onChange={(e) => put(e.target.value, "")}><option value="">{t("use_default")}</option>{rows.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>{r && <Input aria-label={t("model_for", { what: t(`pu_${k}` as never) })} maxLength={200} placeholder={rows.find((x) => x.id === r.provider_id)?.model} value={model} onChange={(e) => setModel(e.target.value)} onBlur={() => model !== r.model && put(r.provider_id, model.trim())} />}</div>;
}
function Limits({ s, onSave }: { s: AiSettings; onSave: (x: Partial<AiSettings>) => void }) {
  const t = useTranslations("aiset");
  const c = useTranslations("common");
  const [d, setD] = useState(s.daily_limit?.toString() ?? "");
  const [m, setM] = useState(s.monthly_limit?.toString() ?? "");
  return <form onSubmit={(e) => { e.preventDefault(); onSave({ daily_limit: num(d), monthly_limit: num(m) }); }}><div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"><Field label={t("daily")}>{(p) => <Input {...p} type="number" min={0} step="any" value={d} onChange={(e) => setD(e.target.value)} />}</Field><Field label={t("monthly")}>{(p) => <Input {...p} type="number" min={0} step="any" value={m} onChange={(e) => setM(e.target.value)} />}</Field><Button type="submit" variant="soft">{c("save")}</Button></div><p className="mt-2 text-xs text-muted">{t("limits_hint")}</p></form>;
}

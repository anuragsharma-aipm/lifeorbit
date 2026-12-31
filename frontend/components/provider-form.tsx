"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "use-intl";
import { api, useApi, useErrorText, useSend } from "@/lib/api";
import type { Provider, ProviderType } from "@/lib/types";
import { num } from "@/lib/use-names";
import { Badge, Button, Field, Input, Loading, Notice, Select } from "./ui";

interface Model { id: string; name: string; context: number | null; price_in: number | null; price_out: number | null }

/** Connects a provider in two steps: the key and address, and then the model and a test. */
export function ProviderForm({ provider, onSaved }: { provider?: Provider; onSaved: () => void }) {
  const t = useTranslations("ai");
  const { data: types } = useApi<ProviderType[]>("/ai/types");
  const [row, setRow] = useState(provider);
  const [f, setF] = useState({ type: provider?.type ?? "anthropic", name: provider?.name ?? "", base_url: provider?.base_url ?? "", api_key: "" });
  const type = types?.find((x) => x.type === f.type);
  const save = useSend<void, Provider>(() => (row
    ? { path: `/ai/providers/${row.id}`, method: "PATCH", body: { name: f.name, base_url: f.base_url, ...(f.api_key ? { api_key: f.api_key } : {}) } }
    : { path: "/ai/providers", body: { ...f, api_key: f.api_key || null, model: type?.example_model ?? "" } }), { onSuccess: (r) => { setRow(r); setF({ ...f, api_key: "", base_url: r.base_url, name: r.name }); } });
  if (!types) return <Loading />;
  return (
    <div className="space-y-5">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        {!row && <Field label={t("provider")}>{(p) => (
          <Select {...p} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, base_url: "", name: "" })}>
            <optgroup label={t("cloud")}>{types.filter((x) => !x.local).map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}</optgroup>
            <optgroup label={t("local")}>{types.filter((x) => x.local).map((x) => <option key={x.type} value={x.type}>{x.label}</option>)}</optgroup>
          </Select>)}</Field>}
        {type?.url_editable && <Field label={t("address")} hint={type.url_hint ? t("address_hint", { url: type.url_hint }) : undefined}>{(p) => <Input {...p} inputMode="url" required={!type.base_url} placeholder={type.base_url || type.url_hint} value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} />}</Field>}
        {(type?.needs_key || f.type === "custom" || row?.has_key) && <Field label={t("key")} hint={<>{t("key_hint")} {type?.key_url && <a className="inline-flex items-center gap-1 font-semibold text-primary underline" href={type.key_url} target="_blank" rel="noreferrer">{t("get_key")}<ExternalLink size={11} aria-hidden /></a>}</>}>{(p) => <Input {...p} type="password" autoComplete="off" required={type?.needs_key && !row?.has_key} placeholder={row?.has_key ? t("key_saved") : ""} value={f.api_key} onChange={(e) => setF({ ...f, api_key: e.target.value })} />}</Field>}
        {!type?.local && !row && <Notice tone="gold">{t("fees")}</Notice>}
        <Button type="submit" className="w-full" variant={row ? "soft" : "primary"} busy={save.isPending}>{row ? t("save_connection") : t("connect")}</Button>
      </form>
      {row && <ModelStep key={row.id} row={row} type={type} onRow={setRow} onSaved={onSaved} />}
    </div>
  );
}

function ModelStep({ row, type, onRow, onSaved }: { row: Provider; type?: ProviderType; onRow: (p: Provider) => void; onSaved: () => void }) {
  const t = useTranslations("ai");
  const c = useTranslations("common");
  const text = useErrorText();
  const [f, setF] = useState({ model: row.model, temperature: row.temperature?.toString() ?? "", max: String(row.max_output_tokens), price_in: row.price_in?.toString() ?? "", price_out: row.price_out?.toString() ?? "" });
  const [models, setModels] = useState<Model[] | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState("");
  const load = async () => {
    setBusy("list"); setProblem("");
    try { setModels(await api<Model[]>(`/ai/providers/${row.id}/models`)); } catch (e) { setProblem(text(e)); }
    setBusy("");
  };
  const save = () => api<Provider>(`/ai/providers/${row.id}`, { method: "PATCH", body: { model: f.model.trim(), temperature: num(f.temperature), max_output_tokens: Number(f.max) || 4000, price_in: num(f.price_in), price_out: num(f.price_out) } });
  const run = async (test: boolean) => {
    setBusy(test ? "test" : "save"); setProblem("");
    try {
      let next = await save();
      if (test) { next = await api<Provider>(`/ai/providers/${row.id}/test`, { method: "POST", body: {} }); setF((x) => ({ ...x, price_in: next.price_in?.toString() ?? x.price_in, price_out: next.price_out?.toString() ?? x.price_out })); }
      onRow(next);
      if (!test) onSaved();
    } catch (e) { setProblem(text(e)); }
    setBusy("");
  };
  const pick = (id: string) => { const m = models?.find((x) => x.id === id); setF({ ...f, model: id, price_in: m?.price_in?.toString() ?? f.price_in, price_out: m?.price_out?.toString() ?? f.price_out }); };
  const caps = Object.entries(row.capabilities ?? {}).filter(([k, v]) => k !== "context" && k !== "local" && v !== null);
  return (
    <div className="space-y-4 border-t border-line pt-5">
      <Field label={t("model")} hint={type?.example_model ? t("model_hint_example", { model: type.example_model }) : t("model_hint")}>{(p) => (
        <div className="flex gap-2"><Input {...p} list={`models-${row.id}`} value={f.model} onChange={(e) => pick(e.target.value)} /><Button variant="outline" busy={busy === "list"} onClick={load}>{t("list_models")}</Button></div>)}</Field>
      <datalist id={`models-${row.id}`}>{models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist>
      {models && <p className="text-xs text-muted" role="status">{t("models_found", { n: models.length })}</p>}
      <details>
        <summary className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{t("more_options")}</summary>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <Field label={t("price_in")} hint={t("price_hint")}>{(p) => <Input {...p} type="number" step="any" min={0} value={f.price_in} onChange={(e) => setF({ ...f, price_in: e.target.value })} />}</Field>
          <Field label={t("price_out")}>{(p) => <Input {...p} type="number" step="any" min={0} value={f.price_out} onChange={(e) => setF({ ...f, price_out: e.target.value })} />}</Field>
          <Field label={t("max_output")}>{(p) => <Input {...p} type="number" min={256} max={64000} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} />}</Field>
          <Field label={t("temperature")} hint={t("temperature_hint")}>{(p) => <Input {...p} type="number" step="0.1" min={0} max={2} value={f.temperature} onChange={(e) => setF({ ...f, temperature: e.target.value })} />}</Field>
        </div>
      </details>
      {problem && <Notice tone="gold"><span role="alert">{problem}</span></Notice>}
      {row.last_test && !problem && (
        <Notice tone={row.last_test.ok ? "good" : "gold"}>
          <p role="status">{row.last_test.ok ? t("test_ok", { model: row.last_test.model || row.model }) : <TestProblem code={row.last_test.code ?? "unexpected"} />}</p>
          {!row.last_test.ok && row.last_test.detail && <details className="mt-1 text-xs"><summary>{t("technical")}</summary><p className="mt-1 break-words">{row.last_test.detail}</p></details>}
          {row.last_test.ok && <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">{t("capabilities")}: {caps.length ? caps.map(([k, v]) => <Badge key={k}>{t.has(`cap_${k}` as never) ? t(`cap_${k}` as never) : k}{v === false ? ` · ${c("no")}` : ""}</Badge>) : t("not_reported")}{row.capabilities?.context ? <Badge>{t("context", { n: Number(row.capabilities.context) })}</Badge> : null}</p>}
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="soft" busy={busy === "test"} disabled={!f.model.trim()} onClick={() => run(true)}>{t("test")}</Button>
        <Button busy={busy === "save"} onClick={() => run(false)}>{t("done")}</Button>
      </div>
      <p className="text-xs text-muted">{t("test_note")}</p>
    </div>
  );
}

export function TestProblem({ code }: { code: string }) {
  const e = useTranslations("errors");
  return <>{e.has(code as never) ? e(code as never) : e("unexpected")}</>;
}

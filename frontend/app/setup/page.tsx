"use client";

import { Check, CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { AccountForm, browserZone } from "@/components/account-form";
import { Entry } from "@/components/entry";
import { ProviderForm } from "@/components/provider-form";
import { useApp } from "@/components/providers";
import { FeedForm, WeatherForm } from "@/components/source-forms";
import { Button, Card, Chips, cn, Failed, Field, Input, LinkButton, Notice, Switch } from "@/components/ui";
import { modernZone, ZoneSelect } from "@/components/zone-select";
import { api, useApi, useErrorText, useSend } from "@/lib/api";
import { LOCALES } from "@/lib/i18n";
import type { AiSettings, Status } from "@/lib/types";

const STEPS = ["language", "admin", "ai", "extras", "privacy"] as const;

export default function Setup() {
  const t = useTranslations("setup");
  const c = useTranslations("common");
  const auth = useTranslations("auth");
  const text = useErrorText();
  const { locale, setLocale } = useApp();
  const { data: status, error, refetch } = useApi<Status & { database: boolean }>("/status");
  const [step, setStep] = useState(0);
  const [zone, setZone] = useState(() => modernZone(browserZone()));
  const [backup, setBackup] = useState({ enabled: true, keep: 7 });
  const [localOnly, setLocalOnly] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  const finish = useSend(() => ({ path: "/profile", method: "PATCH", body: { backup } }), { keep: true, onSuccess: () => { location.href = "/welcome"; } });
  useEffect(() => { if (step) head.current?.focus(); }, [step]);
  const next = () => setStep((s) => s + 1);

  const end = async () => {
    if (localOnly) {
      const now = await api<AiSettings>("/ai/settings");
      await api("/ai/settings", { method: "PUT", body: { default_provider: now.default_provider, fallback_provider: now.fallback_provider, routes: now.routes, journal_external: now.journal_external, daily_limit: now.daily_limit, monthly_limit: now.monthly_limit, local_only: true } });
    }
    finish.mutate();
  };

  if (status && !status.needs_setup && step === 0) return <Entry><h1 className="font-display text-3xl">{t("done_already")}</h1><LinkButton className="mt-6" href="/login">{auth("sign_in")}</LinkButton></Entry>;
  const row = (label: string, ok: boolean, note?: string) => (
    <li className="flex items-start gap-3 py-2 text-sm">
      {ok ? <Check size={18} className="mt-0.5 shrink-0 text-good" aria-hidden /> : <CircleAlert size={18} className="mt-0.5 shrink-0 text-gold" aria-hidden />}
      <span className="flex-1 font-medium">{label}</span><span className="max-w-60 text-end text-muted">{ok ? t("ok") : note}</span>
    </li>
  );
  return (
    <Entry>
      <h1 className="font-display text-4xl">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("intro")}</p>
      <ol className="mt-6 flex gap-1.5" aria-hidden>{STEPS.map((s, i) => <li key={s} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-line")} />)}</ol>
      {error && <div className="mt-6"><Failed text={text(error)} retry={() => refetch()} /></div>}
      <Card className="mt-6 p-6">
        <p className="text-xs font-semibold text-muted">{c("step", { a: step + 1, b: STEPS.length })}</p>
        <h2 ref={head} tabIndex={-1} className="mt-1 mb-5 font-display text-2xl outline-none">{t(`s_${STEPS[step]}`)}</h2>
        {step === 0 && (
          <div className="space-y-5">
            <Chips label={t("s_language")} value={locale} onChange={(v) => setLocale(v)} options={LOCALES.map((l) => ({ value: l.code, label: l.name }))} />
            <Field label={t("timezone")} hint={t("timezone_hint")}>{(p) => <ZoneSelect id={p.id} value={zone} onChange={setZone} />}</Field>
            <div><h3 className="text-sm font-semibold">{t("checks")}</h3>
              <ul className="mt-1 divide-y divide-line">{row(t("c_api"), !!status)}{row(t("c_db"), !!status?.database)}{row(t("c_worker"), !!status?.worker, t("not_yet"))}</ul></div>
            <Button size="lg" className="w-full" disabled={!status} onClick={next}>{c("next")}</Button>
          </div>
        )}
        {step === 1 && <div className="space-y-5"><p className="text-sm text-muted">{t("admin_text")}</p><AccountForm action={auth("create")} zone={zone} askCode={status?.setup_code} onDone={next} /></div>}
        {step === 2 && <div className="space-y-5"><p className="text-sm text-muted">{t("ai_text")}</p><ProviderForm onSaved={next} /><Button variant="ghost" className="w-full" onClick={next}>{t("ai_skip")}</Button></div>}
        {step === 3 && <div className="space-y-6"><p className="text-sm text-muted">{t("extras_text")}</p><WeatherForm /><FeedForm kind="rss" /><Button size="lg" className="w-full" onClick={next}>{c("next")}</Button></div>}
        {step === 4 && (
          <div className="space-y-4">
            <Switch label={t("backups_on")} hint={t("backups_hint")} checked={backup.enabled} onChange={(enabled) => setBackup({ ...backup, enabled })} />
            {backup.enabled && <Field label={t("keep")}>{(p) => <Input {...p} type="number" min={1} max={60} value={backup.keep} onChange={(e) => setBackup({ ...backup, keep: Math.max(1, Number(e.target.value)) })} />}</Field>}
            <Switch label={t("local_only")} hint={t("local_only_hint")} checked={localOnly} onChange={setLocalOnly} />
            <Notice tone="primary">{t("journal_private")}</Notice>
            <Button size="lg" className="w-full" busy={finish.isPending} onClick={end}>{t("finish")}</Button>
          </div>
        )}
      </Card>
    </Entry>
  );
}

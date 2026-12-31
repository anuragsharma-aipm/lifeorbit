"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { AccountForm } from "@/components/account-form";
import { Entry } from "@/components/entry";
import { Button, Card, Failed, Field, Input, LinkButton } from "@/components/ui";
import { useApi, useErrorText, useSend } from "@/lib/api";
import type { Status } from "@/lib/types";

export default function Login() {
  const t = useTranslations("auth");
  const c = useTranslations("common");
  const text = useErrorText();
  const router = useRouter();
  const { data: status, error, refetch } = useApi<Status>("/status");
  const [mode, setMode] = useState<"in" | "new">("in");
  const [f, setF] = useState({ email: "", password: "", code: "" });
  const [needsCode, setNeedsCode] = useState(false);
  const go = () => { location.href = "/today"; };
  const signIn = useSend<void, { ok: boolean; needs_code?: boolean }>(() => ({ path: "/auth/login", body: { email: f.email, password: f.password, code: f.code || undefined } }), {
    keep: true, onSuccess: (r) => (r.needs_code ? setNeedsCode(true) : go()),
  });
  useEffect(() => { if (status?.needs_setup) router.replace("/setup"); }, [status, router]);

  return (
    <Entry>
      <h1 className="font-display text-4xl leading-tight">{mode === "in" ? t("welcome") : t("create")}</h1>
      <p className="mt-2 text-lg text-muted">{t("tagline")}</p>
      {error && <div className="mt-6"><Failed text={text(error)} retry={() => refetch()} /></div>}
      <Card className="mt-7 p-6">
        {mode === "new" ? <AccountForm action={t("create")} onDone={go} /> : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); signIn.mutate(); }}>
            <Field label={c("email")}>{(p) => <Input {...p} type="email" required autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
            <Field label={c("password")}>{(p) => <Input {...p} type="password" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />}</Field>
            {needsCode && <Field label={t("code")} hint={t("code_hint")}>{(p) => <Input {...p} required autoFocus autoComplete="one-time-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />}</Field>}
            <Button type="submit" size="lg" className="w-full" busy={signIn.isPending}>{t("sign_in")}</Button>
            <p className="text-xs text-muted">{t("forgot")}</p>
          </form>
        )}
      </Card>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {status?.registration_open && <Button variant="ghost" onClick={() => setMode(mode === "in" ? "new" : "in")}>{mode === "in" ? `${t("new_here")} ${t("create")}` : `${t("have_account")} ${t("sign_in")}`}</Button>}
        {status?.demo_enabled && <LinkButton variant="ghost" href="/demo">{t("try_demo")}</LinkButton>}
      </div>
      <p className="mt-8 text-sm text-muted">{t("promise")}</p>
    </Entry>
  );
}

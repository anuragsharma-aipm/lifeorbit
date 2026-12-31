"use client";

import { useState } from "react";
import { useTranslations } from "use-intl";
import { useSend } from "@/lib/api";
import { useApp } from "./providers";
import { Button, Field, Input } from "./ui";

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function AccountForm({ action, zone, askCode, onDone }: { action: string; zone?: string; askCode?: boolean; onDone: () => void }) {
  const t = useTranslations("auth");
  const c = useTranslations("common");
  const s = useTranslations("setup");
  const { locale } = useApp();
  const [f, setF] = useState({ name: "", email: "", password: "", setup_code: "" });
  const send = useSend(() => ({ path: "/auth/register", body: { ...f, locale, timezone: zone ?? browserZone() } }), { onSuccess: onDone, keep: true });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      {askCode && <Field label={s("code")} hint={s("code_hint")}>{(p) => <Input {...p} type="password" required autoComplete="off" value={f.setup_code} onChange={(e) => setF({ ...f, setup_code: e.target.value })} />}</Field>}
      <Field label={t("your_name")}>{(p) => <Input {...p} autoComplete="given-name" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
      <Field label={c("email")}>{(p) => <Input {...p} type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
      <Field label={c("password")} hint={t("password_hint")}>{(p) => <Input {...p} type="password" required autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />}</Field>
      <Button type="submit" size="lg" className="w-full" busy={send.isPending}>{action}</Button>
    </form>
  );
}

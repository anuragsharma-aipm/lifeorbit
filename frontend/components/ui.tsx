"use client";

import { cva, type VariantProps } from "class-variance-authority";
import clsx, { type ClassValue } from "clsx";
import { X } from "lucide-react";
import Link from "next/link";
import { AlertDialog, Dialog as D, DropdownMenu as M, Switch as S, Tabs as T } from "radix-ui";
import { type ComponentProps, type ReactNode, useId } from "react";
import { twMerge } from "tailwind-merge";
import { useTranslations } from "use-intl";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none text-center",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-ink hover:opacity-90",
        soft: "bg-primary-soft text-primary hover:opacity-85",
        outline: "border border-line bg-surface hover:bg-sunken",
        ghost: "hover:bg-sunken text-muted hover:text-ink",
        danger: "bg-danger-soft text-danger hover:opacity-85",
      },
      size: { md: "min-h-11 px-4 py-2", sm: "min-h-9 px-3 py-1 max-md:min-h-11", icon: "size-11 md:size-9 shrink-0", lg: "min-h-12 px-6 text-base" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);
type ButtonStyle = VariantProps<typeof button>;

export function Button({ className, variant, size, busy, type = "button", ...p }: ComponentProps<"button"> & ButtonStyle & { busy?: boolean }) {
  return <button type={type} className={cn(button({ variant, size }), className)} aria-busy={busy || undefined} {...p} disabled={p.disabled || busy} />;
}
export function LinkButton({ className, variant, size, ...p }: ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={cn(button({ variant, size }), className)} {...p} />;
}
/** An icon needs a name, so `label` is required. */
export function IconButton({ label, children, ...p }: ComponentProps<"button"> & ButtonStyle & { label: string }) {
  return <Button size="icon" variant="ghost" aria-label={label} title={label} {...p}>{children}</Button>;
}

export function Card({ className, ...p }: ComponentProps<"section">) {
  return <section className={cn("rounded-2xl border border-line bg-surface p-5 shadow-card min-w-0", className)} {...p} />;
}
export function CardTitle({ children, action, className, as: H = "h2" }: { children: ReactNode; action?: ReactNode; className?: string; as?: "h2" | "h3" }) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-3", className)}>
      <H className="text-[0.95rem] font-semibold">{children}</H>
      {action}
    </div>
  );
}
export function PageHeader({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl min-w-0">
        <h1 className="font-display text-3xl leading-tight md:text-[2.5rem]">{title}</h1>
        {intro && <p className="mt-2 text-muted">{intro}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

const control = "w-full rounded-xl border border-line bg-surface px-3 py-2 text-base md:text-sm min-h-11 placeholder:text-muted/80 disabled:opacity-60";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cn(control, className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea rows={3} className={cn(control, "leading-relaxed", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cn(control, className)} {...p} />;

type Control = { id: string; "aria-describedby"?: string };
export function Field({ label, hint, className, children }: { label: string; hint?: ReactNode; className?: string; children: (p: Control) => ReactNode }) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children({ id, "aria-describedby": hint ? `${id}-h` : undefined })}
      {hint && <p id={`${id}-h`} className="mt-1.5 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-semibold">{label}</label>
        {hint && <p id={`${id}-h`} className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      <S.Root id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} aria-describedby={hint ? `${id}-h` : undefined}
        className="relative h-7 w-12 shrink-0 rounded-full border border-muted/60 bg-sunken transition-colors data-[state=checked]:border-primary data-[state=checked]:bg-primary disabled:opacity-50">
        <S.Thumb className="block size-5 translate-x-1 rounded-full bg-muted transition-transform data-[state=checked]:translate-x-6 data-[state=checked]:bg-primary-ink rtl:-translate-x-1 rtl:data-[state=checked]:-translate-x-6" />
      </S.Root>
    </div>
  );
}

/** Toggle buttons for choosing one or several short options. */
export function Chips<V extends string | number>({ options, value, onChange, label, multiple }: {
  options: { value: V; label: ReactNode; name?: string }[]; value: V | V[] | null; onChange: (v: V) => void; label: string; multiple?: boolean;
}) {
  const on = (v: V) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={on(o.value)} aria-label={o.name} onClick={() => onChange(o.value)} data-multiple={multiple || undefined}
          className={cn("min-h-11 rounded-full border px-4 text-sm font-medium transition-colors md:min-h-10",
            on(o.value) ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface hover:bg-sunken")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min = 1, max = 10, onChange, text, className }: { label: string; value: number | null; min?: number; max?: number; onChange: (v: number) => void; text?: string; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <div className="flex justify-between text-sm">
        <label htmlFor={id} className="font-medium">{label}</label>
        <output htmlFor={id} className="font-semibold">{text ?? value ?? "–"}</output>
      </div>
      <input id={id} type="range" min={min} max={max} value={value ?? Math.round((min + max) / 2)} onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => value === null && onChange(Number(e.currentTarget.value))}
        className={cn("mt-1 h-8 w-full accent-(--primary)", value === null && "opacity-50")} />
    </div>
  );
}

export function Badge({ tone = "plain", className, ...p }: ComponentProps<"span"> & { tone?: "plain" | "good" | "gold" | "primary" | "danger" }) {
  const tones = { plain: "bg-sunken text-muted", good: "bg-good-soft text-good", gold: "bg-gold-soft text-gold", primary: "bg-primary-soft text-primary", danger: "bg-danger-soft text-danger" };
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)} {...p} />;
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col items-start gap-3 text-sm text-muted"><p>{children}</p>{action}</div>;
}
export function Loading({ className }: { className?: string }) {
  const t = useTranslations("common");
  return <div role="status" className={cn("flex min-h-24 items-center justify-center text-sm text-muted", className)}>{t("loading")}</div>;
}
export function Notice({ tone = "plain", children, className }: { tone?: "plain" | "gold" | "danger" | "good" | "primary"; children: ReactNode; className?: string }) {
  const tones = { plain: "bg-sunken", gold: "bg-gold-soft", danger: "bg-danger-soft", good: "bg-good-soft", primary: "bg-primary-soft" };
  return <div className={cn("rounded-xl px-4 py-3 text-sm", tones[tone], className)}>{children}</div>;
}
/** A failed request says so, and offers another try. */
export function Failed({ text, retry }: { text: string; retry?: () => void }) {
  const t = useTranslations("common");
  return <Notice tone="gold" className="flex flex-wrap items-center justify-between gap-3"><span role="alert">{text}</span>{retry && <Button size="sm" variant="outline" onClick={retry}>{t("retry")}</Button>}</Notice>;
}

export function Bar({ percent, label }: { percent: number | null; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent ?? undefined} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-sunken">
      <div className="h-full rounded-full bg-(--s1) transition-[width] duration-500" style={{ width: `${percent ?? 0}%` }} />
    </div>
  );
}
export function Ring({ percent, size = 64, label, children }: { percent: number | null; size?: number; label: string; children?: ReactNode }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={label} className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunken)" strokeWidth={6} />
        {percent !== null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--s1)" strokeWidth={6} strokeLinecap="round" strokeDasharray={`${(c * percent) / 100} ${c}`} className="transition-[stroke-dasharray] duration-500" />}
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-semibold">{children}</span>
    </div>
  );
}

export function Dialog({ open, onClose, title, description, children, wide }: { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  const t = useTranslations("common");
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-[#0b1220]/50" />
        <D.Content aria-describedby={description ? undefined : ""} className={cn("fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-3xl bg-surface p-5 pb-8 text-ink md:inset-auto md:top-1/2 md:left-1/2 md:w-[calc(100%-2rem)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl md:p-7", wide ? "md:max-w-3xl" : "md:max-w-lg")}>
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <D.Title className="font-display text-2xl">{title}</D.Title>
              {description && <D.Description className="mt-1 text-sm text-muted">{description}</D.Description>}
            </div>
            <D.Close asChild><IconButton label={t("close")}><X size={18} /></IconButton></D.Close>
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

/** Asks before something that cannot be undone. */
export function Confirm({ trigger, title, text, action, onConfirm }: { trigger: ReactNode; title: string; text: string; action: string; onConfirm: () => void }) {
  const t = useTranslations("common");
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-[#0b1220]/50" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-surface p-6 text-ink">
          <AlertDialog.Title className="font-display text-xl">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm text-muted">{text}</AlertDialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild><Button variant="outline">{t("cancel")}</Button></AlertDialog.Cancel>
            <AlertDialog.Action asChild><Button variant="danger" onClick={onConfirm}>{action}</Button></AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal><M.Content align="end" sideOffset={6} className="z-50 min-w-48 rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-xl">{children}</M.Content></M.Portal>
    </M.Root>
  );
}
export const MenuItem = ({ className, ...p }: ComponentProps<typeof M.Item>) => (
  <M.Item className={cn("flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm font-medium outline-none data-[highlighted]:bg-sunken md:min-h-9", className)} {...p} />
);

export function Tabs({ value, onChange, tabs, children }: { value: string; onChange: (v: string) => void; tabs: { value: string; label: string }[]; children?: ReactNode }) {
  return (
    <T.Root value={value} onValueChange={onChange}>
      <T.List className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((x) => (
          <T.Trigger key={x.value} value={x.value} className="min-h-11 shrink-0 border-b-2 border-transparent px-3 text-sm font-semibold text-muted data-[state=active]:border-primary data-[state=active]:text-ink">{x.label}</T.Trigger>
        ))}
      </T.List>
      {children}
    </T.Root>
  );
}
export const TabPanel = T.Content;

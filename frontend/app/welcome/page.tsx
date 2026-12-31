"use client";

import Link from "next/link";
import { Compass, SlidersHorizontal, Timer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "use-intl";
import { ProfileFields, useProfileForm } from "@/components/profile-fields";
import { Entry } from "@/components/entry";
import { useProfileSync } from "@/components/providers";
import { TemplatePicker } from "@/components/template-picker";
import { Button, cn, Loading, Slider, Textarea } from "@/components/ui";
import { Wheel } from "@/components/wheel";
import { useApi, useErrorText, useSend } from "@/lib/api";
import { useDimensionName, useOrbit, useProfile } from "@/lib/use-names";
import type { Orbit, Profile } from "@/lib/types";

const CHANGES = ["purpose", "discipline", "health", "career", "relationships", "money", "learn", "peace", "balance", "command", "unsure"] as const;
const MODES = [{ key: "quick", icon: Timer }, { key: "guided", icon: Compass }, { key: "advanced", icon: SlidersHorizontal }] as const;
type Mode = (typeof MODES)[number]["key"];
/** The life areas that matter most for each wish, so a quick start can begin with those. */
const FOCUS: Record<string, string[]> = {
  purpose: ["spirituality", "career"], discipline: ["discipline"], health: ["physical", "mental"], career: ["career"], relationships: ["friendships", "family"],
  money: ["financial"], learn: ["learning"], peace: ["spirituality", "mental"], balance: ["family", "recreation"], command: ["career", "discipline"], unsure: [],
};

export default function Welcome() {
  const { data: profile, error } = useProfile();
  const { data: orbit } = useOrbit();
  const router = useRouter();
  useProfileSync(profile);
  useEffect(() => { if (error?.status === 401) router.replace("/login"); else if (profile?.onboarded) router.replace("/today"); }, [error, profile, router]);
  if (!profile || !orbit || profile.onboarded) return <Loading className="min-h-dvh" />;
  return <Steps profile={profile} orbit={orbit} />;
}

function Steps({ profile, orbit }: { profile: Profile; orbit: Orbit }) {
  const t = useTranslations("onboarding");
  const c = useTranslations("common");
  const name = useDimensionName();
  const text = useErrorText();
  const [step, setStep] = useState<"why" | "how" | "about" | "rate" | "dash">("why");
  const [changes, setChanges] = useState<string[]>([]);
  const [words, setWords] = useState("");
  const [mode, setMode] = useState<Mode>("quick");
  const [template, setTemplate] = useState("balanced");
  const form = useProfileForm(profile);
  const [ratings, setRatings] = useState<Record<string, { rating: number | null; desired: number | null; weight: number }>>(() => {
    return Object.fromEntries(orbit.dimensions.map((d) => [d.id, { rating: d.rating, desired: d.desired, weight: d.weight }]));
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => { if (first.current) first.current = false; else { heading.current?.focus(); scrollTo(0, 0); } }, [step]);
  const { data: boards } = useApi<{ templates: Record<string, { type: string }[]> }>(step === "dash" ? "/dashboards" : null);

  const save = useSend(() => ({ path: "/profile/onboarding", body: {
    mode, changes, template,
    ratings: orbit.dimensions.map((d) => ({ dimension_id: d.id, ...ratings[d.id] })),
  } }), { keep: true, onSuccess: () => { location.href = changes.includes("unsure") || changes.includes("purpose") ? "/goals/direction" : mode === "advanced" ? "/settings/ai" : "/today"; } });
  const finish = async () => { await form.save({ wish: words.trim() }).then(() => save.mutate()).catch((e) => form.setProblem(text(e))); };

  const toggle = (k: string) => setChanges((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const focus = new Set(changes.flatMap((k) => FOCUS[k]));
  const areas = [...orbit.dimensions].sort((a, b) => Number(focus.has(b.key ?? "")) - Number(focus.has(a.key ?? "")));
  const rated = orbit.dimensions.map((d) => ({ ...d, ...ratings[d.id] }));
  const title = (s: string, hint?: string) => <><h1 ref={heading} tabIndex={-1} className="font-display text-3xl leading-tight outline-none md:text-[2.7rem]">{s}</h1>{hint && <p className="mt-3 max-w-2xl text-muted">{hint}</p>}</>;
  const last = mode === "advanced" ? "dash" : "rate";
  const done = changes.includes("unsure") || changes.includes("purpose") ? t("finish_direction") : t("finish");

  return (
    <Entry wide save>
      <div key={step} className="rise">
        {step === "why" && (
          <>
            {title(t("question"), t("question_hint"))}
            <div className="mt-8 flex flex-wrap gap-2.5" role="group" aria-label={t("question")}>
              {CHANGES.map((k) => <button key={k} type="button" aria-pressed={changes.includes(k)} onClick={() => toggle(k)} className={cn("min-h-12 rounded-full border px-5 text-start font-medium transition-colors", changes.includes(k) ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface hover:border-primary/50")}>{t(`c_${k}`)}</button>)}
            </div>
            <label className="mt-8 block max-w-2xl"><span className="text-sm font-semibold">{t("own_words")}</span><Textarea className="mt-1.5" rows={2} maxLength={1000} placeholder={t("own_words_placeholder")} value={words} onChange={(e) => setWords(e.target.value)} /></label>
            <Button size="lg" className="mt-7" disabled={!changes.length && !words.trim()} onClick={() => setStep("how")}>{c("next")}</Button>
            <p className="mt-6"><Link href="/settings/data" className="inline-flex min-h-9 items-center text-sm font-semibold text-primary">{t("have_export")}</Link></p>
          </>
        )}
        {step === "how" && (
          <>
            {title(t("how"))}
            <div className="mt-8 divide-y divide-line border-y border-line">
              {MODES.map((m) => (
                <button key={m.key} className="flex w-full items-start gap-5 py-6 text-start hover:text-primary" onClick={() => { setMode(m.key); setStep("about"); }}>
                  <m.icon className="mt-1 shrink-0 text-primary" size={26} aria-hidden />
                  <span><span className="font-display text-xl">{t(`m_${m.key}`)}</span><span className="ms-3 text-sm text-muted">{t(`m_${m.key}_time`)}</span><span className="mt-1 block text-sm text-muted">{t(`m_${m.key}_text`)}</span></span>
                </button>
              ))}
            </div>
            <Button variant="ghost" className="mt-5" onClick={() => setStep("why")}>{c("back")}</Button>
          </>
        )}
        {step === "about" && (
          <>
            {title(t("about_title"), t("about_hint"))}
            <div className="mt-8 max-w-2xl"><ProfileFields form={form} full={mode !== "quick"} /></div>
            <Nav back={() => setStep("how")} next={() => setStep("rate")} label={c("next")} />
          </>
        )}
        {step === "rate" && (
          <>
            {title(t("rate_title"), t("rate_hint"))}
            <div className="mt-8 grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_20rem]">
              <ul className="divide-y divide-line">
                {areas.map((d) => {
                  const r = ratings[d.id];
                  const set = (x: Partial<typeof r>) => setRatings({ ...ratings, [d.id]: { ...r, ...x } });
                  return (
                    <li key={d.id} className="py-4 first:pt-0">
                      <h2 className="font-semibold">{name(d)}</h2>
                      <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
                        <Slider label={t("now")} value={r.rating} onChange={(rating) => set({ rating, desired: r.desired ?? Math.min(10, rating + 2) })} />
                        <Slider label={t("wanted")} value={r.desired} onChange={(desired) => set({ desired })} />
                        {mode !== "quick" && <Slider className="sm:col-span-2" label={t("importance")} min={0} value={r.weight} onChange={(weight) => set({ weight })} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="sticky top-6 max-md:hidden" aria-hidden inert><Wheel dimensions={rated} index={null} onSelect={() => undefined} /></div>
            </div>
            {last === "rate" && changes.includes("unsure") && <p className="mt-6 text-sm text-muted">{t("then_unsure")}</p>}
            {form.problem && <p role="alert" className="mt-4 text-sm text-danger">{form.problem}</p>}
            <Nav back={() => setStep("about")} next={() => (last === "rate" ? finish() : setStep("dash"))} label={last === "rate" ? done : c("next")} busy={save.isPending} skip={last === "rate" ? undefined : () => setStep("dash")} />
          </>
        )}
        {step === "dash" && (
          <>
            {title(t("dash_title"), t("dash_hint"))}
            <div className="mt-8">{boards ? <TemplatePicker templates={boards.templates} value={template} onChange={setTemplate} /> : <Loading />}</div>
            {form.problem && <p role="alert" className="mt-4 text-sm text-danger">{form.problem}</p>}
            <Nav back={() => setStep("rate")} next={finish} label={done} busy={save.isPending} />
          </>
        )}
      </div>
    </Entry>
  );
}

function Nav({ back, next, label, busy, skip }: { back: () => void; next: () => void; label: string; busy?: boolean; skip?: () => void }) {
  const c = useTranslations("common");
  return <div className="mt-9 flex flex-wrap gap-2"><Button variant="outline" size="lg" onClick={back}>{c("back")}</Button><Button size="lg" busy={busy} onClick={next}>{label}</Button>{skip && <Button variant="ghost" size="lg" onClick={skip}>{c("skip")}</Button>}</div>;
}

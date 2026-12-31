"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Toaster } from "sonner";
import { IntlProvider } from "use-intl";
import { api, ApiError } from "@/lib/api";
import { asLocale, direction, loadMessages, type Locale, LOCALE_COOKIE, LOOK_COOKIE } from "@/lib/i18n";
import type { Profile } from "@/lib/types";

type Messages = Record<string, unknown>;
interface Look { theme: string; text: string; motion: string }
interface AppState { locale: Locale; setLocale: (l: Locale) => Promise<void>; setLook: (l: Partial<Look>) => void; setZone: (z: string) => void }
const Context = createContext<AppState | null>(null);
export const useApp = () => useContext(Context)!;

const remember = (name: string, value: string) => { document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`; };

function showLook(look: Look) {
  const dark = look.theme === "dark" || (look.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  Object.assign(document.documentElement.dataset, { theme: dark ? "dark" : "light", text: look.text, motion: look.motion });
}

export function Providers({ locale: first, messages: firstMessages, look: firstLook, children }: { locale: Locale; messages: Messages; look: Look; children: ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 20_000, retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) } },
  }));
  const [state, setState] = useState({ locale: first, messages: firstMessages });
  const [look, setLookState] = useState(firstLook);
  const [zone, setZone] = useState("UTC");

  const setLocale = useCallback(async (locale: Locale) => {
    const messages = await loadMessages(locale);
    remember(LOCALE_COOKIE, locale);
    document.documentElement.lang = locale;
    document.documentElement.dir = direction(locale);
    setState({ locale, messages });
  }, []);
  const setLook = useCallback((change: Partial<Look>) => setLookState((old) => ({ ...old, ...change })), []);

  useEffect(() => {
    remember(LOOK_COOKIE, `${look.theme}.${look.text}.${look.motion}`);
    showLook(look);
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => showLook(look);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [look]);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  const value = useMemo(() => ({ locale: state.locale, setLocale, setLook, setZone }), [state.locale, setLocale, setLook]);
  return (
    <Context.Provider value={value}>
      <IntlProvider locale={state.locale} messages={state.messages as never} timeZone={zone} now={undefined}
        onError={(e) => { if (process.env.NODE_ENV !== "production") console.error(e.message); }}>
        <QueryClientProvider client={client}>
          {children}
          <Toaster position="top-center" toastOptions={{ style: { background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line)" } }} />
        </QueryClientProvider>
      </IntlProvider>
    </Context.Provider>
  );
}

/** Applies the saved preferences of the person who is signed in. */
export function useProfileSync(profile: Profile | undefined) {
  const { locale, setLocale, setLook, setZone } = useApp();
  useEffect(() => {
    if (!profile) return;
    setZone(profile.timezone);
    setLook({ theme: profile.theme, text: profile.text_size, motion: profile.reduced_motion ? "reduced" : "auto" });
    if (asLocale(profile.locale) !== locale) void setLocale(asLocale(profile.locale));
    // Runs when the saved profile changes, and not when the language on screen does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);
}

export const signOut = async () => { await api("/auth/logout", { method: "POST", body: {} }).catch(() => undefined); location.href = "/login"; };

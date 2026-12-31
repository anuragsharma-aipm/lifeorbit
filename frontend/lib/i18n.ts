export const LOCALES = [
  { code: "en-GB", name: "English", short: "EN" },
  { code: "hi-IN", name: "हिन्दी", short: "हि" },
] as const;

export type Locale = (typeof LOCALES)[number]["code"];
export const DEFAULT_LOCALE: Locale = "en-GB";
export const LOCALE_COOKIE = "lo_locale";
export const LOOK_COOKIE = "lo_look";

const RTL = ["ar", "ur", "he", "fa"];
export const direction = (locale: string) => (RTL.includes(locale.slice(0, 2)) ? "rtl" : "ltr");

export function asLocale(value: string | undefined | null): Locale {
  return LOCALES.find((l) => l.code === value || l.code.slice(0, 2) === value?.slice(0, 2))?.code ?? DEFAULT_LOCALE;
}

// To add a language, add its messages file, a line in LOCALES, and a file in backend/app/locales.
export async function loadMessages(locale: Locale): Promise<Record<string, unknown>> {
  return (await import(`../messages/${locale}.json`)).default;
}

import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { asLocale, direction, loadMessages, LOCALE_COOKIE, LOOK_COOKIE } from "@/lib/i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LifeOrbit", template: "%s · LifeOrbit" },
  description: "Your Life. Your Goals. Your Intelligence.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1,
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f8f7f4" }, { media: "(prefers-color-scheme: dark)", color: "#0b1220" }],
};

// Runs before the first paint, so a dark theme never flashes white.
const early = `(function(){var d=document.documentElement.dataset;if(d.choice==="system")d.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"})()`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const head = await headers();
  const accept = head.get("accept-language");
  const nonce = head.get("x-nonce") ?? undefined;
  const locale = asLocale(jar.get(LOCALE_COOKIE)?.value ?? accept);
  const [theme = "system", text = "normal", motion = "auto"] = (jar.get(LOOK_COOKIE)?.value ?? "").split(".").filter(Boolean);
  const look = { theme: ["light", "dark"].includes(theme) ? theme : "system", text: text === "large" ? "large" : "normal", motion: motion === "reduced" ? "reduced" : "auto" };
  return (
    <html lang={locale} dir={direction(locale)} data-choice={look.theme} data-theme={look.theme === "system" ? "light" : look.theme} data-text={look.text} data-motion={look.motion} suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: early }} /></head>
      <body><Providers locale={locale} messages={await loadMessages(locale)} look={look}>{children}</Providers></body>
    </html>
  );
}

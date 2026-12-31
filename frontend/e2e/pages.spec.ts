import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES = ["/today", "/today/start", "/today/close", "/orbit", "/goals", "/goals/direction", "/habits", "/team", "/team/new", "/insights", "/journal", "/calendar", "/reviews", "/track", "/settings",
  ...["profile", "language", "appearance", "dashboard", "ai", "permissions", "integrations", "notifications", "privacy", "security", "data", "backups", "help"].map((s) => `/settings/${s}`)];
const VIEWS = [
  { name: "phone, Hindi", locale: "hi-IN", viewport: { width: 390, height: 844 }, colorScheme: "light" },
  { name: "tablet, English", locale: "en-GB", viewport: { width: 820, height: 1180 }, colorScheme: "light" },
  { name: "desktop, English, dark", locale: "en-GB", viewport: { width: 1280, height: 850 }, colorScheme: "dark" },
] as const;

for (const v of VIEWS) {
  test.describe(v.name, () => {
    test.use({ viewport: v.viewport, colorScheme: v.colorScheme });
    test("every page opens, fits and passes the accessibility rules", async ({ page }) => {
      test.setTimeout(180_000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`${page.url()}: ${e}`));
      page.on("console", (m) => m.type() === "error" && errors.push(`${page.url()}: ${m.text()}`));
      await page.request.post("/api/v1/demo", { headers: { "X-LifeOrbit": "1" }, data: { persona: "priya", locale: v.locale } });
      for (const path of PAGES) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("lang", v.locale);
        await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} is wider than the screen`).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.map((x) => `${path}: ${x.id} ${x.nodes[0].target}`)).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  });
}

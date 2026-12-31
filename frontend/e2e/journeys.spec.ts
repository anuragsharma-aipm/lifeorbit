import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { Outside } from "./outside";

export const EMAIL = "asha@example.org", PASSWORD = "river-lantern-42", STATE = "test-results/state.json";
const outside = new Outside();
const api = (page: Page, path: string) => page.evaluate(async (p) => (await fetch(`/api/v1${p}`)).json(), path);
const next = (page: Page) => page.getByRole("button", { name: "Continue", exact: true }).click();

test.describe.configure({ mode: "serial" });
let page: Page;
test.beforeAll(async ({ browser }) => { await outside.start(); page = await browser.newPage(); });
test.afterAll(async () => { await page.context().storageState({ path: STATE }); await page.close(); await outside.stop(); });

test("the first visit sets up the server, without AI", async () => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup/);
  await expect(page.getByText("Working")).toHaveCount(3);
  await next(page);
  await page.getByLabel("What should LifeOrbit call you").or(page.locator("input[autocomplete=given-name]")).first().fill("Asha");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: "Continue without AI" }).click();
  await next(page);
  await page.getByRole("button", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/welcome/);
});

test("onboarding works in Hindi and in English, and draws the life wheel", async () => {
  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("menuitem", { name: "हिन्दी" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi-IN");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("आप");
  await page.getByRole("button", { name: "भाषा" }).click();
  await page.getByRole("menuitem", { name: "English" }).click();
  await page.getByRole("button", { name: "Improve my health" }).click();
  await page.getByRole("button", { name: "Create a balanced life" }).click();
  await next(page);
  await page.getByRole("button", { name: /Quick start/ }).click();
  await next(page);
  const sliders = page.getByRole("slider", { name: /^Now/ });
  await expect(sliders.first()).toBeVisible();
  for (let i = 0; i < await sliders.count(); i++) await sliders.nth(i).fill(String(4 + (i % 4)));
  await page.getByRole("button", { name: "Open my LifeOrbit" }).click();
  await expect(page).toHaveURL(/\/today/);
  await page.goto("/orbit");
  await expect(page.getByRole("heading", { name: "My LifeOrbit" })).toBeVisible();
  expect((await api(page, "/life")).index).toBeGreaterThan(30);
});

test("someone without a goal finds a direction by answering questions", async () => {
  await page.goto("/goals");
  await page.getByRole("link", { name: "Find my direction" }).first().click();
  await page.getByRole("button", { name: "Begin with seven questions" }).click();
  const answers = ["Teaching children to read", "Long meetings", "Never opening a small library", "Mornings with books and neighbours", "My daughter and my mother", "Running ten reading evenings", "Ask the school about a room"];
  for (const a of answers) {
    await page.getByLabel("Your answer").fill(a);
    await next(page);
    if (a !== answers.at(-1)) await expect(page.getByLabel("Your answer")).toHaveValue("");
  }
  await page.getByRole("button", { name: "Show my first plan" }).click();
  await expect(page.getByText("Nothing is added until you approve")).toBeVisible();
  expect(await api(page, "/goals")).toHaveLength(0);
  await page.getByRole("button", { name: /^Approve/ }).click();
  await expect(page).toHaveURL(/\/goals$/);
  expect((await api(page, "/goals")).length).toBeGreaterThan(0);
});

test("a measured goal shows its progress and how it is worked out", async () => {
  await page.goto("/goals");
  await page.getByRole("button", { name: "Add a goal" }).click();
  await page.getByLabel("What do you want?").fill("Read 20 books");
  await page.getByRole("button", { name: "A number" }).click();
  await page.getByLabel("Starting from").fill("0");
  await page.getByLabel("Target", { exact: true }).fill("20");
  await page.getByLabel("Unit").fill("books");
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByRole("link", { name: /Read 20 books/ }).click();
  await page.getByLabel("New total").fill("5");
  await page.getByRole("button", { name: "Log progress" }).click();
  await expect(page.getByText("25%").first()).toBeVisible();
  await page.getByText("How is this worked out?").click();
  await expect(page.getByText("(5 − 0) ÷ (20 − 0)")).toBeVisible();
});

test("a day in LifeOrbit changes the insights", async () => {
  await page.goto("/habits");
  await page.getByRole("button", { name: "Add a habit" }).first().click();
  await page.getByLabel("What will you do?").fill("Walk after lunch");
  await page.getByLabel("The smallest version").fill("Step outside for two minutes");
  await page.getByRole("button", { name: "Save" }).click();
  const before = (await api(page, "/analytics/summary?period=month")).current;
  await page.goto("/today/start");
  await page.getByRole("button", { name: "Good", exact: true }).or(page.getByRole("radio", { name: "Good", exact: true })).first().click();
  await page.getByLabel("How many hours did you sleep?").fill("7.5");
  await page.getByLabel("What would make today meaningful?").fill("Being unhurried");
  await page.getByPlaceholder("Add a priority").fill("Call the school");
  await page.getByPlaceholder("Add a priority").press("Enter");
  await expect(page.getByText("Call the school")).toBeVisible();
  await page.getByRole("button", { name: "Begin the day" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.goto("/habits");
  await page.getByRole("button", { name: "Mark done" }).first().click();
  await expect(page.getByText("Done today").first()).toBeVisible();
  await page.goto("/today/close");
  for (const a of ["The walk", "", "", "Talking to my mother", "", "Write to the school"]) { if (a) await page.locator("#answer").fill(a); await page.getByRole("button", { name: a ? "Continue" : "Skip", exact: true }).click(); }
  await page.getByRole("button", { name: "Close the day" }).click();
  await expect(page.getByRole("heading", { name: "Today is complete." })).toBeVisible();
  await page.getByRole("button", { name: "Add to tomorrow" }).click();
  await expect(page.getByText("Added to tomorrow.")).toBeVisible();
  const after = (await api(page, "/analytics/summary?period=month")).current;
  expect(before.habits.completed).toBe(0);
  expect(after.habits).toMatchObject({ completed: 1, percent: 100 });
  expect(after.sleep).toBe(7.5);
  await page.goto("/insights");
  await expect(page.getByText("7.5 h").first()).toBeVisible();
});

test("the dashboard can be arranged with the keyboard, and stays that way", async () => {
  await page.goto("/today");
  await page.getByRole("button", { name: "Customise" }).click();
  const order = () => page.getByRole("button", { name: /^Drag / }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.slice(5)));
  const first = await order();
  await page.getByRole("button", { name: `Move ${first[1]} later` }).click();
  await page.getByRole("button", { name: `Hide ${first[3]}` }).click();
  const wanted = await order();
  expect(wanted).not.toEqual(first);
  await page.getByRole("button", { name: "Save layout" }).click();
  await expect(page.getByRole("button", { name: "Customise" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Customise" }).click();
  expect(await order()).toEqual(wanted);
});

async function connect(name: string) {
  await page.goto("/settings/ai");
  await page.getByRole("button", { name: "Add a provider" }).click();
  await page.getByLabel("Provider", { exact: true }).selectOption("custom");
  await page.getByLabel(/address/i).fill(outside.url(`/${name}`));
  await page.getByLabel("API key").fill(`secret-key-${name}`);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByLabel("Model", { exact: true }).fill(`model-of-${name}`);
  await page.getByRole("button", { name: /^Test/ }).click();
  await expect(page.getByRole("dialog").getByRole("status").filter({ hasText: `model-of-${name}` })).toBeVisible();
  await page.getByRole("button", { name: "Save and finish" }).click();
}

test("an agent made from a description runs on its schedule, with sources and with AI", async () => {
  test.setTimeout(240_000);
  await connect("first");
  await page.goto("/settings/integrations");
  await page.getByLabel(/News feed address/).fill(outside.url("/feed.xml"));
  await page.getByRole("button", { name: "Add", exact: true }).first().click();
  await expect(page.getByText("Orbit Times")).toBeVisible();

  await page.goto("/team/new");
  await page.getByRole("button", { name: "Start from blank" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Morning light");
  await next(page);
  await page.getByRole("switch", { name: /^News/ }).click();
  await page.getByRole("switch", { name: /^Goals/ }).click();
  await next(page);
  await page.getByRole("button", { name: "Every day" }).click();
  const at = new Date(Date.now() + 100_000);
  await page.getByLabel("Time", { exact: true }).fill(at.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }));
  await next(page);
  await next(page);
  await expect(page.getByText("send messages or share anything")).toBeVisible();
  await page.getByRole("button", { name: "Save and test" }).click();
  await page.getByRole("button", { name: "Run a test" }).click();
  await expect(page.getByText("Provider first says")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: /A calmer way to plan a week/ })).toHaveAttribute("href", "https://news.example.org/calmer-week");
  await page.getByRole("button", { name: "Activate" }).click();
  await expect(page).toHaveURL(/\/team\/[0-9a-f-]+/);
  const id = page.url().split("/").pop();
  await expect.poll(async () => (await api(page, `/agents/${id}`)).runs?.filter((r: { trigger: string; status: string }) => r.trigger === "schedule" && r.status === "done").length, { timeout: 170_000, intervals: [3000] }).toBe(1);

  // Only what was allowed is sent: no habits, no evening answers.
  const text = outside.sent.filter((x) => x.path.includes("completions")).at(-1)!.body;
  expect(text).toContain("Read 20 books");
  expect(text).not.toContain("Walk after lunch");
  expect(text).not.toContain("Talking to my mother");
  await page.goto("/settings/permissions");
  await page.getByRole("button", { name: /Stop Morning light reading Goals/ }).click();
  await expect(page.getByRole("button", { name: /Stop Morning light reading Goals/ })).toHaveCount(0);
});

test("changing the AI provider keeps everything", async () => {
  const goals = await api(page, "/goals");
  await connect("second");
  await page.getByLabel("Default provider").selectOption((await api(page, "/ai/providers"))[1].id);
  await expect.poll(async () => { const s = await api(page, "/ai/settings"), p = await api(page, "/ai/providers"); return s.default_provider === p[1].id; }).toBe(true);
  const [agent] = (await api(page, "/agents")).agents;
  await page.goto(`/team/${agent.id}`);
  await page.getByRole("button", { name: "Run now" }).click();
  await expect(page.getByText("Provider second says").first()).toBeVisible({ timeout: 30_000 });
  expect((await api(page, "/goals")).map((g: { id: string }) => g.id)).toEqual(goals.map((g: { id: string }) => g.id));
  expect(JSON.stringify(await api(page, "/ai/providers"))).not.toContain("secret-key");
});

test("a review can be written, planned from and exported", async () => {
  await page.goto("/reviews");
  await page.getByRole("button", { name: "This week" }).click();
  await expect(page.getByRole("heading", { name: "Weekly Life Review" })).toBeVisible();
  await page.getByLabel("Priority 1").fill("Visit the library");
  await page.getByRole("button", { name: "Add priorities to next week" }).click();
  await expect(page.getByText("Added to next week").first()).toBeVisible();
  const id = page.url().split("/").pop();
  for (const [kind, starts] of [["pdf", "%PDF"], ["md", "#"], ["json", "{"]]) {
    const r = await page.request.get(`/api/v1/reports/${id}/export/${kind}`);
    expect((await r.body()).toString("latin1").trimStart().startsWith(starts)).toBe(true);
  }
});

test("everything can be exported, erased and restored", async () => {
  await page.goto("/settings/data");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my information" }).click()]);
  const path = "test-results/export.json";
  await file.saveAs(path);
  const text = readFileSync(path, "utf8");
  expect(text).toContain("Read 20 books");
  expect(text).not.toContain("secret-key");
  await page.goto("/settings/privacy");
  await page.getByRole("button", { name: "Erase my records" }).click();
  await page.getByRole("dialog").getByLabel("Password").fill(PASSWORD);
  await page.getByRole("dialog").getByRole("button", { name: "Erase my records" }).click();
  await expect(page).toHaveURL(/\/welcome/);
  expect(await api(page, "/goals")).toHaveLength(0);
  await page.getByRole("link", { name: "I already have a LifeOrbit export" }).click();
  await page.locator('input[type=file][accept*="json"]').setInputFiles(path);
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(page.getByText("Restored", { exact: true })).toBeVisible();
  expect((await api(page, "/goals")).some((g: { title: string }) => g.title === "Read 20 books")).toBe(true);
});

test("a visitor who is not signed in sees nothing, and the demo is separate", async ({ browser }) => {
  const other = await browser.newPage();
  await other.goto("/goals");
  await expect(other).toHaveURL(/\/login/);
  expect((await other.request.get("/api/v1/goals")).status()).toBe(401);
  await other.goto("/demo");
  await other.getByRole("main").getByRole("button").first().click();
  await expect(other).toHaveURL(/\/today/);
  expect(JSON.stringify(await api(other, "/goals"))).not.toContain("Read 20 books");
  await other.close();
});

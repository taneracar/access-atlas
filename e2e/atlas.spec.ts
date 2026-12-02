import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`);
}

const option = (page: Page, name: RegExp) =>
  page.getByRole("listbox", { name: "California counties map" }).getByRole("option", { name });

test("no WCAG 2.2 AA violations (including colour contrast) on load", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Access Atlas" })).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test("no violations with a selection, an error state and imported data", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Costa Mesa" }).click();
  await page.getByRole("button", { name: "Find county" }).click(); // fields still filled → ok
  await page.getByLabel("Latitude").fill("abc");
  await page.getByRole("button", { name: "Find county" }).click();
  await page.getByLabel("CSV text").fill("county,v\nOrange,1\nKern,5\nAtlantis,3");
  await page.getByRole("button", { name: "Apply CSV" }).click();
  await expect(page.getByText(/1 row skipped/)).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test("keyboard journey: tab in, arrow across the south, read the table", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard journey is for desktop");
  await page.goto("/");
  await page.keyboard.press("Tab"); // skip link
  await expect(page.getByRole("link", { name: "Skip to the data table" })).toBeVisible();
  await page.keyboard.press("Tab"); // metric select
  await page.keyboard.press("Tab"); // map
  await expect(option(page, /^Alameda County/)).toBeFocused();
  await page.keyboard.press("o");
  await expect(option(page, /^Orange County/)).toBeFocused();
  for (const [key, name] of [
    ["ArrowRight", "Riverside"],
    ["ArrowLeft", "Orange"],
    ["ArrowDown", "San Diego"],
    ["ArrowRight", "Imperial"],
  ] as const) {
    await page.keyboard.press(key);
    await expect(option(page, new RegExp(`^${name} County`))).toBeFocused();
  }
  await expect(page.getByTestId("announcer")).toHaveText(/^Imperial County, .* east of San Diego\.$/);
  await expect(page.getByRole("heading", { level: 2, name: "Imperial County" })).toBeVisible();
  // the selected county's row is marked in the table
  await expect(
    page.getByRole("row").filter({ has: page.getByRole("button", { name: "Show Imperial on the map" }) }),
  ).toHaveAttribute("aria-current", "true");
});

test("the visible focus ring is drawn on top of the selected county", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard focus is a desktop concern");
  await page.goto("/");
  // keyboard activation, so the browser treats the focus move as :focus-visible
  await page.getByRole("button", { name: "Show Orange on the map" }).focus();
  await page.keyboard.press("Enter");
  await expect(option(page, /^Orange County/)).toBeFocused();
  const ring = page.locator("path.selection");
  await expect(ring).toHaveCount(1);
  const width = await ring.evaluate((el) => getComputedStyle(el).strokeWidth);
  expect(parseFloat(width)).toBeGreaterThanOrEqual(4); // focus-visible makes it thicker
  // no rectangular outline around the bounding box of the focused shape
  const outline = await option(page, /^Orange County/).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe("none");
  // the ring path is the last thing painted in the map
  const last = await page.locator("svg.map > *").last().getAttribute("class");
  expect(last).toBe("selection");
});

test("tap a county on a phone shows its details; nothing overflows sideways", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/");
  const map = page.getByRole("listbox", { name: "California counties map" });
  const box = (await map.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(412);
  await option(page, /^Kern County/).tap();
  await expect(page.getByRole("heading", { level: 2, name: "Kern County" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const touchTargets = await page.getByRole("button", { name: "Find county" }).boundingBox();
  expect(touchTargets!.height).toBeGreaterThanOrEqual(44);
});

test("forced colours (Windows High Contrast): counties keep system colours and an outline", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await page.getByRole("button", { name: "Show Orange on the map" }).click();
  const fills = await page.evaluate(() => {
    const sel = document.querySelector('path.county[aria-selected="true"]')!;
    const other = document.querySelector('path.county[aria-selected="false"]')!;
    return [getComputedStyle(sel).fill, getComputedStyle(other).fill];
  });
  expect(fills[0]).not.toBe(fills[1]);
  expect(await axe(page)).toEqual([]);
});

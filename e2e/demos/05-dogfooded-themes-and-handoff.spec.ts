import { test, expect } from "@playwright/test";
import {
  demoClick,
  installDemoCursor,
  positionPanel,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "ThemeCAD dogfoods its own engine. Point-CAD's entire twelve-theme user interface is solved from a single ThemeCAD JavaScript module.",
  switcher:
    "Open the Theme menu in the header to switch the live application across Blueprint, Synthwave, Forest, and Terracotta.",
  handoff:
    "Open the Handoff panel to inspect the generated CSS custom properties, token table, and integration guide ready for your own app.",
  constraints:
    "Switch to the Constraints panel to see the exact contrast ratios and lightness steps keeping every single theme legible.",
  closing:
    "From 3D mechanical sketches to twelve-theme design systems, Point-CAD solves them all with one small constraint engine.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "05-dogfooded-themes-and-handoff",
    title: "Episode 5 — 12-Theme Dogfooding, Theme Switcher & Handoff",
    narrationLines: Object.values(NARRATION),
  });
});

test.beforeEach(({}, testInfo) => {
  ep?.demo.startSection(testInfo.title);
});

test.afterEach(async ({ page }, testInfo) => {
  const video = page.video();
  if (video) {
    rawVideoPath = await video.path();
  }
  passed = testInfo.status === "passed";
  ep?.demo.endSection(passed ? "passed" : "failed", testInfo.duration);
});

test.afterAll(async () => {
  await ep?.stopAll(passed, rawVideoPath);
});

test("Episode 5: Dogfooded 12-theme palette, live UI switcher, and Handoff export", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 5",
    title: "12-Theme Dogfooding & Handoff",
    subtitle:
      "Inspect Point-CAD's own 12-theme palette, switch live UI themes, and export production tokens.",
    commands: ["ui-theme.themecad.js", "12 Live Themes", "Handoff CSS & Tokens"],
  });

  await page.goto(`${appUrl}/index.html?src=./ui-theme.themecad.js`);
  await expect(page.locator("header h1")).toHaveText("Theme CAD");
  const cad = page.locator("point-cad");
  const windowBar = cad.locator('[aria-label="Tool windows"]');
  await expect(cad.locator(".pc-theme-tabs button").first()).toBeVisible();

  await windowBar.getByRole("button", { name: "Script", exact: true }).click();
  await positionPanel(page, "preview", 16, 56);
  await positionPanel(page, "swatches", 1020, 56);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "dogfooded-ui-theme",
    "Point-CAD's own 12-theme ui-theme.themecad.js loaded in ThemeCAD.",
  );

  const themeMenuSummary = page.locator("#theme-menu summary");
  const selectUiTheme = async (themeId: string) => {
    await demoClick(page, themeMenuSummary, paced, 300);
    const opt = page.locator(
      `#theme-menu .theme-option[data-theme-id="${themeId}"]`,
    );
    await demoClick(page, opt, paced, 450);
  };

  await narrator.speakDuring(page, NARRATION.switcher, async () => {
    await selectUiTheme("blueprint");
    await selectUiTheme("synthwave");
    await selectUiTheme("forest");
    await selectUiTheme("terracotta");
  });
  await demo.capture(
    page,
    "live-theme-terracotta",
    "Application UI switched live to the solved Terracotta theme.",
  );

  // Switch back to blueprint for a crisp dark look during handoff & outro
  await selectUiTheme("blueprint");

  await narrator.speakDuring(page, NARRATION.handoff, async () => {
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Preview", exact: true }),
      paced,
      300,
    );
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Handoff", exact: true }),
      paced,
      450,
    );
    await positionPanel(page, "handoff", 16, 56);
  });
  await demo.capture(
    page,
    "handoff-panel-blueprint",
    "Handoff panel showing export options, CSS custom properties, and W3C Design Tokens.",
  );

  await narrator.speakDuring(page, NARRATION.constraints, async () => {
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Constraints", exact: true }),
      paced,
      450,
    );
    await positionPanel(page, "constraints", 16, 56);
  });
  await demo.capture(
    page,
    "constraints-panel",
    "Constraints panel verifying perceptual contrast and lightness rules across all themes.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

import { test, expect, type Locator, type Page } from "@playwright/test";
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
    "Scenarios define discrete states, but real mechanisms and themes move continuously between them. Point-CAD can adaptively refine a piecewise-linear path between scenarios until every segment stays within tolerance.",
  fourBarRefine:
    "Starting with the Four-Bar Linkage, open the Path window and click Refine path. The solver warm-starts midpoints and clusters keyframes where the coupler curve bends most.",
  fourBarScrub:
    "Once refined, scrubbing the slider evaluates any intermediate state in microseconds with zero solver overhead, keeping every rigid link length intact along the trajectory.",
  fourBarPlay:
    "Press Play to animate the linkage smoothly along its refined manifold, with colour-coded segments and keyframe knots drawn right in the viewport.",
  themeRefine:
    "The exact same engine works in perceptual OKLab colour space. Here in ThemeCAD, we open Path beside the live UI Preview and refine a transition across themes.",
  themeScrub:
    "Scrubbing the refined colour path morphs every CSS custom property continuously in real time while tracing each token's trajectory through the OKLab solid.",
  closing:
    "Adaptive path interpolation bridges discrete parametric scenarios and smooth, guaranteed-accurate motion across both geometry and colour.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "06-scenario-path-interpolation",
    title: "Episode 6 — Adaptive Parametric Scenario Path Interpolation",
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

async function scrubSlider(
  page: Page,
  slider: Locator,
  from: number,
  to: number,
  steps: number,
  stepDelayMs: number,
): Promise<void> {
  for (let i = 0; i <= steps; i++) {
    const val = from + ((to - from) * i) / steps;
    await slider.evaluate((el, v) => {
      const input = el as HTMLInputElement;
      input.value = String(v);
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    }, val);
    if (stepDelayMs > 0) {
      await page.waitForTimeout(stepDelayMs);
    }
  }
}

test("Episode 6: Adaptive parametric scenario path interpolation", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 6",
    title: "Adaptive Path Interpolation",
    subtitle:
      "Refine continuous paths between parametric scenarios until optimized states are linearly interpolable within tolerance.",
    commands: ["path stroke", "Refine path", "60 FPS Scrubber", "Theme Morph"],
  });

  // ---- Part 1: Four-Bar Linkage ----------------------------------------
  await page.goto(`${appUrl}/demo/index.html?sample=four-bar`);
  await expect(page.locator("#sample-title")).toHaveText("Four-Bar Linkage");

  const cad = page.locator("point-cad");
  const windowBar = cad.locator('[aria-label="Tool windows"]');
  const pathToggle = windowBar.getByRole("button", { name: "Path", exact: true });
  await expect(pathToggle).toBeVisible();

  await narrator.say(page, NARRATION.intro);

  // Open Path panel and position it neatly to the right
  await demoClick(page, pathToggle, paced, 300);
  await positionPanel(page, "path", 1040, 64);

  const refineBtn = cad.getByRole("button", { name: "Refine path", exact: true });
  const slider = cad.locator(".pc-path-slider");
  const stats = cad.locator(".pc-path-stats");
  const ticks = cad.locator(".pc-path-tick");
  const trajLines = cad.locator(".pc-path-line");

  await narrator.speakDuring(page, NARRATION.fourBarRefine, async () => {
    await demoClick(page, refineBtn, paced, 400);
    await expect(slider).toBeEnabled({ timeout: 15000 });
    await expect(stats).toContainText("keyframes");
  });

  const tickCount = await ticks.count();
  expect(tickCount).toBeGreaterThanOrEqual(4);
  const lineCount = await trajLines.count();
  expect(lineCount).toBeGreaterThan(0);

  await demo.capture(
    page,
    "01-four-bar-refined-path",
    "Four-Bar Linkage with adaptive refined trajectory, keyframe knots, and density bar.",
  );

  await narrator.speakDuring(page, NARRATION.fourBarScrub, async () => {
    await scrubSlider(page, slider, 0, 0.5, paced ? 24 : 6, paced ? 45 : 10);
  });
  await expect(cad.locator(".pc-path-readout")).toContainText("u = 0.5");
  await demo.capture(
    page,
    "02-four-bar-mid-scrub",
    "Four-Bar Linkage scrubbed to u = 0.500 along its linearly interpolable coupler trajectory.",
  );

  const playBtn = cad.getByRole("button", { name: "Play", exact: true });
  await narrator.speakDuring(page, NARRATION.fourBarPlay, async () => {
    await demoClick(page, playBtn, paced, 250);
    await page.waitForTimeout(paced ? 1400 : 250);
    const pauseBtn = cad.getByRole("button", { name: "Pause", exact: true });
    if ((await pauseBtn.count()) > 0) {
      await demoClick(page, pauseBtn, paced, 200);
    }
  });

  // ---- Part 2: ThemeCAD Continuous Theme Morphing ----------------------
  await page.goto(`${appUrl}/index.html`);
  await expect(page.locator("header h1")).toHaveText("Theme CAD");

  const tCad = page.locator("point-cad");
  const tWindowBar = tCad.locator('[aria-label="Tool windows"]');
  await expect(tCad.locator(".pc-theme-tabs button").first()).toBeVisible();

  // Close Script & Swatches so Preview (left), OKLab 3D (center), and Path (right) have room
  for (const name of ["Script", "Swatches"]) {
    const btn = tWindowBar.getByRole("button", { name, exact: true });
    if ((await btn.getAttribute("aria-pressed")) === "true") {
      await btn.click();
    }
  }
  await tWindowBar.getByRole("button", { name: "Path", exact: true }).click();
  await positionPanel(page, "preview", 16, 56);
  await positionPanel(page, "path", 1040, 56);

  // Set brisk refinement settings for the multi-theme OKLab model
  const tTolIn = tCad.locator(".pc-path-grid input").nth(0);
  const tDepthIn = tCad.locator(".pc-path-grid input").nth(2);
  const tMaxKfIn = tCad.locator(".pc-path-grid input").nth(3);
  await tTolIn.fill("0.08");
  await tDepthIn.fill("2");
  await tMaxKfIn.fill("24");

  const tRefineBtn = tCad.getByRole("button", { name: "Refine path", exact: true });
  const tSlider = tCad.locator(".pc-path-slider");
  const tStats = tCad.locator(".pc-path-stats");

  await narrator.speakDuring(page, NARRATION.themeRefine, async () => {
    await demoClick(page, tRefineBtn, paced, 350);
    await expect(tSlider).toBeEnabled({ timeout: 30000 });
    await expect(tStats).toContainText("keyframes");
  });

  await demo.capture(
    page,
    "03-themecad-refined-path",
    "ThemeCAD adaptive colour path refined across themes with trajectories in the 3D OKLab solid.",
  );

  await narrator.speakDuring(page, NARRATION.themeScrub, async () => {
    await scrubSlider(page, tSlider, 0, 0.35, paced ? 20 : 5, paced ? 50 : 10);
  });
  await demo.capture(
    page,
    "04-themecad-live-morph",
    "ThemeCAD live UI Preview morphing continuously at an intermediate parameter along the refined OKLab path.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

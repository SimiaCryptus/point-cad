import { test, expect, type Locator, type Page } from "@playwright/test";
import {
  demoClick,
  demoSelect,
  installDemoCursor,
  positionPanel,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  waitForSampleLoaded,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Scenarios define discrete states, but real mechanisms and themes move continuously between them. Point-CAD adaptively refines closed-loop cycles and full all-pairs state grids until every segment is linearly interpolable within tolerance.",
  fourBarCycle:
    "Starting with the Four-Bar Linkage, Cycle mode closes the loop by default — solving not only crank zero to sixty to one hundred twenty, but also the return transition back to start.",
  fourBarScrub:
    "Scrubbing the slider evaluates any point along the closed trajectory in microseconds, including the end-to-start return leg, while Play loops seamlessly with zero jump.",
  allPairsRefine:
    "Switching to All pairs mode solves every pairwise transition across all scenarios at once, turning the discrete scenarios into a complete, linearly mixable state grid.",
  allPairsMix:
    "Pick any two scenarios in the pair mixer to blend directly between them, or press Random walk to dynamically roam across valid edges of the state grid.",
  themeRefine:
    "The exact same closed-loop engine works in perceptual OKLab colour space. Here in ThemeCAD, we refine the dark to light to dark cycle beside the live UI Preview.",
  themeScrub:
    "Scrubbing the refined colour cycle morphs every CSS custom property continuously in real time while tracing each token's trajectory through the OKLab solid.",
  closing:
    "Closed-loop cycles, all-pairs linear mixing, and random-walk playback turn discrete parametric scenarios into a continuous, verified design space.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "06-scenario-path-interpolation",
    title: "Episode 6 — Closed-Loop Paths, All-Pairs Mixing & Random Walk",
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

test("Episode 6: Closed-loop paths, all-pairs linear mixing, and random walk", async ({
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
      "Closed-loop scenario cycles, all-pairs linear state mixing, and dynamic random-walk playback across valid state grids.",
    commands: ["Closed Loop", "All Pairs Grid", "Pair Mixer", "Random Walk"],
  });

  // ---- Part 1: Four-Bar Linkage (Default Closed-Loop Cycle) ------------
  await page.goto(`${appUrl}/demo/index.html?sample=four-bar`);
  const cad = page.locator("point-cad");
  await waitForSampleLoaded(page, "four-bar", "Four-Bar Linkage");

  const windowBar = cad.locator('[aria-label="Tool windows"]');
  const pathToggle = windowBar.getByRole("button", { name: "Path", exact: true });
  await expect(pathToggle).toBeVisible();

  await narrator.say(page, NARRATION.intro);

  // Close Script & Constraints so the viewport + Path panel are completely unobstructed
  for (const name of ["Script", "Constraints"]) {
    const btn = windowBar.getByRole("button", { name, exact: true });
    if ((await btn.getAttribute("aria-pressed")) === "true") {
      await btn.click();
    }
  }
  await demoClick(page, pathToggle, paced, 300);
  await positionPanel(page, "path", 1040, 64);

  // Closed loop should be checked by default
  const closedChk = cad.locator('.pc-path-form input[type="checkbox"]').first();
  await expect(closedChk).toBeChecked();

  const refineBtn = cad.getByRole("button", { name: "Refine path", exact: true });
  const slider = cad.locator(".pc-path-slider");
  const stats = cad.locator(".pc-path-stats");
  const ticks = cad.locator(".pc-path-tick");
  const trajLines = cad.locator(".pc-path-line");

  await narrator.speakDuring(page, NARRATION.fourBarCycle, async () => {
    await demoClick(page, refineBtn, paced, 400);
    await expect(slider).toBeEnabled({ timeout: 15000 });
    await expect(stats).toContainText("keyframes");
  });

  expect(await ticks.count()).toBeGreaterThanOrEqual(6);
  expect(await trajLines.count()).toBeGreaterThan(0);

  await demo.capture(
    page,
    "01-four-bar-closed-loop",
    "Four-Bar Linkage closed-loop cycle (crank0 -> crank60 -> crank120 -> crank0) with adaptive keyframes.",
  );

  // Scrub through forward and return legs, then play seamless closed loop
  await narrator.speakDuring(page, NARRATION.fourBarScrub, async () => {
    await scrubSlider(page, slider, 0, 0.85, paced ? 24 : 6, paced ? 40 : 10);
    const playBtn = cad.getByRole("button", { name: "Play", exact: true });
    await demoClick(page, playBtn, paced, 200);
    await page.waitForTimeout(paced ? 1100 : 220);
    const pauseBtn = cad.getByRole("button", { name: "Pause", exact: true });
    if ((await pauseBtn.count()) > 0) {
      await demoClick(page, pauseBtn, paced, 150);
    }
  });
  await demo.capture(
    page,
    "02-four-bar-return-leg",
    "Four-Bar Linkage animating seamlessly along the end-to-start return leg.",
  );

  // ---- Part 2: All-Pairs State Grid, Pair Mixer & Random Walk ----------
  const modeSel = cad.locator(".pc-path-form select").first();
  await narrator.speakDuring(page, NARRATION.allPairsRefine, async () => {
    await demoSelect(page, modeSel, "graph", paced, 300);
    const refinePairsBtn = cad.getByRole("button", {
      name: "Refine all pairs",
      exact: true,
    });
    await demoClick(page, refinePairsBtn, paced, 350);
    await expect(slider).toBeEnabled({ timeout: 15000 });
    await expect(stats).toContainText("3 pairs (3 valid)");
  });

  const fromSel = cad.locator('select[title="Source scenario state (t = 0)"]');
  const toSel = cad.locator('select[title="Target scenario state (t = 1)"]');
  await expect(fromSel).toBeVisible();
  await expect(toSel).toBeVisible();

  await narrator.speakDuring(page, NARRATION.allPairsMix, async () => {
    // Mix non-adjacent pair crank0 -> crank120 directly
    await demoSelect(page, fromSel, "crank0", paced, 200);
    await demoSelect(page, toSel, "crank120", paced, 250);
    await scrubSlider(page, slider, 0, 0.5, paced ? 16 : 5, paced ? 40 : 10);

    // Start dynamic Random Walk playback across the valid state grid
    const walkBtn = cad.getByRole("button", { name: "Random walk", exact: true });
    await demoClick(page, walkBtn, paced, 250);
    await page.waitForTimeout(paced ? 1400 : 300);
    const pauseWalkBtn = cad.getByRole("button", {
      name: "Pause walk",
      exact: true,
    });
    if ((await pauseWalkBtn.count()) > 0) {
      await demoClick(page, pauseWalkBtn, paced, 150);
    }
  });
  await demo.capture(
    page,
    "03-four-bar-state-grid-walk",
    "All-pairs state grid showing pairwise trajectories, direct pair mixer, and random-walk playback.",
  );

  // ---- Part 3: ThemeCAD Closed-Loop Transition -------------------------
  await page.goto(`${appUrl}/index.html?open=preview,swatches`);
  await expect(page.locator("header h1")).toHaveText("Theme CAD");

  const tCad = page.locator("point-cad");
  const tWindowBar = tCad.locator('[aria-label="Tool windows"]');
  await expect(
    tCad.locator('[data-window="swatches"] .pc-theme-tabs button').first(),
  ).toBeVisible();

  for (const name of ["Script", "Swatches"]) {
    const btn = tWindowBar.getByRole("button", { name, exact: true });
    if ((await btn.getAttribute("aria-pressed")) === "true") {
      await btn.click();
    }
  }
  await tWindowBar.getByRole("button", { name: "Path", exact: true }).click();
  await positionPanel(page, "preview", 16, 56);
  await positionPanel(page, "path", 1040, 56);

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
    await expect(tSlider).toBeEnabled({ timeout: 45000 });
    await expect(tStats).toContainText("keyframes");
  });

  await narrator.speakDuring(page, NARRATION.themeScrub, async () => {
    await scrubSlider(page, tSlider, 0, 0.35, paced ? 18 : 5, paced ? 45 : 10);
  });
  await demo.capture(
    page,
    "04-themecad-closed-loop-morph",
    "ThemeCAD live UI Preview morphing continuously along its closed dark -> light -> dark OKLab cycle.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

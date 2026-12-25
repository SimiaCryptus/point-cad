import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoOrbitViewport,
  installDemoCursor,
  positionPanel,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Because Point-CAD only needs points and measures, the exact same solver can design colour themes in perceptual OKLab space.",
  workspace:
    "Here is ThemeCAD. Every point in the 3D viewport is a colour token, shown live beside the Swatches board, UI Preview, and constraint script.",
  scenarios:
    "Click through the solved scenarios — light, dim, midnight, high contrast, and paper — all derived from shared brand hue and WCAG contrast floors.",
  solve:
    "Running Solve themes re-optimizes every scenario simultaneously and updates the emitted CSS custom properties immediately.",
  orbit:
    "Orbiting the OKLab colour solid reveals how lightness, chroma, and hue relationships hold across every token.",
  closing:
    "Instead of tweaking hex codes by hand, ThemeCAD solves accessible multi-theme palettes from intent.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "04-themecad-colour-solver",
    title: "Episode 4 — ThemeCAD: Colours as Points in OKLab Space",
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

test("Episode 4: ThemeCAD perceptual OKLab colour solver and scenarios", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 4",
    title: "ThemeCAD: Colours in OKLab",
    subtitle:
      "Solve accessible multi-theme colour palettes with the same constraint engine that powers Point-CAD.",
    commands: ["space oklab", "WCAG Contrast", "Multi-Theme", "Live Preview"],
  });

  await page.goto(`${appUrl}/index.html?open=preview,swatches`);
  await expect(page.locator("header h1")).toHaveText("Theme CAD");
  const cad = page.locator("point-cad");
  const windowBar = cad.locator('[aria-label="Tool windows"]');
  const swatchesTabs = cad.locator('[data-window="swatches"] .pc-theme-tabs');
  await expect(swatchesTabs.locator("button").first()).toBeVisible();

  // Arrange Preview on the left and Swatches on the right so the 3D OKLab solid stays clear
  await positionPanel(page, "preview", 16, 56);
  await positionPanel(page, "swatches", 1020, 56);

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "themecad-overview",
    "ThemeCAD workspace showing live UI Preview, 3D OKLab colour points, and Swatches.",
  );

  await narrator.say(page, NARRATION.workspace);

  await narrator.speakDuring(page, NARRATION.scenarios, async () => {
    for (const themeName of ["light", "dim", "midnight", "highContrast", "paper"]) {
      const btn = swatchesTabs.getByRole("button", { name: themeName, exact: true });
      if ((await btn.count()) > 0) {
        await demoClick(page, btn, paced, 450);
      }
    }
  });
  await demo.capture(
    page,
    "themecad-paper-scenario",
    "Swatches and live UI Preview updated to the solved Paper theme scenario.",
  );

  await narrator.speakDuring(page, NARRATION.solve, async () => {
    const darkBtn = swatchesTabs.getByRole("button", { name: "dark", exact: true });
    if ((await darkBtn.count()) > 0) {
      await demoClick(page, darkBtn, paced, 350);
    }
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Solve", exact: true }),
      paced,
      300,
    );
    await demoClick(
      page,
      cad.locator('[data-window="solve"]').getByRole("button", { name: "Solve all", exact: true }),
      paced,
      450,
    );
  });

  await narrator.speakDuring(page, NARRATION.orbit, async () => {
    await demoOrbitViewport(page, 150, -55, paced);
  });
  await demo.capture(
    page,
    "themecad-oklab-orbit",
    "Orbited 3D OKLab colour space with solved dark theme tokens.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

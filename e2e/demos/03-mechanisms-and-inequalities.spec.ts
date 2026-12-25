import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoOrbitViewport,
  demoSelect,
  installDemoCursor,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Point-CAD can solve one mechanism across multiple scenarios at once. Here is a Four-Bar Linkage solved at three crank angles.",
  scenarios:
    "Use the Scenario selector to step from zero degrees to sixty degrees and one hundred twenty degrees while every link length stays locked.",
  tripod:
    "Real designs also need bounds, not just equalities. Let's switch to the Camera Tripod sample.",
  inequality:
    "Its working height uses a first-class inequality constraint requiring at least 115 millimetres, alongside three symmetric legs.",
  mast:
    "The Guyed Radio Mast applies the same idea in reverse, capping its three equal guy wires with a maximum cable-length bound.",
  closing:
    "Multi-scenario solving and inequality bounds turn Point-CAD into a flexible sandbox for mechanisms and structures.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "03-mechanisms-and-inequalities",
    title: "Episode 3 — Multi-Scenario Mechanisms & Inequalities",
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

test("Episode 3: Multi-scenario mechanisms and inequality constraints", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 3",
    title: "Mechanisms & Inequalities",
    subtitle:
      "Step through multi-scenario kinematics and enforce first-class minimum and maximum bounds.",
    commands: ["Four-Bar Linkage", "Scenarios", "Camera Tripod (>=", "Guyed Mast (<="],
  });

  await page.goto(`${appUrl}/demo/index.html?sample=four-bar&open=document`);
  const cad = page.locator("point-cad");
  const docPanel = cad.locator('[data-window="document"]');
  const windowBar = cad.locator('[aria-label="Tool windows"]');
  await expect(page.locator("#sample-select")).toHaveValue("four-bar");
  await expect(docPanel.locator(".pc-doc-title")).toHaveText("Four-Bar Linkage");
  const scenarioSelect = docPanel.locator(".pc-doc-scenario-sel");
  await expect(scenarioSelect).toBeVisible();

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "01-four-bar-initial",
    "Four-Bar Linkage mechanism solved across multiple crank-angle scenarios.",
  );

  const scenarioValues = await scenarioSelect
    .locator("option")
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));

  await narrator.speakDuring(page, NARRATION.scenarios, async () => {
    for (const val of scenarioValues.slice(1)) {
      await demoSelect(page, scenarioSelect, val, paced, 650);
    }
  });
  await demo.capture(
    page,
    "02-four-bar-scenario-step",
    `Four-Bar Linkage stepped to scenario "${scenarioValues[scenarioValues.length - 1] ?? "next"}".`,
  );

  await narrator.speakDuring(page, NARRATION.tripod, async () => {
    await demoSelect(page, page.locator("#sample-select"), "tripod", paced, 450);
    await expect(page.locator("#sample-select")).toHaveValue("tripod");
    await expect(docPanel.locator(".pc-doc-title")).toHaveText("Camera Tripod");
  });

  await narrator.speakDuring(page, NARRATION.inequality, async () => {
    await demoOrbitViewport(page, 120, -45, paced);
  });
  await demo.capture(
    page,
    "03-camera-tripod-inequality",
    "Camera Tripod enforcing a minimum working-height inequality constraint (>= 115 mm).",
  );

  await narrator.speakDuring(page, NARRATION.mast, async () => {
    await demoSelect(page, page.locator("#sample-select"), "guyed-mast", paced, 450);
    await expect(page.locator("#sample-select")).toHaveValue("guyed-mast");
    await expect(docPanel.locator(".pc-doc-title")).toHaveText("Guyed Radio Mast");
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Solve", exact: true }),
      paced,
      300,
    );
    await demoClick(
      page,
      cad.locator('[data-window="solve"]').getByRole("button", { name: "Solve", exact: true }),
      paced,
      400,
    );
  });
  await demo.capture(
    page,
    "04-guyed-radio-mast",
    "Guyed Radio Mast stabilized by three equal guy wires with a maximum cable-length bound.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

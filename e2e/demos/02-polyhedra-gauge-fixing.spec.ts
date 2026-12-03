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
    "What happens when you constrain a 3D shape without pinning any vertex to the origin? Let's load the Regular Tetrahedron.",
  gauge:
    "Six equal-edge constraints define a tetrahedron, while rigid-body gauge fixing automatically centres it on the origin and aligns its principal axes.",
  octahedron:
    "Next, switch to the Regular Octahedron: six vertices, twelve equal edges, and a free diagonal variable.",
  variables:
    "Open the Variables and Points windows to see the solver discover the exact diagonal length of edge times the square root of two.",
  orbit:
    "Orbiting around the octahedron confirms a clean, symmetric 3D polyhedron with zero remaining error.",
  closing:
    "Rigid-body gauge fixing keeps unanchored 3D models tidy and reports true degrees of freedom without false slack.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "02-polyhedra-gauge-fixing",
    title: "Episode 2 — 3D Polyhedra & Rigid-Body Gauge Fixing",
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

test("Episode 2: 3D polyhedra solving and rigid-body gauge fixing", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 2",
    title: "3D Polyhedra & Gauge Fixing",
    subtitle:
      "Solve unanchored 3D polyhedra with automatic origin centering and principal-axis alignment.",
    commands: ["Tetrahedron", "Gauge Fixing", "Octahedron", "Free Variables"],
  });

  await page.goto(`${appUrl}/demo/index.html?sample=tetrahedron`);
  await expect(page.locator("#sample-title")).toHaveText("Regular Tetrahedron");
  await expect(page.locator("#log")).toContainText('loaded sample "Regular Tetrahedron"');

  const cad = page.locator("point-cad");
  const windowBar = cad.locator('[aria-label="Tool windows"]');
  const viewBar = cad.locator('[aria-label="View"]');

  await narrator.say(page, NARRATION.intro);
  await narrator.speakDuring(page, NARRATION.gauge, async () => {
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Solve", exact: true }),
      paced,
      400,
    );
    await demoClick(
      page,
      viewBar.getByRole("button", { name: "Center", exact: true }),
      paced,
      400,
    );
  });
  await demo.capture(
    page,
    "01-tetrahedron-gauge-fixed",
    "Regular Tetrahedron solved with automatic rigid-body gauge fixing.",
  );

  await narrator.speakDuring(page, NARRATION.octahedron, async () => {
    await demoSelect(page, page.locator("#sample-select"), "octahedron", paced, 450);
    await expect(page.locator("#sample-title")).toHaveText("Regular Octahedron");
  });

  await narrator.speakDuring(page, NARRATION.variables, async () => {
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Constraints", exact: true }),
      paced,
      300,
    );
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Script", exact: true }),
      paced,
      300,
    );
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Variables", exact: true }),
      paced,
      350,
    );
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Points", exact: true }),
      paced,
      350,
    );
  });
  await demo.capture(
    page,
    "02-octahedron-variables-points",
    "Regular Octahedron with Variables and Points panels showing the solved free diagonal.",
  );

  await narrator.speakDuring(page, NARRATION.orbit, async () => {
    await demoOrbitViewport(page, 180, -70, paced);
    await demoClick(
      page,
      viewBar.getByRole("button", { name: "Fit", exact: true }),
      paced,
      350,
    );
  });
  await demo.capture(
    page,
    "03-octahedron-orbited",
    "Orbited 3D view of the solved Regular Octahedron.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoOrbitViewport,
  installDemoCursor,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  waitForSampleLoaded,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Welcome to Point-CAD, a parametric 3D sketcher where you describe relationships and the solver finds every coordinate.",
  truss:
    "Here is the Roof Truss sample: locked beam lengths, a free pitch angle, and a parallel macro, shown alongside live Constraints and Script windows.",
  solvePanel:
    "Open the Solve window to inspect the least-squares residual, iteration count, and degrees-of-freedom breakdown.",
  views:
    "Switch between Front, Top, and Isometric projections, or toggle Orthographic view to inspect the geometry from every angle.",
  orbit:
    "You can also orbit freely in three dimensions and re-run Solve at any time to verify every constraint holds.",
  closing:
    "Every window stays in sync with the readable script, so you can design visually or in plain text.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "01-pointcad-workspace",
    title: "Episode 1 — 3D Parametric Sketching & Solver",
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

test("Episode 1: 3D parametric sketching, tool windows, and camera views", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 1",
    title: "3D Parametric Sketching & Solver",
    subtitle:
      "Describe shapes by relationships, inspect live constraints and DOF, and explore the 3D viewport.",
    commands: ["Roof Truss", "Constraints & Script", "Solve & DOF", "3D Views"],
  });

  await page.goto(`${appUrl}/demo/index.html?sample=truss&open=constraints,script`);
  const cad = page.locator("point-cad");
  await waitForSampleLoaded(page, "truss", "Roof Truss");

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "01-roof-truss-overview",
    "Point-CAD 3D workspace loaded with the Roof Truss sample, Constraints, and Script windows.",
  );

  await narrator.say(page, NARRATION.truss);

  const windowBar = cad.locator('[aria-label="Tool windows"]');
  const viewBar = cad.locator('[aria-label="View"]');

  await narrator.speakDuring(page, NARRATION.solvePanel, async () => {
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Script", exact: true }),
      paced,
      350,
    );
    await demoClick(
      page,
      windowBar.getByRole("button", { name: "Solve", exact: true }),
      paced,
      450,
    );
  });
  await demo.capture(
    page,
    "02-solve-dof-panel",
    "Solve window showing convergence status, residual norm, and degrees-of-freedom report.",
  );

  await narrator.speakDuring(page, NARRATION.views, async () => {
    await demoClick(
      page,
      viewBar.getByRole("button", { name: "Front", exact: true }),
      paced,
      400,
    );
    await demoClick(
      page,
      viewBar.getByRole("button", { name: "Top", exact: true }),
      paced,
      400,
    );
    await demoClick(
      page,
      viewBar.getByRole("button", { name: "Iso", exact: true }),
      paced,
      400,
    );
    await demoClick(
      page,
      viewBar.getByRole("button", { name: "Persp", exact: true }),
      paced,
      350,
    );
  });
  await demo.capture(
    page,
    "03-iso-ortho-view",
    "Isometric orthographic projection of the solved Roof Truss.",
  );

  await narrator.speakDuring(page, NARRATION.orbit, async () => {
    await demoOrbitViewport(page, 140, -60, paced);
    await demoClick(
      page,
      cad.locator('[data-window="solve"]').getByRole("button", { name: "Solve", exact: true }),
      paced,
      400,
    );
  });

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});

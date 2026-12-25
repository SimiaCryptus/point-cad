import path from "node:path";
import { expect, type Page } from "@playwright/test";
import {
  createDemoHarness,
  demoClick,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
} from "@cognotik/e2e-demo-kit";

export {
  demoClick,
  demoSelect,
  demoType,
  installDemoCursor,
  type EpisodeContext,
};

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
const WEB_ROOT = path.join(REPO_ROOT, "theme-designer");
const TOKENS_CSS_PATH = path.join(WEB_ROOT, "ui-tokens.css");

export const harness = createDemoHarness({
  projectName: "Point-CAD",
  brandLabel: "Point-CAD",
  repoRoot: REPO_ROOT,
  repoUrl: "https://pcad.cognotik.com/theme-designer/index.html",
  installCmd: "npx themecad solve ui-theme.themecad.js",
  tokensCssPath: TOKENS_CSS_PATH,
  server: {
    rootDir: WEB_ROOT,
    mimeTypes: {
      ".webmanifest": "application/manifest+json; charset=utf-8",
      ".pcad": "text/plain; charset=utf-8",
      ".tcad": "text/plain; charset=utf-8",
    },
  },
});

export const {
  DEMO_ROOT,
  SERIES_DIR,
  setupEpisode,
  defineEpisode,
  showIntroSplash,
  showOutroSplash,
  buildSeriesIndex,
} = harness;

/**
 * Smoothly orbit the 3D Point-CAD viewport by dragging across the canvas.
 */
export async function demoOrbitViewport(
  page: Page,
  dx: number,
  dy: number,
  paced: boolean,
): Promise<void> {
  const view = page.locator("point-cad .pc-view").first();
  const box = await view.boundingBox();
  if (!box) return;
  const startX = box.x + box.width * 0.5;
  const startY = box.y + box.height * 0.52;
  const endX = startX + dx;
  const endY = startY + dy;

  await page.mouse.move(startX, startY, { steps: paced ? 12 : 1 });
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: paced ? 28 : 4 });
  await page.mouse.up();
  if (paced) {
    await page.waitForTimeout(260);
  }
}

/**
 * Position a floating tool window inside <point-cad> so panels sit cleanly
 * beside the 3D viewport without overlapping each other.
 */
export async function positionPanel(
  page: Page,
  name: string,
  left: number,
  top: number,
): Promise<void> {
  await page.evaluate(
    ({ winName, x, y }) => {
      const cad = document.querySelector("point-cad");
      const win = cad?.shadowRoot?.querySelector(
        `[data-window="${winName}"]`,
      ) as HTMLElement | null;
      if (!win) return;
      win.style.left = `${x}px`;
      win.style.top = `${y}px`;
      win.style.right = "auto";
    },
    { winName: name, x: left, y: top },
  );
}

/**
 * Wait until the Point-CAD demo page has finished loading and solving a sample.
 */
export async function waitForSampleLoaded(
  page: Page,
  sampleId: string,
  sampleTitle: string,
): Promise<void> {
  await expect(page.locator("#sample-select")).toHaveValue(sampleId);
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const cad = document.querySelector("point-cad") as
          | (HTMLElement & { logs?: string[] })
          | null;
        return (cad?.logs ?? []).join("\n");
      }),
    )
    .toContain(`loaded sample "${sampleTitle}"`);
}

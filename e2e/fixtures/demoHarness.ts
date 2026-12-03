import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Page } from "@playwright/test";
import { DemoReport } from "../demoReport";
import { DemoNarrator } from "../narrator";
import { createSplashHelpers } from "./splash";
import {
  demoClick,
  demoSelect,
  demoType,
  installDemoCursor,
} from "./uiMotion";

export { demoClick, demoSelect, demoType, installDemoCursor };

const PROJECT_NAME = "Point-CAD";
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
const WEB_ROOT = path.join(REPO_ROOT, "theme-designer");
export const DEMO_ROOT = path.join(REPO_ROOT, "demo");
export const SERIES_DIR = path.join(DEMO_ROOT, "series");
const TOKENS_CSS_PATH = path.join(WEB_ROOT, "ui-tokens.css");

const splash = createSplashHelpers({
  brandLabel: PROJECT_NAME,
  repoUrl: "https://pcad.cognotik.com/theme-designer/index.html",
  installCmd: "npx themecad solve ui-theme.themecad.js",
  tokensCssPath: TOKENS_CSS_PATH,
});

export const { showIntroSplash, showOutroSplash } = splash;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".pcad": "text/plain; charset=utf-8",
  ".tcad": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

interface StaticServer {
  url: string;
  stop: () => Promise<void>;
}

async function startStaticServer(rootDir: string): Promise<StaticServer> {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    let relPath = decodeURIComponent(reqUrl.pathname);
    if (relPath.endsWith("/")) relPath += "index.html";
    const resolved = path.resolve(rootDir, "." + relPath);

    if (!resolved.startsWith(rootDir + path.sep) && resolved !== rootDir) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("Forbidden");
      return;
    }

    if (!existsSync(resolved) || statSync(resolved).isDirectory()) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    res.writeHead(200, {
      "content-type": contentType,
      "cache-control": "no-store",
    });
    createReadStream(resolved).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const addr = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${addr.port}`,
    stop: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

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

export interface EpisodeContext {
  slug: string;
  title: string;
  appUrl: string;
  demo: DemoReport;
  narrator: DemoNarrator;
  stopAll: (passed: boolean, rawVideoPath?: string) => Promise<void>;
}

export async function setupEpisode(options: {
  slug: string;
  title: string;
  narrationLines: readonly string[];
}): Promise<EpisodeContext> {
  const episodeDir = path.join(SERIES_DIR, options.slug);
  const demo = new DemoReport({
    demoDir: episodeDir,
    demoRoot: DEMO_ROOT,
    title: options.title,
    projectName: PROJECT_NAME,
    tokensCssPath: TOKENS_CSS_PATH,
  });
  const narrator = new DemoNarrator();

  demo.init();
  await narrator.prerender(options.narrationLines);

  if (process.env.DEMO_THEME?.trim()) {
    demo.setTheme(process.env.DEMO_THEME.trim());
  }

  const server = await startStaticServer(WEB_ROOT);

  return {
    slug: options.slug,
    title: options.title,
    appUrl: server.url,
    demo,
    narrator,
    stopAll: async (passed: boolean, rawVideoPath?: string) => {
      try {
        if (passed && narrator.enabled && rawVideoPath) {
          const composed = narrator.composeVideo(
            rawVideoPath,
            demo.demoDir,
            "video",
          );
          demo.setVideo({
            videoRelPath: path.basename(composed.videoPath),
            srtRelPath: path.basename(composed.srtPath),
            vttRelPath: path.basename(composed.vttPath),
            ttsProvider: composed.provider,
            durationSec: composed.durationSec,
            cueCount: composed.cueCount,
          });
        }
      } finally {
        narrator.cleanup();
        demo.write();
        await server.stop();
      }
    },
  };
}

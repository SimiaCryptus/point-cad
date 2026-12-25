import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const PROJECT_DIR = import.meta.dirname;
const DEMO_DIR = path.resolve(PROJECT_DIR, "..");
const SERIES_DIR = path.join(DEMO_DIR, "series");
const ASSETS_CLIPS_DIR = path.join(PROJECT_DIR, "assets", "clips");

const config = JSON.parse(
  readFileSync(path.join(PROJECT_DIR, "trailer.config.json"), "utf8"),
);

const W = config.width ?? 1920;
const H = config.height ?? 1080;
const defaults = {
  trimMode: "gameplay",
  maxDurationSec: 15,
  playbackRate: 1.0,
  hasAudio: true,
  showChapterBanner: true,
  chapterBannerDurationSec: 3.0,
  showCallouts: true,
  maxCalloutsPerClip: 2,
  ...config.defaults,
};

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttrJson(obj) {
  return escapeHtml(JSON.stringify(obj));
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function probeVideoDurationSec(videoPath) {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        videoPath,
      ],
      { encoding: "utf8" },
    ).trim();
    const val = Number.parseFloat(out);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

function parseVttBoundsSec(vttPath) {
  if (!existsSync(vttPath)) return null;
  const text = readFileSync(vttPath, "utf8");
  const matches = [
    ...text.matchAll(
      /(\d{2}):(\d{2}):(\d{2}\.\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}\.\d{3})/g,
    ),
  ];
  if (matches.length === 0) return null;
  const toSec = (h, m, s) =>
    Number(h) * 3600 + Number(m) * 60 + Number.parseFloat(s);
  const firstStart = toSec(matches[0][1], matches[0][2], matches[0][3]);
  const lastEnd = toSec(
    matches[matches.length - 1][4],
    matches[matches.length - 1][5],
    matches[matches.length - 1][6],
  );
  return { firstStart, lastEnd };
}

/**
 * Maps a normalized [0..1] point from a source video's viewport into the
 * destination 1920x1080 canvas when the video is displayed with
 * `object-fit: contain`.
 */
function mapContainPoint(srcViewport, normX, normY) {
  const srcW = srcViewport?.width || 1440;
  const srcH = srcViewport?.height || 1000;
  const scale = Math.min(W / srcW, H / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = (W - drawW) / 2;
  const offsetY = (H - drawH) / 2;
  return {
    x: Math.round(offsetX + normX * drawW),
    y: Math.round(offsetY + normY * drawH),
  };
}

function syncClipAsset(slug, sourceVideoPath) {
  mkdirSync(ASSETS_CLIPS_DIR, { recursive: true });
  const destPath = path.join(ASSETS_CLIPS_DIR, `${slug}.mp4`);
  const needsCopy =
    !existsSync(destPath) ||
    statSync(sourceVideoPath).mtimeMs > statSync(destPath).mtimeMs ||
    statSync(sourceVideoPath).size !== statSync(destPath).size;
  if (needsCopy) {
    copyFileSync(sourceVideoPath, destPath);
  }
  return `assets/clips/${slug}.mp4`;
}

/**
 * Instantiates a reusable scene template into `compositions/generated/<id>.html`
 * with matching `data-composition-id` and `window.__timelines["<id>"]` so every
 * HyperFrames host, scene root, and timeline key match exactly.
 */
function writeInstancedScene(templateFile, instanceId, templateId, tokens = {}) {
  const genDir = path.join(PROJECT_DIR, "compositions", "generated");
  mkdirSync(genDir, { recursive: true });
  let instanced = readFileSync(
    path.join(PROJECT_DIR, "compositions", templateFile),
    "utf8",
  );
  instanced = instanced
    .replaceAll(`data-composition-id="${templateId}"`, `data-composition-id="${instanceId}"`)
    .replaceAll(`window.__timelines["${templateId}"]`, `window.__timelines["${instanceId}"]`)
    .replaceAll(`window.__timelines['${templateId}']`, `window.__timelines["${instanceId}"]`)
    .replaceAll(`#${templateId}`, `#${instanceId}`);
  for (const [key, val] of Object.entries(tokens)) {
    instanced = instanced.replaceAll(key, String(val));
  }
  writeFileSync(path.join(genDir, `${instanceId}.html`), instanced, "utf8");
  return `compositions/generated/${instanceId}.html`;
}

// 1. Discover episodes from series.json (or trailer.config.json clips array)
const seriesManifest = readJsonIfExists(path.join(SERIES_DIR, "series.json"));
if (!seriesManifest || !Array.isArray(seriesManifest.episodes)) {
  throw new Error(
    `Missing or invalid ${path.join(SERIES_DIR, "series.json")}. Run 'npm run demo:series' first.`,
  );
}

const requestedClips =
  config.clips === "auto" || !Array.isArray(config.clips)
    ? seriesManifest.episodes
        .filter((ep) => ep.hasVideo)
        .map((ep) => ({ slug: ep.slug, label: ep.title }))
    : config.clips;

if (requestedClips.length === 0) {
  throw new Error(
    "No recorded episode videos found. Run 'npm run demo:series' (with DEMO_VIDEO=1) first.",
  );
}

// 2. Build timeline layout from each episode's timeline.json (with ffprobe + VTT fallback)
const introDur = round3(config.intro?.durationSec ?? 3.2);
const outroDur = round3(config.outro?.durationSec ?? 3.8);

let cursor = introDur;
const videoTags = [];
const bannerTags = [];
const calloutTags = [];
let zVideo = 10;
let zBanner = 30;
let zCallout = 50;

requestedClips.forEach((clipSpec, idx) => {
  const epDir = path.join(SERIES_DIR, clipSpec.slug);
  const srcVideo = path.join(epDir, "video.mp4");
  if (!existsSync(srcVideo)) {
    console.warn(`[main-video] Skipping ${clipSpec.slug}: missing video.mp4`);
    return;
  }

  const timeline = readJsonIfExists(path.join(epDir, "timeline.json"));
  const episode = readJsonIfExists(path.join(epDir, "episode.json"));
  const vttBounds = parseVttBoundsSec(path.join(epDir, "video.vtt"));
  const assetSrc = syncClipAsset(clipSpec.slug, srcVideo);

  const trimMode = clipSpec.trimMode ?? defaults.trimMode;
  const playbackRate = clipSpec.playbackRate ?? defaults.playbackRate;
  const hasAudio = clipSpec.hasAudio ?? defaults.hasAudio;

  // Determine actual video duration and whether timeline.json matches it
  const probedSec = probeVideoDurationSec(srcVideo);
  const timelineDurSec = timeline?.video?.durationMs
    ? timeline.video.durationMs / 1000
    : null;
  const totalSrcSec =
    probedSec ??
    timelineDurSec ??
    episode?.video?.durationSec ??
    15;
  const timelineSynced =
    timelineDurSec !== null &&
    Math.abs(totalSrcSec - timelineDurSec) < 3.0 &&
    Boolean(timeline?.segments?.gameplay);

  let gameplayStartSec = 0;
  let gameplayEndSec = totalSrcSec;

  if (trimMode === "gameplay") {
    if (timelineSynced && timeline?.segments?.gameplay) {
      gameplayStartSec = timeline.segments.gameplay.startMs / 1000;
      gameplayEndSec = timeline.segments.gameplay.endMs / 1000;
    } else if (vttBounds) {
      // Fallback when timeline.json came from a fast DEMO_VIDEO=0 run:
      // strip per-episode intro/outro splashes using VTT narration bounds.
      gameplayStartSec = Math.max(0, round3(vttBounds.firstStart - 0.15));
      gameplayEndSec = Math.min(totalSrcSec, round3(vttBounds.lastEnd + 0.5));
    } else {
      gameplayStartSec = Math.min(2.6, totalSrcSec * 0.1);
      gameplayEndSec = Math.max(gameplayStartSec + 1, totalSrcSec - 4.0);
    }
  }

  let mediaStartSec = gameplayStartSec;
  const mediaEndSec = gameplayEndSec;

  if (typeof clipSpec.offsetSec === "number" && clipSpec.offsetSec > 0) {
    mediaStartSec = Math.min(mediaEndSec, mediaStartSec + clipSpec.offsetSec);
  }

  const availableSrcSec = Math.max(0.5, mediaEndSec - mediaStartSec);
  const maxDur = clipSpec.maxDurationSec ?? defaults.maxDurationSec;
  const rawClipDurSec = availableSrcSec / playbackRate;
  const clipDurSec = round3(
    maxDur > 0 ? Math.min(rawClipDurSec, maxDur) : rawClipDurSec,
  );
  const clipStartSec = round3(cursor);
  const clipId = `clip-${idx + 1}`;
  const audioAttrs = hasAudio
    ? `playsinline data-has-audio="true"`
    : `muted playsinline`;

  videoTags.push(
    `      <video id="${clipId}" class="clip" src="${escapeHtml(assetSrc)}" data-start="${clipStartSec}" data-duration="${clipDurSec}" data-media-start="${round3(mediaStartSec)}" data-playback-rate="${playbackRate}" data-track-index="1" ${audioAttrs} style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;object-fit:contain;z-index:${zVideo++};"></video>`,
  );

  // Chapter lower-third banner
  const showBanner = clipSpec.showChapterBanner ?? defaults.showChapterBanner;
  const bannerDur = round3(
    Math.min(
      clipDurSec - 0.2,
      clipSpec.chapterBannerDurationSec ?? defaults.chapterBannerDurationSec,
    ),
  );
  if (showBanner && bannerDur >= 1.2) {
    const bannerId = `banner-${idx + 1}`;
    const label = clipSpec.label ?? episode?.title ?? clipSpec.slug;
    const vars = {
      eyebrow: `0${idx + 1} · ${config.projectName}`,
      title: label.replace(/^Episode\s+\d+\s*[—:-]\s*/i, ""),
    };
    const bannerSrc = writeInstancedScene(
      "chapter-banner.html",
      bannerId,
      "chapter-banner",
      {
        __EYEBROW__: escapeHtml(vars.eyebrow),
        __TITLE__: escapeHtml(vars.title),
      },
    );
    bannerTags.push(
      `      <div id="${bannerId}" class="clip" data-composition-id="${bannerId}" data-composition-src="${bannerSrc}" data-variable-values="${escapeAttrJson(vars)}" data-start="${round3(clipStartSec + 0.15)}" data-duration="${bannerDur}" data-track-index="2" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="position:absolute;inset:0;z-index:${zBanner++};"></div>`,
    );
  }

  // Interaction callout overlays driven by timeline.json click/marker events
  const showCallouts = clipSpec.showCallouts ?? defaults.showCallouts;
  const maxCallouts = clipSpec.maxCalloutsPerClip ?? defaults.maxCalloutsPerClip;
  if (showCallouts && maxCallouts > 0 && Array.isArray(timeline?.events)) {
    const windowStartMs = mediaStartSec * 1000;
    const windowEndMs = windowStartMs + clipDurSec * playbackRate * 1000;
    const gameplaySpanMs = Math.max(1000, (gameplayEndSec - gameplayStartSec) * 1000);
    const tlSpanMs = Math.max(1, timeline?.video?.durationMs || 1);

    const mappedEvents = timeline.events
      .filter((ev) => (ev.kind === "click" || ev.kind === "marker") && ev.point)
      .map((ev) => {
        const effectiveStartMs = timelineSynced
          ? ev.startMs
          : gameplayStartSec * 1000 + (ev.startMs / tlSpanMs) * gameplaySpanMs;
        return { ev, effectiveStartMs };
      })
      .filter(
        ({ effectiveStartMs }) =>
          effectiveStartMs >= windowStartMs + 1200 &&
          effectiveStartMs <= windowEndMs - 1200,
      );

    // Space callouts at least 2.2s apart so rings never collide on the same track
    const picked = [];
    for (const item of mappedEvents) {
      if (picked.length >= maxCallouts) break;
      const last = picked[picked.length - 1];
      if (!last || item.effectiveStartMs - last.effectiveStartMs >= 2200) {
        picked.push(item);
      }
    }

    picked.forEach(({ ev, effectiveStartMs }, cIdx) => {
      const localSec = (effectiveStartMs - windowStartMs) / 1000 / playbackRate;
      const absStart = round3(clipStartSec + localSec);
      const dur = round3(Math.min(1.05, clipStartSec + clipDurSec - absStart));
      if (dur < 0.5) return;
      const mapped = mapContainPoint(
        timeline.viewport,
        ev.point.normX,
        ev.point.normY,
      );
      const fxId = `fx-${idx + 1}-${cIdx + 1}`;
      const labelText = String(ev.target?.text || ev.label || "").trim();
      const labelOffsetX = mapped.x > 1480 ? -180 : 28;
      const labelOffsetY = mapped.y < 140 ? 28 : -44;
      const labelX = Math.max(120, Math.min(1660, mapped.x + labelOffsetX));
      const labelY = Math.max(80, Math.min(960, mapped.y + labelOffsetY));
      const fxVars = {
        x: mapped.x,
        y: mapped.y,
        label: labelText,
      };
      const fxSrc = writeInstancedScene("fx-overlay.html", fxId, "fx-overlay", {
        __FX_X__: mapped.x,
        __FX_Y__: mapped.y,
        __FX_LABEL_X__: labelX,
        __FX_LABEL_Y__: labelY,
        __FX_LABEL_STYLE__: labelText ? "" : "display:none;",
        __FX_LABEL__: escapeHtml(labelText),
      });
      calloutTags.push(
        `      <div id="${fxId}" class="clip" data-composition-id="${fxId}" data-composition-src="${fxSrc}" data-variable-values="${escapeAttrJson(fxVars)}" data-start="${absStart}" data-duration="${dur}" data-track-index="3" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="position:absolute;inset:0;z-index:${zCallout++};"></div>`,
      );
    });
  }

  cursor = round3(cursor + clipDurSec);
});

const outroStart = round3(cursor);
const totalDuration = round3(outroStart + outroDur);

const t = config.theme ?? {};
const rootVars = [
  { id: "bgCanvas", type: "color", label: "Canvas", default: t.canvas ?? "#0c0e15" },
  { id: "bgSurface", type: "color", label: "Surface", default: t.surface ?? "#161a24" },
  { id: "brandColor", type: "color", label: "Brand", default: t.brand ?? "#58a6ff" },
  { id: "accentColor", type: "color", label: "Accent", default: t.accent ?? "#f0b429" },
  { id: "textColor", type: "color", label: "Text", default: t.text ?? "#e5eaf2" },
  { id: "textMuted", type: "color", label: "Muted", default: t.textMuted ?? "#8e97a8" },
];

const indexHtml = `<!DOCTYPE html>
<html lang="en" data-composition-variables='${JSON.stringify(rootVars)}'>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(config.projectName)} — Main Demo Video</title>
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.12.7/dist/gsap.min.js"></script>
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: var(--bgCanvas, #0c0e15); overflow: hidden; }
    #root { position: relative; width: ${W}px; height: ${H}px; overflow: hidden; }
    .backdrop { position: absolute; inset: 0; background: var(--bgCanvas, #0c0e15); z-index: 0; }
  </style>
</head>
<body>
  <div id="root" data-composition-id="main" data-start="0" data-duration="${totalDuration}" data-width="${W}" data-height="${H}">
    <div class="backdrop"></div>
    <div id="intro" class="clip" data-composition-id="intro" data-composition-src="compositions/intro.html" data-variable-values="${escapeAttrJson(config.intro ?? {})}" data-start="0" data-duration="${introDur}" data-track-index="1" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="position:absolute;inset:0;z-index:20;"></div>
${videoTags.join("\n")}
${bannerTags.join("\n")}
${calloutTags.join("\n")}
    <div id="outro" class="clip" data-composition-id="outro" data-composition-src="compositions/outro.html" data-variable-values="${escapeAttrJson(config.outro ?? {})}" data-start="${outroStart}" data-duration="${outroDur}" data-track-index="1" data-track-kind="graphics" data-width="${W}" data-height="${H}" style="position:absolute;inset:0;z-index:80;"></div>
  </div>
  <script>
    window.__timelines = window.__timelines || {};
    window.__timelines["main"] = gsap.timeline({ paused: true });
  </script>
</body>
</html>
`;

writeFileSync(path.join(PROJECT_DIR, "index.html"), indexHtml, "utf8");
console.log(
  `[main-video] Generated index.html (${videoTags.length} clip(s), ${calloutTags.length} callout(s), total ${totalDuration}s)`,
);

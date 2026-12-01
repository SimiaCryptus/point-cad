// ThemeCAD UI Theme Module — dogfooded constraint-solved colour system for
// the ThemeCAD & Point-CAD web UI, 3D viewport drawing, and documentation pages.
//
// Solve to CSS + JS manifest:
//   node theme-designer/themecad.mjs solve theme-designer/ui-theme.themecad.js --strict --json
//
// Open interactively in ThemeCAD:
//   https://pcad.cognotik.com/?src=./ui-theme.themecad.js

export default {
  project: 'Point-CAD UI',

  output: {
    css: 'ui-tokens.css',
    manifest: 'ui-themes.js',
    prefix: 'color-',
    format: 'oklch',
    scope: ':root',
    switchMode: ['media', 'attribute'],
    defaultTheme: 'dark',
    fallback: false,
  },

  pcad: `# ui-theme.themecad.js — 12 expressive, constraint-solved colour themes for Point-CAD & ThemeCAD
space oklab
units none deg
gamut srgb

# ---- variables ----------------------------------------------------------
var stepL      = 0.038   locked   # lightness step between canvas -> surface1 -> surface2 -> surface3
var textL      = 0.935   locked   # primary text lightness (per theme)
var onBrandL   = 0.985   locked   # foreground lightness on filled brand controls
var bodyC      = 7       locked   # AAA body text contrast floor
var mutedC     = 4.5     locked   # AA muted text contrast floor
var uiC        = 2.2     locked   # UI border contrast floor (4.5 in highContrast)
var accentDH   = 155     locked   # brand -> secondary/complementary accent hue offset
var successDH  = -112    locked   # brand -> green/mint (status ok / Y-axis / solved geometry)
var warningDH  = 162     locked   # brand -> amber/gold (status warn / notices)
var dangerDH   = 126     locked   # brand -> red/coral (status bad / fixed point / X-axis)

# ---- inputs (anchors & orientation) -------------------------------------
point canvas      at #0a0d14                anchor        # page & 3D viewport base background
point brand       at #2f6fed                anchor        # primary button / active tool / Z-axis
point readingGray at oklch(60% 0.015 255)   orientation   # shared neutral hue & chroma for text/borders

# ---- outputs (seeds = dark theme values) --------------------------------
point surface1  at oklch(19.7% 0.0157 266.6)  derived   # header, log bar, TOC, floating panels
point surface2  at oklch(23.5% 0.0157 266.6)  derived   # buttons, inputs, dropdowns, code blocks
point surface3  at oklch(27.3% 0.0157 266.6)  derived   # hover states, active menu items, major grid
point text      at #e6edf3                    derived   # primary text & free geometry points
point textMuted at #8b949e                    derived   # muted text, metadata, logs, seed links
point border    at #3b434d                    derived   # borders, dividers, subtle outlines, grid
point link      at #58a6ff                    derived   # links, badges, selection rings
point accent    at #f0a830                    derived   # complementary/triadic accent & objective glyphs
point onBrand   at #ffffff                    derived   # foreground on filled brand controls & gizmo
point success   at #3fb950                    derived   # ok constraint status / Y-axis
point warning   at #ffa657                    derived   # warning constraint status / notices
point danger    at #f85149                    derived   # error / bad constraint / fixed point / X-axis

# ---- surfaces: even lightness ramp anchored to canvas -------------------
dL canvas surface1   = stepL weight 5
dL surface1 surface2 = stepL weight 5
dL surface2 surface3 = stepL weight 5
lock H canvas surface1 surface2 surface3 weight 0.3
lock C canvas surface1 surface2 surface3

# ---- reading family: shared tinted-neutral hue/chroma, contrast-solved L
lock H readingGray text textMuted border
lock C readingGray text textMuted border weight 0.5
L text = textL weight 20
contrast text canvas        >= bodyC
contrast text surface1      >= bodyC
contrast text surface2      >= bodyC
contrast textMuted canvas   >= mutedC
contrast textMuted surface1 >= mutedC
contrast textMuted surface2 >= mutedC
contrast border canvas      >= uiC

# ---- links, secondary accent & brand foreground -------------------------
lock H brand link
contrast link canvas   >= 4.5
contrast link surface1 >= 4.5
contrast link surface2 >= 4.5
distance link brand    -> min weight 0.05

dH brand accent = accentDH
contrast accent canvas   >= 4.5
contrast accent surface1 >= 4.5

lock H readingGray onBrand weight 0.2
C onBrand = 0.004 weight 1
L onBrand = onBrandL weight 10
contrast onBrand brand >= 4.5

# ---- semantic status & viewport axis colours ----------------------------
dH brand success = successDH
dH brand warning = warningDH
dH brand danger  = dangerDH
contrast success canvas   >= 4.5
contrast success surface1 >= 4.5
contrast warning canvas   >= 4.5
contrast warning surface1 >= 4.5
contrast danger canvas    >= 4.5
contrast danger surface1  >= 4.5

# ---- themes -------------------------------------------------------------
# 1. Dark — classic obsidian & cobalt with warm gold accent
theme dark {
  canvas      at #0a0d14
  brand       at #2f6fed
  readingGray at oklch(60% 0.015 255)
  var stepL    = 0.038
  var textL    = 0.935
  var onBrandL = 0.985
  var accentDH = 155
}

# 2. Light — crisp daylight studio with cobalt & coral accent
theme light {
  canvas      at oklch(98.5% 0.004 250)
  brand       at #2f6fed
  readingGray at oklch(45% 0.015 255)
  var stepL    = -0.028
  var textL    = 0.22
  var onBrandL = 0.985
  var accentDH = 142
  surface1  at oklch(95.7% 0.004 250)
  surface2  at oklch(92.9% 0.004 250)
  surface3  at oklch(90.1% 0.004 250)
  text      at oklch(22% 0.015 255)
  textMuted at oklch(46% 0.015 255)
  border    at oklch(72% 0.015 255)
  link      at oklch(48% 0.165 262)
  accent    at oklch(49% 0.14 44)
  onBrand   at oklch(98.5% 0.004 255)
  success   at oklch(46% 0.14 150)
  warning   at oklch(48% 0.10 64)
  danger    at oklch(48% 0.16 28)
}

# 3. Blueprint — Prussian blue architectural drafting table, chalk ink & drafting gold
theme blueprint {
  canvas      at oklch(22% 0.068 252)
  brand       at oklch(74% 0.145 212)
  readingGray at oklch(72% 0.032 238)
  var stepL     = 0.042
  var textL     = 0.96
  var onBrandL  = 0.16
  var accentDH  = -128
  var successDH = -55
  var warningDH = -132
  var dangerDH  = -172
  surface1  at oklch(26.2% 0.068 252)
  surface2  at oklch(30.4% 0.068 252)
  surface3  at oklch(34.6% 0.068 252)
  text      at oklch(96% 0.032 238)
  textMuted at oklch(78% 0.032 238)
  border    at oklch(54% 0.032 238)
  link      at oklch(80% 0.135 212)
  accent    at oklch(86% 0.145 84)
  onBrand   at oklch(16% 0.004 238)
  success   at oklch(84% 0.145 157)
  warning   at oklch(84% 0.135 80)
  danger    at oklch(76% 0.155 40)
}

# 4. Forest — deep emerald conservatory with chartreuse brand & marigold accent
theme forest {
  canvas      at oklch(20% 0.042 158)
  brand       at oklch(78% 0.165 132)
  readingGray at oklch(68% 0.025 150)
  var stepL     = 0.038
  var textL     = 0.94
  var onBrandL  = 0.15
  var accentDH  = -54
  var successDH = 22
  var warningDH = -58
  var dangerDH  = -100
  surface1  at oklch(23.8% 0.042 158)
  surface2  at oklch(27.6% 0.042 158)
  surface3  at oklch(31.4% 0.042 158)
  text      at oklch(94% 0.025 150)
  textMuted at oklch(75% 0.025 150)
  border    at oklch(50% 0.025 150)
  link      at oklch(80% 0.155 132)
  accent    at oklch(84% 0.15 78)
  onBrand   at oklch(15% 0.004 150)
  success   at oklch(82% 0.15 154)
  warning   at oklch(82% 0.145 74)
  danger    at oklch(75% 0.16 32)
}

# 5. Synthwave — ultraviolet midnight with hot magenta brand & electric cyan accent
theme synthwave {
  canvas      at oklch(18% 0.062 292)
  brand       at oklch(68% 0.235 344)
  readingGray at oklch(72% 0.038 298)
  var stepL     = 0.042
  var textL     = 0.95
  var onBrandL  = 0.14
  var accentDH  = -146
  var successDH = 172
  var warningDH = 92
  var dangerDH  = 44
  surface1  at oklch(22.2% 0.062 292)
  surface2  at oklch(26.4% 0.062 292)
  surface3  at oklch(30.6% 0.062 292)
  text      at oklch(95% 0.038 298)
  textMuted at oklch(77% 0.038 298)
  border    at oklch(52% 0.038 298)
  link      at oklch(74% 0.21 344)
  accent    at oklch(83% 0.145 198)
  onBrand   at oklch(14% 0.004 298)
  success   at oklch(83% 0.165 156)
  warning   at oklch(84% 0.15 76)
  danger    at oklch(74% 0.195 28)
}

# 6. Terracotta — sunbaked clay light theme with burnt sienna & Mediterranean teal
theme terracotta {
  canvas      at oklch(95.5% 0.032 68)
  brand       at oklch(52% 0.155 38)
  readingGray at oklch(42% 0.032 52)
  var stepL     = -0.03
  var textL     = 0.24
  var onBrandL  = 0.98
  var accentDH  = 174
  var successDH = 112
  var warningDH = 28
  var dangerDH  = -16
  surface1  at oklch(92.5% 0.032 68)
  surface2  at oklch(89.5% 0.032 68)
  surface3  at oklch(86.5% 0.032 68)
  text      at oklch(24% 0.032 52)
  textMuted at oklch(45% 0.032 52)
  border    at oklch(68% 0.032 52)
  link      at oklch(48% 0.15 38)
  accent    at oklch(44% 0.085 212)
  onBrand   at oklch(98% 0.004 52)
  success   at oklch(46% 0.12 150)
  warning   at oklch(46% 0.11 66)
  danger    at oklch(46% 0.16 22)
}

# 7. Amber CRT — retro CAD phosphor terminal with glowing amber & emerald
theme amberCrt {
  canvas      at oklch(16% 0.024 68)
  brand       at oklch(80% 0.165 76)
  readingGray at oklch(68% 0.038 72)
  var stepL     = 0.038
  var textL     = 0.93
  var onBrandL  = 0.14
  var accentDH  = 72
  var successDH = 74
  var warningDH = 16
  var dangerDH  = -44
  surface1  at oklch(19.8% 0.024 68)
  surface2  at oklch(23.6% 0.024 68)
  surface3  at oklch(27.4% 0.024 68)
  text      at oklch(93% 0.038 72)
  textMuted at oklch(73% 0.038 72)
  border    at oklch(46% 0.038 72)
  link      at oklch(82% 0.16 76)
  accent    at oklch(80% 0.16 148)
  onBrand   at oklch(14% 0.004 72)
  success   at oklch(80% 0.16 150)
  warning   at oklch(86% 0.15 92)
  danger    at oklch(73% 0.17 32)
}

# 8. Rosewood — velvet burgundy-plum with champagne gold & orchid accent
theme rosewood {
  canvas      at oklch(20% 0.052 348)
  brand       at oklch(82% 0.135 84)
  readingGray at oklch(72% 0.032 350)
  var stepL     = 0.038
  var textL     = 0.95
  var onBrandL  = 0.15
  var accentDH  = -140
  var successDH = 68
  var warningDH = -12
  var dangerDH  = -56
  surface1  at oklch(23.8% 0.052 348)
  surface2  at oklch(27.6% 0.052 348)
  surface3  at oklch(31.4% 0.052 348)
  text      at oklch(95% 0.032 350)
  textMuted at oklch(77% 0.032 350)
  border    at oklch(52% 0.032 350)
  link      at oklch(84% 0.13 84)
  accent    at oklch(78% 0.14 304)
  onBrand   at oklch(15% 0.004 350)
  success   at oklch(82% 0.14 152)
  warning   at oklch(82% 0.14 72)
  danger    at oklch(74% 0.16 28)
}

# 9. Matcha — serene celadon tea light theme with jade green & persimmon accent
theme matcha {
  canvas      at oklch(95.8% 0.028 128)
  brand       at oklch(47% 0.128 144)
  readingGray at oklch(42% 0.026 135)
  var stepL     = -0.028
  var textL     = 0.23
  var onBrandL  = 0.98
  var accentDH  = -108
  var successDH = 14
  var warningDH = -76
  var dangerDH  = -118
  surface1  at oklch(93% 0.028 128)
  surface2  at oklch(90.2% 0.028 128)
  surface3  at oklch(87.4% 0.028 128)
  text      at oklch(23% 0.026 135)
  textMuted at oklch(44% 0.026 135)
  border    at oklch(68% 0.026 135)
  link      at oklch(45% 0.125 144)
  accent    at oklch(50% 0.155 36)
  onBrand   at oklch(98% 0.004 135)
  success   at oklch(46% 0.13 158)
  warning   at oklch(47% 0.11 68)
  danger    at oklch(47% 0.16 26)
}

# 10. Solstice — twilight aubergine dusk with tangerine-coral & turquoise accent
theme solstice {
  canvas      at oklch(20% 0.052 312)
  brand       at oklch(73% 0.175 40)
  readingGray at oklch(72% 0.03 315)
  var stepL     = 0.04
  var textL     = 0.95
  var onBrandL  = 0.14
  var accentDH  = 152
  var successDH = 112
  var warningDH = 38
  var dangerDH  = -16
  surface1  at oklch(24% 0.052 312)
  surface2  at oklch(28% 0.052 312)
  surface3  at oklch(32% 0.052 312)
  text      at oklch(95% 0.03 315)
  textMuted at oklch(77% 0.03 315)
  border    at oklch(52% 0.03 315)
  link      at oklch(77% 0.165 40)
  accent    at oklch(82% 0.135 192)
  onBrand   at oklch(14% 0.004 315)
  success   at oklch(82% 0.145 152)
  warning   at oklch(85% 0.145 78)
  danger    at oklch(73% 0.17 24)
}

# 11. Sakura — blush porcelain light theme with deep berry & indigo-iris accent
theme sakura {
  canvas      at oklch(96.2% 0.022 14)
  brand       at oklch(48% 0.175 354)
  readingGray at oklch(42% 0.024 358)
  var stepL     = -0.028
  var textL     = 0.23
  var onBrandL  = 0.98
  var accentDH  = -88
  var successDH = 156
  var warningDH = 74
  var dangerDH  = 30
  surface1  at oklch(93.4% 0.022 14)
  surface2  at oklch(90.6% 0.022 14)
  surface3  at oklch(87.8% 0.022 14)
  text      at oklch(23% 0.024 358)
  textMuted at oklch(44% 0.024 358)
  border    at oklch(69% 0.024 358)
  link      at oklch(46% 0.17 354)
  accent    at oklch(47% 0.16 266)
  onBrand   at oklch(98% 0.004 358)
  success   at oklch(46% 0.13 150)
  warning   at oklch(47% 0.11 68)
  danger    at oklch(47% 0.17 24)
}

# 12. High Contrast — AAA obsidian with vivid gold & electric cyan
theme highContrast {
  canvas      at oklch(7% 0.002 260)
  brand       at oklch(86% 0.165 95)
  readingGray at oklch(78% 0.004 260)
  var stepL     = 0.045
  var textL     = 0.985
  var onBrandL  = 0.10
  var mutedC    = 7
  var uiC       = 4.5
  var accentDH  = 105
  var successDH = 50
  var warningDH = -30
  var dangerDH  = -68
  surface1  at oklch(11.5% 0.002 260)
  surface2  at oklch(16% 0.002 260)
  surface3  at oklch(20.5% 0.002 260)
  text      at oklch(98.5% 0.004 260)
  textMuted at oklch(82% 0.004 260)
  border    at oklch(60% 0.004 260)
  link      at oklch(86% 0.16 95)
  accent    at oklch(84% 0.145 200)
  onBrand   at oklch(10% 0.004 260)
  success   at oklch(85% 0.15 145)
  warning   at oklch(85% 0.135 65)
  danger    at oklch(76% 0.165 27)
}

solver gauss-newton iterations 400 tolerance 1e-6
view camera (300, 250, 400) target (0, 0, 200) up (0, 0, 1) perspective
view grid none show labels axes hide seeds`,

  preview: {
    html: `<header class="bar">
  <strong>Theme CAD</strong>
  <button class="btn primary">Solve themes</button>
  <button class="btn accent">Accent</button>
  <button class="btn">Save CSS</button>
  <a href="#">Docs ▾</a>
</header>
<main class="stage">
  <div class="win">
    <div class="win-head">Constraints <span class="pill">6 DOF</span></div>
    <div class="win-body">
      <div class="row"><span class="dot ok"></span><code>contrast text canvas &gt;= 7</code></div>
      <div class="row"><span class="dot accent"></span><code>dH brand accent = accentDH</code></div>
      <div class="row"><span class="dot warn"></span><code>dL surface1 surface2 = stepL</code></div>
      <div class="row"><span class="dot bad"></span><code>gamut srgb</code></div>
      <p class="muted">Muted status text and log output.</p>
    </div>
  </div>
</main>`,
    css: `body { margin: 0; font: 13px/1.5 system-ui, sans-serif; background: var(--color-canvas); color: var(--color-text); }
.bar { display: flex; align-items: center; gap: 8px; padding: 8px 14px; background: var(--color-surface-1); border-bottom: 1px solid var(--color-border); }
.bar strong { margin-right: auto; }
.bar a { color: var(--color-link); text-decoration: none; font-weight: 500; }
.btn { font: inherit; padding: 4px 10px; border-radius: 6px; border: 1px solid var(--color-border); background: var(--color-surface-2); color: var(--color-text); }
.btn.primary { background: var(--color-brand); border-color: var(--color-brand); color: var(--color-on-brand); font-weight: 600; }
.btn.accent { border-color: var(--color-accent); color: var(--color-accent); font-weight: 600; }
.stage { padding: 16px; }
.win { max-width: 340px; background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: 8px; overflow: hidden; }
.win-head { display: flex; align-items: center; justify-content: space-between; padding: 6px 12px; font-weight: 600; border-bottom: 1px solid var(--color-border); background: var(--color-surface-2); }
.pill { font-size: 11px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--color-accent); color: var(--color-accent); }
.win-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.row { display: flex; align-items: center; gap: 8px; padding: 4px 6px; border-radius: 4px; background: var(--color-surface-2); }
.dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.dot.ok { background: var(--color-success); }
.dot.accent { background: var(--color-accent); }
.dot.warn { background: var(--color-warning); }
.dot.bad { background: var(--color-danger); }
.muted { margin: 4px 0 0; color: var(--color-text-muted); font-size: 12px; }`,
  },

  doc: {
    summary:
      'Constraint-solved 12-theme UI & 3D viewport palette (dark, light, blueprint, forest, synthwave, terracotta, amberCrt, rosewood, matcha, solstice, sakura, highContrast) powering ThemeCAD, Point-CAD, and the documentation pages.',
    plumbing:
      'Load `ui-tokens.css` first in each HTML page, then import `ui-themes.js` via `ui-theme-switcher.js` to populate the theme selector and persist user choice via `localStorage`.',
  },
};

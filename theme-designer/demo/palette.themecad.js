// ThemeCAD theme module — load in the ThemeCAD UI:
//   https://pcad.cognotik.com/?src=./demo/palette.themecad.js
// or solve directly to CSS with the Node.js CLI:
//   node theme-designer/themecad.mjs solve theme-designer/demo/palette.themecad.js
export default {
  project: 'Demo Palette',

  output: {
    css: 'palette-tokens.css',
    manifest: 'palette-themes.js',
    tokens: 'palette-tokens.json',
    prefix: 'color-',
    format: 'oklch',
    scope: ':root',
    switchMode: ['media', 'attribute'],
    defaultTheme: 'light',
    fallback: false,
  },

  pcad: `# palette.themecad.js — one colour model, two themes (light / dark)
space oklab
units none deg
gamut srgb                               # every exported colour must stay inside sRGB

var stepL   = -0.04                      # lightness step between surfaces (per theme)
var mutedC  = 4.5   locked               # contrast ratio for secondary text
var accentC = 0.12  shared               # accent chroma: one value for every theme

# ---- inputs -------------------------------------------------------------
point canvas      at oklch(98% 0.005 90)   anchor
point brand       at #3b5bdb               anchor
point warmth      at oklch(70% 0.06 70)    orientation     # hue the surfaces lean toward
point readingGray at oklch(50% 0.01 260)   orientation     # hue and chroma for all text

# ---- outputs ------------------------------------------------------------
point surface1  at oklch(94% 0.006 88)  derived
point surface2  at oklch(90% 0.007 86)  derived
point surface3  at oklch(86% 0.008 84)  derived
point text      at oklch(25% 0.01 260)  derived
point textMuted at oklch(45% 0.01 260)  derived
point border    at oklch(70% 0.01 260)  derived
point accent    at oklch(60% 0.12 80)   derived
point link      at oklch(45% 0.15 262)  derived

# surfaces: even lightness steps, warm hue, a touch more chroma than the canvas
dL canvas surface1 = stepL
dL surface1 surface2 = stepL
dL surface2 surface3 = stepL
lock H warmth surface1 surface2 surface3 weight 0.3
lock C surface1 surface2 surface3
dC canvas surface3 = 0.01

# text: locked to the reading hue, contrast decides the lightness
lock H readingGray text textMuted border
lock C readingGray text textMuted border
contrast text canvas      >= 7             # AAA body text
contrast textMuted canvas >= mutedC        # AA
contrast border canvas    >= 3             # UI component minimum
distance canvas text      -> min weight 0.05   # …but no further from the canvas than needed
distance canvas textMuted -> min weight 0.05
distance canvas border    -> min weight 0.05

# accents
dH brand accent = 180                      # complementary hue
lock L brand accent
C accent = accentC
contrast accent canvas >= 3
lock H brand link
contrast link canvas >= 4.5
distance link brand -> min

# ---- themes -------------------------------------------------------------
theme light {
  canvas at oklch(98% 0.005 90)
  brand  at #3b5bdb
}
theme dark {
  canvas      at oklch(16% 0.01 260)
  brand       at oklch(72% 0.14 262)
  warmth      at oklch(40% 0.03 260)
  readingGray at oklch(85% 0.01 260)
  var stepL = 0.03
  text      at oklch(92% 0.01 260)         # seeds only: put the outputs on the light side
  textMuted at oklch(75% 0.01 260)
  border    at oklch(40% 0.01 260)
  link      at oklch(80% 0.12 262)
}

solver gauss-newton iterations 200 tolerance 1e-6
view camera (300, 250, 400) target (0, 0, 200) up (0, 0, 1) perspective
view grid none show labels axes hide seeds`,

  preview: {
    html: `<h2>Demo Palette</h2>
<p>Body text on <code>canvas</code>. <span class="muted">Secondary text uses <code>textMuted</code>.</span> A <a href="#">link</a> sits on the brand hue.</p>
<div class="card">
  <b>surface1</b>
  <div class="card">
    <b>surface2</b>
    <div class="card"><b>surface3</b> — three even lightness steps.</div>
  </div>
</div>
<p><span class="btn">Accent action</span></p>`,
    css: `body { margin: 0; padding: 20px; font: 14px/1.5 system-ui, sans-serif; background: var(--color-canvas, #fdfcf9); color: var(--color-text, #222); }
h2 { margin: 0 0 4px; font-size: 20px; }
.muted { color: var(--color-text-muted, #666); }
a { color: var(--color-link, #36c); }
.card { background: var(--color-surface-1, #f1efe9); border: 1px solid var(--color-border, #ccc); border-radius: 8px; padding: 12px; margin: 12px 0; }
.card .card { background: var(--color-surface-2, #e4e1d9); }
.card .card .card { background: var(--color-surface-3, #d7d3c9); }
.btn { display: inline-block; background: var(--color-accent, #c60); color: var(--color-canvas, #fff); border-radius: 6px; padding: 6px 12px; font-weight: 600; }`,
  },

  doc: {
    summary:
      'Reference two-theme (light / dark) constraint-solved palette in the ThemeCAD JavaScript module format.',
  },
};

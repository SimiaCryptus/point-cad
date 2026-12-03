# ThemeCAD — Onboarding Reference

_For humans and AI coding agents._
Everything you need to set up ThemeCAD on a new or existing website, author a JavaScript theme module (`.themecad.js`), solve it directly to production CSS and a runtime theme manifest with Node.js (zero install), and open it in the ThemeCAD web UI.

- **ThemeCAD Web UI:** `https://pcad.cognotik.com/`
- **Standalone ThemeCAD CLI (Node 18+, zero deps):** `https://pcad.cognotik.com/themecad.mjs`
- **ThemeCAD Language Guide (OKLab):** `https://pcad.cognotik.com/language.md` ([HTML](./language.html))
- **Point-CAD CLI Reference:** `https://pcad.cognotik.com/pointcad-cli.md` ([HTML](./pointcad-cli.html))
- **Point-CAD Language Reference (core PCS):** `https://pcad.cognotik.com/pointcad-language.md` ([HTML](./pointcad-language.html))
- **This page (Markdown / HTML):** `https://pcad.cognotik.com/onboarding.md` ([HTML](./onboarding.html))

---

## 1. Quick Start

### 1.1 Fetch the standalone CLI

ThemeCAD ships a single-file, zero-dependency ES module CLI directly from the website — no `npm install` or `package.json` required:

```bash
mkdir -p .themecad
curl -fsSL https://pcad.cognotik.com/themecad.mjs -o .themecad/themecad.mjs
```

### 1.2 Create or scaffold a theme module

```bash
node .themecad/themecad.mjs init theme.themecad.js
```

Or write `theme.themecad.js` directly (see §2 and §6).

### 1.3 Solve directly to CSS + JS theme manifest

```bash
node .themecad/themecad.mjs solve theme.themecad.js --strict --json
```

This parses the constraint sketch, solves all themes in perceptual OKLab space, checks WCAG/APCA contrast and sRGB gamut rules, writes:

1. `tokens.css` (custom properties for `:root`, `@media (prefers-color-scheme)`, `[data-theme="..."]`, and/or `.theme-...`), and
2. `themes.js` (an ES module manifest summarizing every available theme with labels, `colorScheme`, preview hex `swatches`, and an `applyTheme()` helper),

and prints a machine-readable JSON report.

### 1.4 Iterate until `unmetCount === 0`

Check `unmetCount` and `themes.<name>.unmet` in the JSON report. Adjust constraints, anchors, or dark-theme seeds in `theme.themecad.js` and re-run with `--strict --json` until `unmetCount` is `0`.

### 1.5 Wire into your site

1. Load `tokens.css` **first**, before component stylesheets, and replace colour literals with `var(--color-...)`.
2. Import `themes.js` in your theme switcher so the UI supports an extensible theme collection automatically (see §4).
3. Never hand-edit `tokens.css` or `themes.js` — edit `theme.themecad.js` and re-run the CLI.

### 1.6 Open in the ThemeCAD Web UI (visual inspection & editing)

The exact same `theme.themecad.js` file opens directly in `https://pcad.cognotik.com/`:

- Click **Open…** or drag-and-drop `theme.themecad.js` onto the viewport, **or**
- Pass a URL parameter: `https://pcad.cognotik.com/?src=<url-to-theme.themecad.js>` (also accepts `?js=`, `?theme=`, `?url=`, `?file=`).

After visual tweaks in the UI, click **Save .js** to export the updated `.themecad.js` module.

---

## 2. The `.themecad.js` Module Format

A ThemeCAD theme module is a standard ES module (`export default { ... }`) using template literals for multi-line content (no JSON escaping). It works in both the browser UI and Node.js — even in repositories without `"type": "module"` in `package.json`.

```js
export default {
  // Project title (used in UI title, guide header, and manifest metadata)
  project: 'My Site',

  // Output paths (relative to this file) and CSS emitter options
  output: {
    css: 'tokens.css', // Realized CSS custom properties
    manifest: 'themes.js', // JS theme manifest for extensible switching
    tokens: 'tokens.json', // Optional: W3C Design Tokens JSON
    guide: 'integration.md', // Optional: markdown integration guide
    prefix: 'color-', // Custom property prefix -> --color-<kebab-token>
    format: 'oklch', // 'oklch' | 'oklab' | 'rgb' | 'hex'
    scope: ':root', // Base CSS selector
    switchMode: ['media', 'attribute'], // Any subset of 'media', 'attribute', 'class'
    defaultTheme: 'light', // Theme emitted in base scope (default: first theme)
    fallback: false, // true -> prepend rgb() fallback before oklch()/oklab()
  },

  // Point-CAD constraint sketch (PCS) — see the Language Guide (language.md)
  pcad: `
space oklab
units none deg
gamut srgb
...
`,

  // Optional: live preview markup & CSS shown in the UI Preview window
  preview: {
    html: `<h2>My Site</h2><p>Body text on <code>canvas</code>.</p>`,
    css: `body { background: var(--color-canvas); color: var(--color-text); }`,
  },

  // Optional: markdown migration notes & evidence (shown in UI Handoff panel & guide)
  doc: {
    summary: `...`,
    replacements: `...`,
    plumbing: `...`,
    alpha: `...`,
    skip: `...`,
    order: `...`,
    findings: `...`,
    inventory: `...`,
    tokenMap: `...`,
    relations: `...`,
    expected: `...`,
  },
};
```

**Notes:**

- `export default () => ({ ... })` (sync or async) and named exports (`export const pcad = ...`) are also supported.
- Token names in `pcad` are `camelCase`; emitted CSS variables are kebab-cased (`surface1` -> `--color-surface-1`, `textMuted` -> `--color-text-muted`).

---

## 3. CLI Reference

```bash
node themecad.mjs <command> <input> [options]
```

| Command                    | Description                                                              |
| -------------------------- | ------------------------------------------------------------------------ |
| `solve <input>`            | Parse, solve all themes, and write CSS + JS manifest (default command).  |
| `inspect <input>`          | Solve and inspect tokens & unmet constraints without writing files.      |
| `init [file.themecad.js]`  | Scaffold a starter two-theme `.themecad.js` file.                        |
| `convert <input> [out.js]` | Convert `.pcad`, `.tcad`, or legacy `.html` harness into `.themecad.js`. |

`<input>` may be a local path (`.themecad.js`, `.mjs`, `.js`, `.pcad`, `.tcad`, `.json`, `.html`) or an `http(s)://` URL.

### Options

| Flag                   | Description                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `-o, --out <path>`     | Override CSS output path (default: `output.css` or `<stem>-tokens.css`).             |
| `--manifest [path]`    | Override JS manifest output path (default: `output.manifest` or `<stem>-themes.js`). |
| `--no-manifest`        | Skip writing the JS theme manifest.                                                  |
| `--stdout`             | Print generated CSS to stdout instead of writing CSS or manifest files.              |
| `--tokens [path]`      | Also write W3C Design Tokens JSON.                                                   |
| `--guide [path]`       | Also write markdown integration guide.                                               |
| `--all`                | Write CSS, JS manifest, tokens JSON, and markdown guide.                             |
| `--prefix <str>`       | Override CSS custom property prefix (default: `color-`).                             |
| `--format <fmt>`       | Override colour format: `oklch`, `oklab`, `rgb`, or `hex`.                           |
| `--scope <sel>`        | Override base selector (default: `:root`).                                           |
| `--switch-mode <list>` | Comma-separated switching modes: `media`, `attribute`, `class`.                      |
| `--default-theme <id>` | Override default theme emitted in base scope.                                        |
| `--fallback`           | Prepend an `rgb()` fallback before `oklch()` / `oklab()`.                            |
| `--max-iterations <n>` | Override Gauss-Newton iteration limit.                                               |
| `--tolerance <n>`      | Override Gauss-Newton convergence tolerance.                                         |
| `--json`               | Emit structured JSON report to stdout (recommended for agents).                      |
| `--check`, `--dry-run` | Solve and report without writing any files.                                          |
| `--strict`             | Exit with code `1` if `unmetCount > 0` (parse errors always exit `1`).               |

### `--json` Output Schema

```json
{
  "ok": true,
  "input": "/abs/path/theme.themecad.js",
  "kind": "js",
  "project": "My Site",
  "converged": true,
  "iterations": 38,
  "residualNorm": 4.2e-7,
  "unknowns": 39,
  "rank": 39,
  "unmetCount": 0,
  "themes": {
    "light": {
      "unmetCount": 0,
      "unmet": [],
      "tokens": {
        "canvas": {
          "property": "--color-canvas",
          "role": "anchor",
          "value": "oklch(98% 0.005 90)",
          "hex": "#faf8f5"
        }
      }
    }
  },
  "filesWritten": ["/abs/path/tokens.css", "/abs/path/themes.js"]
}
```

When `unmetCount > 0`, each item in `themes.<name>.unmet` reports `{ id, type, points, measure, target, residual }`.

---

## 4. Extensible Theme Collections via `themes.js`

By default, `solve` emits a zero-dependency ES module manifest (`output.manifest`, e.g. `themes.js`) alongside `tokens.css`. This lets your application support an **extensible theme collection** (light, dark, dim, midnight, highContrast, paper, seasonal themes, etc.) without hardcoding theme names or preview colours in app code.

### Manifest Exports

- `project`, `defaultTheme`, `prefix`, `scope`, `switchMode`, `css` — emitter metadata.
- `themes` — ordered array of theme descriptors:
  ```js
  {
    id: 'highContrast',
    label: 'High Contrast',       // humanised display label
    colorScheme: 'dark',          // 'light' | 'dark' inferred from canvas lightness
    isDefault: false,
    attribute: 'highContrast',    // data-theme="..." value
    className: 'theme-highContrast',
    swatches: {
      canvas: '#030406',
      surface: '#0a0d12',
      text: '#fcfcfd',
      brand: '#e3d51a',
      accent: '#bda2e8',
    },
    tokens: {
      '--color-canvas': 'oklch(7% 0.002 266)',
      // ...every exported CSS custom property
    },
  }
  ```
- `themeIds` — array of all theme IDs.
- `getTheme(id)` — look up a theme descriptor by ID.
- `applyTheme(id, root = document.documentElement)` — applies `data-theme` / `.theme-<id>` and sets `root.style.colorScheme` so native form controls and scrollbars match. Pass `null`, `''`, or `'system'` to clear overrides and follow `prefers-color-scheme`.

### Wiring a Dynamic Theme Picker

```js
import { themes, defaultTheme, applyTheme } from './themes.js';

const select = document.querySelector('#theme-picker');
for (const t of themes) {
  const opt = document.createElement('option');
  opt.value = t.id;
  opt.textContent = t.label;
  select.append(opt);
}

const saved = localStorage.getItem('theme') || defaultTheme;
select.value = saved;
applyTheme(saved);

select.addEventListener('change', () => {
  localStorage.setItem('theme', select.value);
  applyTheme(select.value);
});
```

Whenever you add a new `theme` block to `theme.themecad.js` and re-run `solve`, both `tokens.css` and `themes.js` update together automatically.

---

## 5. Design Direction: Demand Bold, Colour-Theory-Driven Variety

**Do not settle for timid gray-and-blue clones.** The entire point of parametric colour-theory optimization in OKLab is that the solver automatically enforces WCAG AAA/AA contrast (`contrast >= 7`, `>= 4.5`, `>= 3`) and sRGB gamut safety (`gamut srgb`) — which frees you to design **bold, expressive, deeply chromatic themes** that would be risky or tedious to hand-tune.

When implementing themes for an application, follow these creative standards:

1. **Avoid the "five shades of slate + blue" trap.** Shipping only `dark`, `light`, `dim`, and `midnight` where every canvas has `C < 0.015` and every brand colour is blue/cyan wastes the solver. Include classic `dark`, `light`, and `highContrast` for utility, then push into **distinct hue families, temperatures, and moods** across both dark and light polarities (aim for **6–12 genuinely distinct themes**).
2. **Use expressive chromatic canvases (`C = 0.025–0.07`).** Tinted dark and light canvases feel rich and atmospheric while staying effortless to read when `text` and `textMuted` are solved against them:
   - _Dark chromatic ideas:_ Prussian **Blueprint** (`H ~ 250°, C ~ 0.065`), Botanical **Forest** (`H ~ 155°, C ~ 0.04`), Ultraviolet **Synthwave** (`H ~ 292°, C ~ 0.06`), Velvet **Rosewood** (`H ~ 348°, C ~ 0.05`), Twilight **Solstice** (`H ~ 312°, C ~ 0.05`), Retro **Amber CRT** (`H ~ 68°, C ~ 0.025`).
   - _Light chromatic ideas:_ Sunbaked **Terracotta** (`H ~ 68°, C ~ 0.032`), Kyoto **Matcha** (`H ~ 128°, C ~ 0.028`), Blush **Sakura** (`H ~ 14°, C ~ 0.022`), Warm **Paper / Ochre** (`H ~ 85°, C ~ 0.025`).
3. **Express real colour-theory harmonies with `dH` constraints.** Every theme should include a distinct secondary `accent` token solved by hue relationship from `brand` — complementary (`±180°`), split-complementary (`±145–160°`), or triadic (`±120°`) — rather than recycling the same hue everywhere.
4. **Theme _all_ visual surfaces — including canvases, SVGs, diagrams, and charts.** Don't stop at headers and buttons. Wire grids, major axes, strokes, active/selected geometry, data series, badges, and status indicators to your solved tokens (`--color-brand`, `--color-accent`, `--color-success`, `--color-warning`, `--color-danger`, and `color-mix(in oklab, ...)`), so switching themes transforms the entire visual experience.
5. **Audit swatch diversity before shipping.** Inspect the generated `swatches` in `themes.js`. If several themes share the same canvas hue or brand hue, differentiate them until every theme has an unmistakable identity at a glance.

---

## 6. Onboarding Workflows

### Workflow A: Creating a New Theme Collection from Scratch

1. Choose **2–3 anchors** (`canvas`, `brand`, optionally a secondary brand) and **1–2 orientation points** (`warmth` for surface tint, `readingGray` for tinted-neutral text/border hue & chroma).
2. Declare **derived tokens** (`surface1`, `surface2`, `surface3`, `text`, `textMuted`, `border`, `link`, `accent`, `onBrand`, `success`, `warning`, `danger`).
3. Express design rules as constraints (see the [Language Guide](./language.md)):
   - Even lightness steps on surfaces (`dL`, `lock H`, `lock C`)
   - WCAG contrast floors (`>= 7` AAA body text, `>= 4.5` AA text/links/muted/accents/status, `>= 3` borders/UI)
   - Hue relationships for secondary accents & status colours (`dH`, `lock H`)
4. Author a **varied, expressive set of themes** (`dark`, `light`, `highContrast`, plus chromatic dark and light themes across distinct hue families — see §5). Always seed derived tokens on the light side of a dark canvas and the dark side of a light canvas, and watch for the `±180°` wrap-around when choosing `dH` seeds.
5. Run `node .themecad/themecad.mjs solve theme.themecad.js --strict --json` and verify `unmetCount === 0`.

### Workflow B: Migrating an Existing Site's CSS

1. **Inventory** every colour literal across the site's stylesheets, inline styles, and SVG/canvas drawing layers (`color`, `background`, `border`, `outline`, `fill`, `stroke`, custom properties). Separate alpha (`rgba(0,0,0,.12)` -> colour + alpha).
2. **Normalise to OKLCH** and **cluster** colours within `ΔE_ok <= 0.02`.
3. **Detect existing themes** (`prefers-color-scheme`, `[data-theme=...]`, `.dark`). Preserve the existing scheme(s) accurately as the default, then **expand the collection** with bold, colour-theory-driven companion themes (see §5) using anchor/orientation/variable overrides and derived seeds.
4. **Assign roles** (`anchor`, `orientation`, `derived`) and seed derived points with observed default-theme values so the solver preserves the existing design while fixing any failing contrast floors.
5. **Write `theme.themecad.js`**, run `solve --strict --json`, compare `themes.<name>.tokens` against observed colours, and rewrite stylesheets and drawing/SVG styles to use `var(--color-...)`.
   - Translucent uses: `color-mix(in oklab, var(--color-X) 40%, transparent)`.
   - Leave `currentColor`, `transparent`, pure shadows/scrims, and third-party widgets literal.

---

## 7. Worked Example (`site.themecad.js`)

```js
export default {
  project: 'Acme Docs',

  output: {
    css: 'tokens.css',
    manifest: 'themes.js',
    prefix: 'color-',
    format: 'oklch',
    scope: ':root',
    switchMode: ['media', 'attribute'],
    defaultTheme: 'light',
    fallback: false,
  },

  pcad: `space oklab
units none deg
gamut srgb

var stepL   = -0.04
var mutedC  = 4.5   locked
var accentC = 0.12  shared

# inputs
point canvas      at oklch(98% 0.005 90)   anchor
point brand       at #3b5bdb               anchor
point warmth      at oklch(70% 0.06 70)    orientation
point readingGray at oklch(50% 0.01 260)   orientation

# outputs
point surface1  at oklch(94% 0.006 88)  derived
point surface2  at oklch(90% 0.007 86)  derived
point text      at oklch(25% 0.01 260)  derived
point textMuted at oklch(45% 0.01 260)  derived
point border    at oklch(70% 0.01 260)  derived
point accent    at oklch(60% 0.12 80)   derived
point link      at oklch(45% 0.15 262)  derived

# surfaces
dL canvas surface1 = stepL
dL surface1 surface2 = stepL
lock H warmth surface1 surface2 weight 0.3
lock C surface1 surface2
dC canvas surface2 = 0.008

# reading family
lock H readingGray text textMuted border
lock C readingGray text textMuted border
contrast text canvas      >= 7
contrast textMuted canvas >= mutedC
contrast border canvas    >= 3
distance canvas text      -> min weight 0.05
distance canvas textMuted -> min weight 0.05
distance canvas border    -> min weight 0.05

# accents & links
dH brand accent = 180
lock L brand accent
C accent = accentC
contrast accent canvas >= 3
lock H brand link
contrast link canvas >= 4.5
distance link brand -> min

theme light {
  canvas at oklch(98% 0.005 90)
  brand  at #3b5bdb
}
theme dark {
  canvas      at oklch(16% 0.01 260)
  brand       at oklch(72% 0.14 262)
  warmth      at oklch(40% 0.03 260)
  readingGray at oklch(85% 0.01 260)
  var stepL = 0.035
  text      at oklch(92% 0.01 260)
  textMuted at oklch(75% 0.01 260)
  border    at oklch(42% 0.01 260)
  link      at oklch(80% 0.12 262)
}

solver gauss-newton iterations 200 tolerance 1e-6`,

  preview: {
    html: `<h2>Acme Docs</h2>
<p>Body text on <code>canvas</code>. <span class="muted">Muted caption.</span> <a href="#">Inline link</a>.</p>
<div class="card"><b>surface1</b><div class="card"><b>surface2</b></div></div>
<p><span class="btn">Primary action</span></p>`,
    css: `body { margin: 0; padding: 20px; font: 14px/1.5 system-ui, sans-serif; background: var(--color-canvas); color: var(--color-text); }
.muted { color: var(--color-text-muted); }
a { color: var(--color-link); }
.card { background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: 8px; padding: 12px; margin: 12px 0; }
.card .card { background: var(--color-surface-2); }
.btn { display: inline-block; background: var(--color-accent); color: var(--color-canvas); border-radius: 6px; padding: 6px 12px; font-weight: 600; }`,
  },
};
```

---

## 8. Pre-Ship Checklist

- `node .themecad/themecad.mjs solve theme.themecad.js --strict --json` exits `0` with `unmetCount: 0`.
- `tokens.css` is loaded first; no stray colour literals remain outside `tokens.css` — including SVG, canvas, chart, and diagram drawing layers (except intentional shadows/scrims).
- `themes.js` is wired to the app's theme switcher (displaying live swatch chips) so new themes added to `theme.themecad.js` appear automatically.
- The theme collection spans **genuinely varied hues, temperatures, and polarities** (not repetitive gray+blue variants), with expressive chromatic canvases and colour-theory `dH` harmonies.
- Dark/alternate themes have derived seeds on the correct side of `canvas`.
- `gamut srgb` is enabled and all anchors are in-gamut.

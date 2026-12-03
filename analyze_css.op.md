---
specifies: theme.themecad.js
related:
  - *.css
  - **/*.css
---

# Operation: derive a constraint-solved colour theme from the existing CSS

**Input.** Every stylesheet matched by `related`. HTML files in the same tree may be
read for context (which selectors sit on which backgrounds) but are not edited.

**Output.** Three files written next to the stylesheets (no HTML harness app needed):

1. `theme.themecad.js` — a standard ES module (`export default { ... }`) containing the project configuration, emitter options, Point-CAD constraint sketch (`pcad`), live preview templates (`preview.html` / `preview.css`), and migration/evidence notes (`doc`).
2. `tokens.css` (or the path declared in `output.css`) — the realized CSS custom properties generated directly on disk by running the ThemeCAD Node.js CLI on `theme.themecad.js`.
3. `themes.js` (or the path declared in `output.manifest`, defaulting to `<stem>-themes.js`) — an ES module manifest summarizing every available theme (`id`, `label`, `colorScheme`, `isDefault`, `attribute`, `className`, hex `swatches`, and `tokens`) plus an `applyTheme(id)` helper. This is how the host app supports an **extensible theme collection**: adding a new `theme` block to `theme.themecad.js` and re-running the CLI updates both `tokens.css` and `themes.js` so the app's theme switcher picks up new themes automatically with zero hardcoded theme names.

The exact same `theme.themecad.js` file can also be opened interactively in the ThemeCAD Web UI (`https://pcad.cognotik.com/`) either via the **Open…** button / drag-and-drop or via a URL parameter (`https://pcad.cognotik.com/?src=<url-to-theme.themecad.js>`).

For the full website documentation (readable by humans and agents in Markdown or HTML), see:

- **Onboarding & CLI reference:** `https://pcad.cognotik.com/onboarding.md` (`https://pcad.cognotik.com/onboarding.html`)
- **Language guide (PCS):** `https://pcad.cognotik.com/language.md` (`https://pcad.cognotik.com/language.html`)

### Field map

| module field (§3)                                                                                                                 | in the ThemeCAD UI                  | in the Node.js CLI / guide                                |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------- |
| `pcad`                                                                                                                            | **Script** window                   | Parsed & solved to CSS, JS manifest, tokens; §10 of guide |
| `project`, `output` (`css`, `manifest`, `tokens`, `guide`, `prefix`, `format`, `scope`, `switchMode`, `defaultTheme`, `fallback`) | **Handoff › Project & emitter**     | Output file paths & `emitCSS` / `emitManifestJS` options  |
| `preview.html`, `preview.css`                                                                                                     | **Preview** window, HTML / CSS tabs | §11 of guide                                              |
| `doc.summary`, `doc.replacements`, `doc.plumbing`, `doc.alpha`, `doc.skip`, `doc.order`, `doc.findings`                           | **Handoff › Migration guide**       | §1, §4 – §9 of guide                                      |
| `doc.inventory`, `doc.tokenMap`, `doc.relations`, `doc.expected`                                                                  | **Handoff › Evidence**              | Appendix A – D of guide                                   |

This operation does **not** rewrite existing stylesheets unless requested; it produces `theme.themecad.js`, its solved `tokens.css`, and its `themes.js` manifest.

---

## 1. Principles

- **Fidelity first, improvement second.** The sketch must reproduce the _existing_ design: every derived colour is seeded with the value observed in the CSS, and every rule written down is one that already holds in the CSS within tolerance (§2.6). Rules that the existing CSS _violates_ (typically contrast floors) are still written — that is the point of the exercise — and listed in `doc.findings`.
- **Few anchors, many derivations.** State only what a designer actually chooses (`canvas`, `brand`, and one or two orientation points). Everything else is derived. A colour is an anchor only if it cannot be reproduced (`ΔE_ok <= 0.02`) from other points by a justified rule.
- **Perceptual units.** All reasoning is done in OKLab / OKLCH. Lightness steps, hue families, and chroma matches are judged there, never on RGB bytes.
- **Accessibility as constraints, not comments.** Every text/background pair gets a `contrast` (WCAG 2.x) floor (`7` for AAA body text, `4.5` for AA text/links/muted, `3` for borders/icons/large text).
- **Gamut-safe.** `gamut srgb` stays on; the emitter must never clip.
- **Verify with the CLI before finishing.** Run `themecad.mjs solve theme.themecad.js --strict --json` and ensure `unmetCount === 0` (or document any unavoidable conflict in `doc.findings`).

---

## 2. Procedure

Work through the steps in order, then assemble `theme.themecad.js` and solve it with the Node.js CLI (§2.10).

### 2.1 Inventory the colours

Scan every matched stylesheet. Extract each colour literal with its context:
`literal`, `file:line`, `selector`, `property`, `alpha` (separate from colour), `theme context` (`prefers-color-scheme`, `[data-theme=…]`, `.dark`, or _none_), `state` (`:hover`, `:focus`, `:disabled`, or _rest_), and `via` (`var(--x)` chain). Include unused custom properties; count `currentColor` and `transparent` separately.

### 2.2 Normalise to OKLCH

Convert every literal to `oklch(L% C H)` (`L` to 3 decimals, `C` to 5 decimals, `H` to 2 decimals). Record `L`, `C`, `H`, linear-sRGB luminance `Y`, and whether `C < 0.02` (near-neutral).

### 2.3 Cluster and count

Merge literals whose `ΔE_ok <= 0.02`. Count occurrences per property class (text / background / border / other) and per theme context. Each cluster becomes a token candidate.

### 2.4 Detect themes

- **Two or more schemes found** -> one `theme` block each (`light`, `dark`, …), preserving the CSS switching mechanism (`media`, `attribute`, `class`).
- **One scheme found** -> emit that from data, and **propose** a companion theme (e.g. `dark`) using only anchors, orientation overrides, and derived seeds; mark `# proposed` and record in `doc.findings`.

### 2.5 Assign roles and names

| token         | typical evidence                                                 | usual role    |
| ------------- | ---------------------------------------------------------------- | ------------- |
| `canvas`      | `background` of `html`/`body`                                    | `anchor`      |
| `brand`       | primary button background, logo colour, link hue                 | `anchor`      |
| `surface1..n` | container backgrounds differing from `canvas` mostly in `L`      | `derived`     |
| `text`        | body `color` (highest-contrast foreground)                       | `derived`     |
| `textMuted`   | secondary `color` (`.muted`, captions, placeholders)             | `derived`     |
| `border`      | `border-color`, dividers, `outline-color` at rest                | `derived`     |
| `link`        | `a { color }`                                                    | `derived`     |
| `accent`      | call-to-action / highlight not equal to `brand`                  | `derived`     |
| `*Hover`      | `:hover` / `:active` variant                                     | `derived`     |
| `warmth`      | _not in CSS_ — hue surfaces lean toward                          | `orientation` |
| `readingGray` | _not in CSS_ — hue and chroma shared by text, muted text, border | `orientation` |

Roles: `anchor` (fixed, exported), `orientation` (fixed, not exported), `derived` (free, exported), `helper` (free, not exported). Token names are `camelCase`; the emitter kebab-cases them (`textMuted` -> `--color-text-muted`).

### 2.6 Derive the relations

Keep each candidate rule only if it holds within tolerance in every theme found (or is an accessibility floor):

| relation                         | tolerance                | PCS                                              |
| -------------------------------- | ------------------------ | ------------------------------------------------ |
| even lightness ramp              | ±0.01 in `L`             | `dL A B = stepL`                                 |
| hue family                       | ±5° (±10° if `C < 0.05`) | `lock H ref A B C`                               |
| equal chroma                     | ±0.005                   | `lock C ref A B`                                 |
| equal lightness                  | ±0.01                    | `lock L A B`                                     |
| complementary / analogous accent | ±10°                     | `dH brand accent = 180`                          |
| chroma offset                    | ±0.005                   | `dC A B = value`                                 |
| near-neutral family              | —                        | `lock C readingGray text textMuted border`       |
| text/background contrast         | floor <= intent          | `contrast text canvas >= 7` (or `4.5`, `3`)      |
| "as close as allowed"            | —                        | `distance canvas text -> min weight 0.05`        |
| hover/active variant             | ±0.01                    | `lock H a b`, `lock C a b`, `dL a b = hoverStep` |
| shared chroma across themes      | —                        | `var accentC shared`, `C accent = accentC`       |

### 2.7 Choose variables

```pcad
var stepL   = -0.04            # per theme: dark themes usually use a positive step
var mutedC  = 4.5   locked     # contrast floor for secondary text
var accentC = 0.12  shared     # one unknown shared across all themes
```

### 2.8 Write the sketch (`pcad`)

- Start with `space oklab`, `units none deg`, `gamut srgb`.
- Seed derived points with observed light-theme values.
- In `theme dark { ... }`, override anchors/orientations/variables and **seed derived points on the light side** (`text`, `textMuted`, `border`, `link`) so contrast floors solve from the correct side.
- End with `solver gauss-newton iterations 200 tolerance 1e-6`.

### 2.9 Write the preview (`preview.html`, `preview.css`)

- Raw HTML body markup and raw CSS (no markdown fences) inside template literals.
- Exercise every exported token in its typical pairing using `var(--color-<token>, <observed>)`.

### 2.10 Assemble `theme.themecad.js` and solve via Node.js CLI

Write `theme.themecad.js` (see §3 and §5), then fetch and run the zero-dependency ThemeCAD CLI:

```bash
mkdir -p .themecad
curl -fsSL https://pcad.cognotik.com/themecad.mjs -o .themecad/themecad.mjs
node .themecad/themecad.mjs solve theme.themecad.js --strict --json
```

Inspect the JSON report:

- Verify `ok: true` and `unmetCount: 0`.
- Review `themes.<name>.tokens` against the observed colours.
- Confirm `filesWritten` includes both the generated CSS file (e.g. `tokens.css`) and the generated JS theme manifest (e.g. `themes.js`).
- Pass `--tokens` or `--guide` (or `--all`) if W3C Design Tokens JSON or a markdown integration guide are also desired, or `--no-manifest` if the manifest is not needed.

### 2.11 Extensible theme collection via the JS manifest (`themes.js`)

The CLI emits a zero-dependency ES module manifest (`output.manifest`, defaulting to `<stem>-themes.js`) alongside `tokens.css`. It exports:

- `project`, `defaultTheme`, `prefix`, `scope`, `switchMode`, `css` — emitter metadata.
- `themes` — ordered array of theme descriptors, each with:
  - `id` (`"light"`, `"dark"`, `"dim"`, `"paper"`, …) and humanised `label` (`"High Contrast"` for `highContrast`),
  - `colorScheme` (`"light"` or `"dark"`, inferred from solved `canvas` lightness),
  - `isDefault`, `attribute` (`data-theme` value), and `className` (`.theme-<id>`),
  - `swatches` (`{ canvas, surface, text, brand, accent }` in `#rrggbb` hex for theme-picker chips),
  - `tokens` (map of `--<prefix><token>` -> formatted colour value).
- `themeIds`, `getTheme(id)`, and `applyTheme(id, root?)` — runtime helpers that set `data-theme` / `.theme-<id>` and `root.style.colorScheme` (passing `null` or `'system'` clears overrides to follow `prefers-color-scheme`).

In the host application, render the theme picker dynamically from `themes` instead of hardcoding `light`/`dark`:

```js
import { themes, applyTheme } from './themes.js';

// Populate a <select> or swatch picker from the generated manifest:
for (const t of themes) {
  // t.id, t.label, t.colorScheme, t.swatches.{canvas, surface, text, brand, accent}
}

// Switch themes at runtime (updates data-theme / className + color-scheme):
applyTheme(selectedId);
```

Whenever a new `theme` block is added to `theme.themecad.js` and solved, both `tokens.css` and `themes.js` stay in lockstep automatically.

---

## 3. The JavaScript Theme Module (`theme.themecad.js`)

```js
export default {
  project: 'My App',

  output: {
    css: 'tokens.css',
    manifest: 'themes.js', // JS theme manifest for extensible theme switching
    tokens: 'tokens.json', // optional
    guide: 'integration.md', // optional
    prefix: 'color-',
    format: 'oklch', // 'oklch' | 'oklab' | 'rgb' | 'hex'
    scope: ':root',
    switchMode: ['media', 'attribute'], // 'media' | 'attribute' | 'class'
    defaultTheme: 'light',
    fallback: false,
  },

  pcad: `...`,

  preview: {
    html: `...`,
    css: `...`,
  },

  doc: {
    summary: `...`, // files scanned, literals, clusters, themes, tokens, findings count
    replacements: `...`, // markdown table: literal | where | property | token | replacement
    plumbing: `...`, // stylesheet load order, switching mechanism, color-scheme
    alpha: `...`, // color-mix / relative colour rules for translucent uses
    skip: `...`, // currentColor, transparent, shadows, third-party widgets
    order: `...`, // migration order of work
    findings: `...`, // contrast failures, aggressive merges, proposed themes, out-of-gamut
    inventory: `...`, // Appendix A: clustered colour inventory
    tokenMap: `...`, // Appendix B: token -> property -> role -> light/dark values
    relations: `...`, // Appendix C: measured evidence for each rule
    expected: `...`, // Appendix D: expected solver output notes
  },
};
```

---

## 4. PCS Reference

```pcad
space oklab
units none deg
gamut srgb | off

var NAME [= NUMBER] [locked] [shared]

point NAME at LITERAL [anchor | orientation | derived | helper] [label "…"]
  LITERAL := oklch(L% C H) | #rrggbb | rgb(r g b) | hsl(h s% l%) | (L, a, b)

# constraint kinds (arity)
dL A B        (2)   L(B) - L(A)
dC A B        (2)   C(B) - C(A)
dH A B        (2)   shortest signed hue arc A->B in (-180, 180]
L A | C A | H A (1) absolute lightness / chroma / hue
lock L|C|H A B C …  (2+)  share axis value with first point
contrast A B  (2)   WCAG 2.x ratio (symmetric)
apca T B      (2)   APCA Lc (text first, signed)
gamut A       (1)   0 inside sRGB, positive outside
distance A B  (2)   ΔE_ok

# targets & modifiers
KIND pts… (= NUMBER | = VAR | >= NUMBER|VAR | <= NUMBER|VAR | -> min | -> max)
          [weight N] [note "…"] [disabled] [id NAME]

theme NAME {
  NAME at LITERAL                   # anchor/orientation override; derived = seed only
  var NAME = NUMBER
}

solver gauss-newton iterations 200 tolerance 1e-6
```

---

## 5. Worked Example (`theme.themecad.js`)

```js
export default {
  project: 'Sample App',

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

  pcad: `# one colour model, two themes (light found, dark proposed)
space oklab
units none deg
gamut srgb

var stepL   = -0.04                      # surfaces: measured -0.041 / -0.039 / -0.040
var mutedC  = 4.5   locked               # .muted currently 4.9:1 -> AA floor
var accentC = 0.12  shared               # accent saturation identical in every theme

# ---- inputs -------------------------------------------------------------
point canvas      at oklch(98% 0.005 90)  anchor           # body background
point brand       at #3b5bdb              anchor           # = oklch(52.556% 0.19879 268.04)
point warmth      at oklch(70% 0.06 70)   orientation      # surfaces drift toward h~85
point readingGray at oklch(50% 0.01 260)  orientation      # text/border hue 258-262, C~0.01

# ---- outputs (seeds = observed light values) ----------------------------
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

# text family: one hue and chroma, lightness decided by contrast
lock H readingGray text textMuted border
lock C readingGray text textMuted border
contrast text canvas      >= 7             # AAA body text
contrast textMuted canvas >= mutedC        # AA
contrast border canvas    >= 3             # UI component minimum
distance canvas text      -> min weight 0.05
distance canvas textMuted -> min weight 0.05
distance canvas border    -> min weight 0.05

# accents
dH brand accent = 180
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
theme dark {                               # proposed: no dark scheme exists in the CSS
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

solver gauss-newton iterations 200 tolerance 1e-6`,

  preview: {
    html: `<h2>Sample page</h2>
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
      'Light UI with blue brand, three nested surfaces, neutral reading text, and complementary accent; dark theme proposed.',
  },
};
```

---

## 6. Pitfalls to check before finishing

- **Hue of near-neutrals.** `lock H` against a colour with `C < 0.02` is numerically meaningless. Take the hue from an orientation point (`readingGray`), never from the gray itself.
- **Objectives moving colours.** `-> min` objectives pull text as close to the canvas as the contrast floor allows. Omit them or pin `L` if darker text is desired.
- **Dark-theme seeds.** Always seed `text`, `textMuted`, `border`, and `link` on the light side of a dark canvas.
- **Missing chroma rule on a ramp.** Pair `lock H` with `lock C` and one `dC canvas …`.
- **Anchors vs. tokens.** An anchor is already exported; do not duplicate it as a derived point.
- **Out-of-gamut anchors.** With `gamut srgb`, use the gamut-mapped value for any out-of-gamut brand colour.
- **Verify with `--strict --json`.** Run `node .themecad/themecad.mjs solve theme.themecad.js --strict --json` and confirm `unmetCount === 0` and valid generated CSS before finishing.

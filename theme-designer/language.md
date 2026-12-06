# ThemeCAD — Language Guide (PCS)

_For humans and AI coding agents._
Complete specification of the Point-CAD Sketch (PCS) constraint language used inside `.themecad.js` modules (`pcad` field) and `.tcad` / `.pcad` files.

- **ThemeCAD Web UI:** `https://pcad.cognotik.com/`
- **ThemeCAD Onboarding & CLI Reference:** `https://pcad.cognotik.com/onboarding.md` ([HTML](./onboarding.html))
- **Point-CAD Language Reference (core PCS / 3D geometry):** `https://pcad.cognotik.com/pointcad-language.md` ([HTML](./pointcad-language.html))
- **Point-CAD CLI Reference:** `https://pcad.cognotik.com/pointcad-cli.md` ([HTML](./pointcad-cli.html))
- **This page (Markdown / HTML):** `https://pcad.cognotik.com/language.md` ([HTML](./language.html))

---

## 1. Mental Model

Instead of picking every hex colour by hand, a ThemeCAD sketch declares:

1. **Points** in perceptual **OKLab / OKLCH** colour space — a few fixed _anchors_ (`canvas`, `brand`) and _orientation points_ (`warmth`, `readingGray`), plus free _derived_ tokens (`surface1`, `text`, `textMuted`, `border`, `link`, `accent`, …).
2. **Variables** — named numbers that can be fixed (`locked`), free per theme, or free and `shared` across all themes.
3. **Constraints** — relationships between points (lightness steps, shared hue/chroma families, WCAG/APCA contrast floors, sRGB gamut bounds, soft proximity objectives).
4. **Themes** (`theme NAME { ... }`) — scenarios that override anchors, orientation points, variables, and seeds while sharing the same structural rules.

A Gauss-Newton least-squares solver adjusts every free point and free variable simultaneously until all constraints are satisfied (residual `-> 0`).

### OKLab / OKLCH Coordinates

- **`L` (Lightness):** `0` (black) to `1` (white). In `oklch(L% C H)` literals, `L%` is a percentage (`0%`..`100%`), while numeric constraints (`L`, `dL`, variables) use the `0..1` scale (e.g. `0.98` = `98%`, `-0.04` = `-4%`).
- **`C` (Chroma):** `>= 0` (typically `0` for pure gray up to `~0.32` for vivid sRGB colours).
- **`H` (Hue):** degrees in `[0, 360)`. Hue differences (`dH`) are measured along the shortest signed arc in `(-180, 180]`.
- **`(L, a, b)`:** Cartesian OKLab coordinates (`L` in `0..1`, `a` green–red, `b` blue–yellow).

---

## 2. Syntax & Literals

- **Line-oriented:** one statement per line. Blank lines are ignored.
- **Comments:** `# ...` to end of line.
- **Identifiers:** `[A-Za-z_][A-Za-z0-9_]*`. Avoid reserved keywords (`space`, `units`, `var`, `point`, `theme`, `scenario`, `gamut`, `project`, `template`, `output`, `def`, `solver`, `view`, `at`, `locked`, `shared`, `weight`, `note`, `disabled`, `enabled`, `id`, `min`, `max`).
- **Strings:** double-quoted `"..."` (supports `\"`, `\\`, `\n`).
- **Numbers:** signed decimals or scientific notation (`-0.04`, `4.5`, `1e-6`).

### Colour Literals

Anywhere a point position is expected (`point NAME at LITERAL` or inside `theme NAME { NAME at LITERAL }`), PCS accepts:

| Format          | Example                                | Notes                                            |
| --------------- | -------------------------------------- | ------------------------------------------------ |
| OKLCH           | `oklch(98% 0.005 90)`                  | `L` in `%` (or `0..1`), `C >= 0`, `H` in degrees |
| Hex             | `#3b5bdb` or `#36c`                    | 6-digit or 3-digit sRGB hex                      |
| RGB             | `rgb(59 91 219)` or `rgb(59, 91, 219)` | Channels `0..255`                                |
| HSL             | `hsl(228 69% 55%)`                     | Hue in degrees, `s%`, `l%`                       |
| Cartesian OKLab | `(0.525, -0.02, -0.19)`                | Raw `(L, a, b)` tuple                            |

---

## 3. Header & Metadata Statements

Place these at the top of the sketch:

```pcad
space oklab
units none deg
gamut srgb
```

| Statement                                                                                                                                              | Purpose                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `space oklab`                                                                                                                                          | Selects perceptual OKLab space (enables all colour literals and colour constraints).                                                 |
| `units none deg`                                                                                                                                       | Declares distance unit (`none`) and angle unit (`deg`).                                                                              |
| `gamut srgb \| off`                                                                                                                                    | When `srgb`, automatically adds `gamut P <= 0` for every exported point (`anchor` and `derived`) so emitted colours never clip sRGB. |
| `project "Name"`                                                                                                                                       | Sets project title metadata (overridden by `project` in `.themecad.js`).                                                             |
| `template html "preview.html"`                                                                                                                         | External preview HTML path (for standalone `.tcad` / `.pcad` files).                                                                 |
| `template css "preview.css"`                                                                                                                           | External preview CSS path (for standalone `.tcad` / `.pcad` files).                                                                  |
| `output css "tokens.css" [prefix "color-"] [format oklch\|oklab\|rgb\|hex] [scope ":root"] [switching "media,attribute"] [default <theme>] [fallback]` | Declares CSS output path and emitter options (overridden by `output` in `.themecad.js`).                                             |
| `output manifest "themes.js"`                                                                                                                          | Declares JS theme manifest output path.                                                                                              |
| `output tokens "tokens.json"`                                                                                                                          | Declares W3C Design Tokens JSON output path.                                                                                         |
| `output guide "integration.md"`                                                                                                                        | Declares markdown integration guide output path.                                                                                     |

---

## 4. Variables

```pcad
var NAME [= NUMBER] [locked] [shared]
```

| Modifier | Behaviour                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| _(none)_ | **Free, per theme:** the solver may adjust this variable independently in each theme, starting from its initial value.                   |
| `locked` | **Fixed constant:** the solver never changes it. Can still be overridden per theme with `var NAME = NUMBER` inside a `theme` block.      |
| `shared` | **Free, shared across all themes:** one unknown solved jointly across every theme (e.g. consistent accent chroma across light and dark). |

**Examples:**

```pcad
var stepL   = -0.04          # free per-theme surface lightness step
var mutedC  = 4.5   locked   # constant AA contrast floor
var accentC = 0.12  shared   # solved once for all themes
```

---

## 5. Points & Roles

```pcad
point NAME at LITERAL [anchor | orientation | derived | helper] [label "…"]
```

| Role          | Solver    | Exported to CSS / Manifest | Typical Use                                                                             |
| ------------- | --------- | -------------------------- | --------------------------------------------------------------------------------------- |
| `anchor`      | **Fixed** | **Yes**                    | Designer-chosen inputs: `canvas`, `brand`                                               |
| `orientation` | **Fixed** | **No**                     | Reference hue/chroma points: `warmth`, `readingGray`                                    |
| `derived`     | **Free**  | **Yes**                    | Solved tokens: `surface1..n`, `text`, `textMuted`, `border`, `link`, `accent`, `*Hover` |
| `helper`      | **Free**  | **No**                     | Intermediate solver scaffolding (rare)                                                  |

- If omitted, the default role is `derived` (free, exported).
- The `LITERAL` on a `derived` point is its **seed** (starting guess for the solver). Good seeds guide the solver to the intended branch (e.g. light text on dark canvas).
- Exported CSS variable names are `--<prefix><kebab-name>`: e.g. `textMuted` -> `--color-text-muted`, `surface1` -> `--color-surface-1`.

---

## 6. Constraint Kinds

All colour constraints require `space oklab`.

| Kind       | Syntax               | Arity | Unit    | Definition                                                       |
| ---------- | -------------------- | ----- | ------- | ---------------------------------------------------------------- |
| `dL`       | `dL A B`             | 2     | `0..1`  | Signed lightness difference `L(B) - L(A)`                        |
| `dC`       | `dC A B`             | 2     | chroma  | Signed chroma difference `C(B) - C(A)`                           |
| `dH`       | `dH A B`             | 2     | degrees | Shortest signed hue arc `A -> B` in `(-180, 180]`                |
| `L`        | `L A`                | 1     | `0..1`  | Absolute OKLab lightness of `A`                                  |
| `C`        | `C A`                | 1     | chroma  | Absolute OKLCH chroma of `A`                                     |
| `H`        | `H A`                | 1     | degrees | Absolute OKLCH hue of `A` in `[0, 360)`                          |
| `lock L`   | `lock L A B [C ...]` | 2+    | `0..1`  | Locks `L(B) = L(A)`, `L(C) = L(A)`, …                            |
| `lock C`   | `lock C A B [C ...]` | 2+    | chroma  | Locks `C(B) = C(A)`, `C(C) = C(A)`, …                            |
| `lock H`   | `lock H A B [C ...]` | 2+    | degrees | Locks `H(B) = H(A)`, `H(C) = H(A)`, …                            |
| `contrast` | `contrast A B`       | 2     | ratio   | WCAG 2.x contrast ratio (`1..21`), symmetric                     |
| `apca`     | `apca TEXT BG`       | 2     | Lc      | APCA lightness contrast (text first; negative for light-on-dark) |
| `gamut`    | `gamut A <= 0`       | 1     | linear  | `0` inside sRGB gamut, positive outside                          |
| `distance` | `distance A B`       | 2     | ΔE_ok   | Euclidean distance in OKLab between `A` and `B`                  |

---

## 7. Targets & Modifiers

Every constraint pairs a measure with a target and optional trailing modifiers:

```pcad
KIND pts… TARGET [weight N] [note "…"] [disabled] [id NAME]
```

### Target Forms

| Target              | Syntax                  | Meaning                                                        |
| ------------------- | ----------------------- | -------------------------------------------------------------- |
| Equality (number)   | `= 0.04`                | Exact value (`measure - target = 0`)                           |
| Equality (variable) | `= stepL`               | Matches named `var`                                            |
| Lower bound         | `>= 4.5` or `>= mutedC` | Hinge inequality: residual is `0` whenever `measure >= target` |
| Upper bound         | `<= 0` or `<= maxL`     | Hinge inequality: residual is `0` whenever `measure <= target` |
| Minimize            | `-> min`                | Soft objective pulling measure toward `0`                      |
| Maximize            | `-> max`                | Soft objective pushing measure higher                          |

### Modifiers

- `weight N` — relative importance (default `1`).
  - Use **small weights (`0.05`–`0.3`)** on soft `-> min` / `-> max` objectives so they never overpower hard equalities or contrast floors.
  - Use **larger weights (`5`–`20`)** when pinning a primary property against competing soft constraints.
- `note "..."` — human-readable annotation shown in the UI Constraints panel and reports.
- `disabled` — keeps the constraint in the sketch without feeding it to the solver.
- `id NAME` — explicit constraint identifier.

---

## 8. Themes (Scenarios)

```pcad
theme NAME {
  POINT_NAME at LITERAL
  var VAR_NAME = NUMBER
}
```

(`theme` is syntactic sugar for `scenario`.)

- **Anchors & orientation points** listed in a `theme` block **override** their fixed coordinates for that theme.
- **Variables** listed with `var NAME = NUMBER` **override** the variable's value (or starting seed) for that theme.
- **Derived points** listed in a `theme` block act as **seeds only** — they do not fix the point. Always provide dark-theme seeds for `text`, `textMuted`, `border`, and `link` so contrast inequalities solve on the light side of a dark canvas.
- A trailing role word (`derived`, `anchor`, …) or `label "..."` inside a `theme` block is accepted and ignored, so lines copied from the main model parse unchanged.

---

## 9. Macros, Solver & View Directives

### Macros (`def`)

Reusable constraint groups can be defined with `def`:

```pcad
def hoverPair(base, hover, dLStep) {
  lock H base hover
  lock C base hover
  dL base hover = dLStep
}

hoverPair(brand, brandHover, -0.06)
```

### Solver Settings

```pcad
solver gauss-newton iterations 200 tolerance 1e-6
```

- `iterations N` — maximum Gauss-Newton iterations (default `200`; increase to `400`–`500` for large multi-theme sketches).
- `tolerance T` — residual convergence threshold (default `1e-6`).

### View Directives (UI Viewport)

Used only by the 3D OKLab viewport in the ThemeCAD UI (ignored by the CLI):

```pcad
view camera (300, 250, 400) target (0, 0, 200) up (0, 0, 1) perspective
view grid none show labels axes hide seeds
```

---

## 10. Common Design Patterns

### Even Surface Ramp

```pcad
dL canvas surface1 = stepL
dL surface1 surface2 = stepL
dL surface2 surface3 = stepL
lock H warmth surface1 surface2 surface3 weight 0.3
lock C surface1 surface2 surface3
dC canvas surface3 = 0.01
```

### Neutral Reading Family (WCAG-Driven)

```pcad
lock H readingGray text textMuted border
lock C readingGray text textMuted border
contrast text canvas      >= 7        # AAA body text
contrast textMuted canvas >= 4.5      # AA secondary text
contrast border canvas    >= 3        # UI component contrast
distance canvas text      -> min weight 0.05
distance canvas textMuted -> min weight 0.05
distance canvas border    -> min weight 0.05
```

### Accessible Link Derived from Brand

```pcad
lock H brand link
contrast link canvas >= 4.5
distance link brand -> min
```

### Complementary Accent & On-Accent Text

```pcad
dH brand accent = 180
lock L brand accent
C accent = accentC
contrast accent canvas >= 3
contrast onAccent accent >= 4.5
```

### Hover State

```pcad
lock H brand brandHover
dL brand brandHover = hoverStep
dC brand brandHover = hoverDC
contrast brandHover canvas >= 4.5
```

---

## 11. Pitfalls & Troubleshooting

- **Near-neutral hue (`C < 0.02`):** Hue is numerically unstable near the neutral axis. Always lock gray hues to an `orientation` point (`readingGray`), never to another near-neutral point.
- **Dark-theme contrast solving on the wrong side:** If `text` solves to black on a dark canvas, add a light seed (`text at oklch(92% 0.01 260)`) inside `theme dark { ... }`.
- **Unwanted lightness drift from `-> min`:** `distance canvas text -> min` finds the _lightest_ colour that still passes contrast. If you want deeper/crisper text, omit `-> min` or pin `L text = 0.25`.
- **Surfaces turning overly saturated:** `lock H` alone leaves chroma unconstrained. Pair `lock H` with `lock C` and either `dC canvas surfaceN = ...` or `lock C canvas surface1 ...`.
- **Out-of-gamut anchors:** With `gamut srgb`, `anchor` points are fixed and cannot move inside gamut. Replace out-of-gamut anchor literals with their in-gamut equivalents.
- **Unmet constraints in CLI:** Run `themecad.mjs inspect theme.themecad.js --json` to see each unmet constraint's `type`, `points`, `measure`, `target`, and `residual`.


---

## Continuous Theme Transitions (`path` & CSS `@keyframes`)

You can declare an adaptive interpolation path between themes (scenarios) in `.tcad` / `.pcad`:

```pcad
path dayNight dark -> light tolerance 0.005 residual-tolerance 0.05 max-depth 8
```

Export adaptive CSS `@property` + `@keyframes` stops using the ThemeCAD CLI:

```bash
themecad interpolate theme.tcad --themes dark,light --tolerance 0.01 --out transition.css
```

In the browser UI, open the **Path** panel to refine and scrub continuously between themes while watching the **Preview** panel morph in real time.

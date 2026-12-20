# Point-CAD — CLI Reference

_For humans and AI coding agents._
Everything you need to parse, validate, solve, inspect, sweep parameters on, and convert general Point-CAD constraint sketches (`.pcad`, `.json`) from Node.js — with zero installation.

- **Point-CAD 3D Demo:** `https://pcad.cognotik.com/demo/` ([Open](./demo/index.html))
- **Standalone Point-CAD CLI (Node 18+, zero deps):** `https://pcad.cognotik.com/pointcad.mjs`
- **Point-CAD Language Reference (PCS):** `https://pcad.cognotik.com/pointcad-language.md` ([HTML](./pointcad-language.html))
- **ThemeCAD Onboarding & Theme CLI:** `https://pcad.cognotik.com/onboarding.md` ([HTML](./onboarding.html))
- **ThemeCAD Language Guide (OKLab):** `https://pcad.cognotik.com/language.md` ([HTML](./language.html))
- **This page (Markdown / HTML):** `https://pcad.cognotik.com/pointcad-cli.md` ([HTML](./pointcad-cli.html))

---

## 1. Quick Start

### 1.1 Fetch the standalone CLI

Point-CAD ships a single-file, zero-dependency ES module CLI directly from the website — no `npm install` or `package.json` required:

```bash
mkdir -p .pointcad
curl -fsSL https://pcad.cognotik.com/pointcad.mjs -o .pointcad/pointcad.mjs
```

If you have this repository installed locally, `pointcad` is also registered in `package.json` `bin` (or run `node theme-designer/pointcad-cli.mjs`).

### 1.2 Scaffold a starter 3D sketch

```bash
node .pointcad/pointcad.mjs init bracket.pcad
```

### 1.3 Solve and inspect the result

```bash
node .pointcad/pointcad.mjs solve bracket.pcad --strict --json
```

This parses the sketch, runs the damped Gauss-Newton / Levenberg-Marquardt solver in `euclidean3` (or whatever `space` the sketch declares), checks degrees of freedom and constraint residuals, and prints a structured JSON report.

### 1.4 Write solved coordinates back to `.pcad`, `.json`, or `.csv`

```bash
# Write solved sketch with updated coordinates adopted as seeds
node .pointcad/pointcad.mjs solve bracket.pcad -o bracket.solved.pcad

# Export solved point coordinates to CSV
node .pointcad/pointcad.mjs solve bracket.pcad --format csv --stdout

# Pipe a sketch from stdin
cat bracket.pcad | node .pointcad/pointcad.mjs solve - --json
```

---

## 2. Commands

```bash
node pointcad.mjs <command> <input> [options]
```

| Command                    | Description                                                                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `solve <input>`            | Parse, solve, and print a summary (or `--json` / `--stdout` / `-o <path>`). Default command when omitted.                                                  |
| `inspect <input>`          | Solve and print detailed tables of variables, points, and every constraint residual without writing files. Pass `--no-solve` to evaluate at current seeds. |
| `validate <input>`         | Parse and validate syntax, references, and space/constraint compatibility without running the solver (alias: `check`). Exits `1` on errors.                |
| `convert <input> [output]` | Convert between `.pcad` (PCS), `.json` (Point-CAD JSON document), and `.csv` (point coordinates table).                                                    |
| `init [file.pcad]`         | Scaffold a starter 3D Euclidean parametric `.pcad` sketch.                                                                                                 |

### Supported Inputs

`<input>` may be:

- A local file path: `.pcad`, `.pointcad`, `.tcad`, or `.json` (serialized Point-CAD sketch JSON).
- An `http://` or `https://` URL.
- `-` to read a PCS or JSON sketch from `stdin`.

---

## 3. Options Reference

| Flag                    | Description                                                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `-o, --out <path>`      | Write solved or converted output to `<path>`. Format is inferred from extension (`.pcad`, `.json`, `.csv`) unless `--format` is passed. |
| `--format <fmt>`        | Output format for `-o` or `--stdout`: `pcad`, `json`, or `csv`.                                                                         |
| `--stdout`              | Write emitted `.pcad`, `.json`, or `.csv` directly to stdout (suppresses human summary).                                                |
| `--set <name=val>`      | Override a variable's value before solving. Repeatable (`--set span=120 --set height=70`).                                              |
| `--move <pt=x,y,z>`     | Override a point's seed coordinates before solving. Repeatable (`--move B=120,0,0`).                                                    |
| `--scenario <id\|all>`  | Solve a single scenario ID or `all` (default: `all` when the sketch defines scenarios).                                                 |
| `--primary <id>`        | When solving multiple scenarios, choose which scenario is applied to the top-level sketch output.                                       |
| `--no-adopt`            | Keep original seeds when emitting solved `.pcad` or `.json` (by default, solved values are adopted into the output).                    |
| `--frame <auto\|none>`  | Override rigid-body gauge-fix frame alignment (`auto` centres and aligns unanchored clouds; `none` keeps raw solver coordinates).       |
| `--max-iterations <n>`  | Override the Gauss-Newton iteration limit (default: sketch setting or `200`).                                                           |
| `--tolerance <n>`       | Override the Gauss-Newton convergence tolerance (default: sketch setting or `1e-6`).                                                    |
| `--objective-scale <n>` | Override the solver's weight scale for `-> min` / `-> max` objectives.                                                                  |
| `--no-solve`            | With `inspect`: evaluate constraints at the current seeds without running the solver.                                                   |
| `--json`                | Emit a structured JSON report to stdout (recommended for scripts and AI agents).                                                        |
| `--check`, `--dry-run`  | Solve and report without writing any files.                                                                                             |
| `--strict`              | Exit with code `1` if `unmetCount > 0` (parse errors always exit `1`).                                                                  |
| `-h, --help`            | Print CLI usage help.                                                                                                                   |

---

## 4. Parametric Sweeps & Scenarios

### 4.1 Sweeping variables from the command line

Use `--set` and `--move` to evaluate design variants without editing the source `.pcad` file:

```bash
for span in 80 100 120; do
  node .pointcad/pointcad.mjs solve truss.pcad --set beamLength=$span --strict --json
done
```

### 4.2 Multi-scenario sketches

A single `.pcad` file can declare multiple `scenario` blocks that override fixed points, seeds, or variables while solving the same constraint graph (optionally sharing `shared` free variables across scenarios):

```pcad
space euclidean3
units mm deg

var arm = 60 shared

point O at (0, 0, 0) fixed
point P at (60, 0, 0) fixed
point E at (30, 40, 0)

distance O E = arm
distance P E = arm

scenario narrow { P at (50, 0, 0) }
scenario wide   { P at (90, 0, 0) }
```

Solve all scenarios jointly or pick one:

```bash
node .pointcad/pointcad.mjs solve linkage.pcad --scenario all --json
node .pointcad/pointcad.mjs solve linkage.pcad --scenario wide --format csv --stdout
```

---

## 5. `--json` Output Schema

```json
{
  "ok": true,
  "input": "/abs/path/truss.pcad",
  "kind": "pcad",
  "space": "euclidean3",
  "units": { "length": "mm", "angle": "deg" },
  "solver": "gauss-newton",
  "converged": true,
  "stalled": false,
  "overConstrained": false,
  "underConstrained": false,
  "gaugeFixed": false,
  "iterations": 18,
  "residualNorm": 3.1e-9,
  "equalityNorm": 3.1e-9,
  "objective": 0,
  "unknowns": 7,
  "equations": 6,
  "rank": 6,
  "dof": { "total": 1, "rigid": 1, "real": 0 },
  "unmetCount": 0,
  "unmet": [],
  "points": {
    "A": { "id": "P1", "label": "A", "fixed": true, "seed": [0, 0, 0], "solved": [0, 0, 0] },
    "B": { "id": "P2", "label": "B", "fixed": false, "seed": [100, 0, 0], "solved": [100, 0, 0] }
  },
  "variables": {
    "beamLength": { "id": "V1", "locked": true, "shared": false, "value": 120, "solved": 120 },
    "theta": { "id": "V2", "locked": false, "shared": false, "value": 30, "solved": 36.869898 }
  },
  "constraints": [
    {
      "id": "C1",
      "type": "distance",
      "points": ["A", "B"],
      "scenario": null,
      "implicit": false,
      "measure": 100,
      "target": 100,
      "targetKind": "value",
      "residual": 0,
      "status": "ok"
    }
  ],
  "filesWritten": []
}
```

### Reading the DOF report

- `dof.total`: `unknowns - rank` (total remaining degrees of freedom).
- `dof.rigid`: rigid-body translation/rotation freedoms removed by gauge fixing (`frame auto`).
- `dof.real`: `dof.total - dof.rigid` — genuine under-constraint (slack) in the sketch.
- `overConstrained`: `true` when the solver stalled without driving equality residuals below `tolerance`.

---

## 6. Euclidean 3D Sketch Primer

Point-CAD uses the core PCS language documented in the [Point-CAD Language Reference](./pointcad-language.html). In `space euclidean3` (the default space):

- **Points** live in ℝ³ as `(x, y, z)` tuples, with optional `fixed` / `free` and `label "..."`.
- **Built-in constraints:**
  - `distance A B = <val|var>`, `>=`, `<=`, `-> min`, `-> max`
  - `angle A B C = <deg|var>`, `>=`, `<=`, `-> min`, `-> max` (interior angle at middle point `B`)
- **Macros:** `def name(A, B, ...) { ... }` packages reusable constructions (midpoints, parallelograms, perpendiculars).
- **Spaces:** `pointcad.mjs` also includes the `oklab` extension, so `space oklab` sketches solve without errors; use `themecad.mjs` when you also want CSS custom properties, theme manifests, or W3C design tokens.

```pcad
# roof truss, lengths in mm, angles in degrees
space euclidean3
units mm deg

var beamLength = 120 locked
var theta = 30                      # free: solved from geometry

point A at (0, 0, 0) fixed
point B at (100, 0, 0)
point C at (100, 80, 0)
point D at (0, 0, 50) label "ridge"

distance A B = 100
distance B C = beamLength
distance A C -> min
distance A D -> max weight 0.5
angle A B C = 90
angle B C D = theta weight 2 note "roof pitch"

solver gauss-newton iterations 200 tolerance 1e-6
```

---

## 7. Point-CAD CLI vs. ThemeCAD CLI

| Need                                                                                                                                | CLI        | Standalone Download                      |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------- |
| General 3D geometry / arbitrary `.pcad` or `.json` sketches, DOF analysis, CSV/JSON/PCS export, `--set`/`--move` sweeps             | `pointcad` | `https://pcad.cognotik.com/pointcad.mjs` |
| Colour palettes & `.themecad.js` modules, emitting CSS custom properties, `themes.js` manifests, W3C tokens, and integration guides | `themecad` | `https://pcad.cognotik.com/themecad.mjs` |

---

## Adaptive Scenario Path Interpolation (`interpolate`)

Refine a piecewise-linear keyframe trajectory between scenarios until every segment is linearly interpolable within tolerance:

```bash
pointcad interpolate samples/four-bar.pcad \
  --scenarios crank0,crank60,crank120 \
  --tolerance 0.2 \
  --residual-tolerance 0.25 \
  --format json -o four-bar-path.json
```

Or run a `path` declared inside the sketch:

```bash
pointcad interpolate sketch.pcad --path stroke --format csv --stdout
```

| Flag                                 | Description                                                           |
| ------------------------------------ | --------------------------------------------------------------------- |
| `--path <id>`                        | Use a named `path` statement declared in the sketch.                  |
| `--scenarios <s0,s1,...\|all>`       | Ordered comma-separated scenario IDs (defaults to all scenarios).     |
| `--closed`                           | Close the loop from the last scenario back to the first.              |
| `--tolerance <n>`                    | Maximum point distance deviation from linear interpolation.           |
| `--var-tolerance <n>`                | Maximum free-variable deviation (defaults to `--tolerance`).          |
| `--residual-tolerance <n>`           | Maximum constraint residual at interpolated probe points.             |
| `--max-depth <n>`                    | Maximum bisection depth per leg (default `10`).                       |
| `--max-keyframes <n>`                | Maximum total keyframes (default `256`).                              |
| `--shared <lock\|interpolate\|free>` | Policy for `shared` variables (default `lock`).                       |
| `--format <json\|csv>`               | Output format (JSON `PathResult` or flat CSV keyframe table).         |
| `--strict`                           | Exit with code `1` if any segment exceeds tolerance or is infeasible. |

- `--all-pairs`: Refine all $\binom{M}{2}$ pairwise transitions between scenarios into a complete state-grid JSON (`ScenarioGraphResult`) for arbitrary pair mixing and random-walk playback.

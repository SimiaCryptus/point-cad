# Point-CAD & ThemeCAD CLI Reference

This package ships two zero-dependency Node.js (`>= 22.0.0`, ESM) command-line tools declared in `package.json`:

- **`themecad`** (`./theme-designer/cli.mjs`) — Parse, solve, inspect, interpolate, and emit CSS custom properties, JS theme manifests, W3C Design Tokens JSON, and integration guides from `.themecad.js` / `.mjs` / `.pcad` / `.tcad` / `.json` / legacy `.html` inputs.
- **`pointcad`** (`./theme-designer/pointcad-cli.mjs`) — Parse, validate, solve, inspect, interpolate, and convert general Point-CAD parametric constraint sketches (`.pcad`, `.pointcad`, `.tcad`, `.json`) in Euclidean 3D or any registered point space (including `oklab`).

---

## `themecad` CLI

### Synopsis

```text
themecad <command> <input> [options]
themecad <input> [options]              # shorthand for "themecad solve <input>"
```

`<input>` may be a local file (`.themecad.js`, `.mjs`, `.js`, `.pcad`, `.tcad`, `.json`, or legacy `.html` harness containing `<script id="theme-doc">`) or an `http(s)://` URL.

### Subcommands

| Command                         | Arguments            | Description                                                                                                   |
| :------------------------------ | :------------------- | :------------------------------------------------------------------------------------------------------------ |
| `solve` _(default)_             | `<input>`            | Solve all themes and write CSS custom properties + JS theme manifest (and optionally W3C tokens / guide).     |
| `interpolate` _(alias: `path`)_ | `<input>`            | Adaptively interpolate between themes along a path or all-pairs state grid and emit CSS `@keyframes` or JSON. |
| `inspect`                       | `<input>`            | Solve and print detailed tokens and constraint residuals without writing any files.                           |
| `init`                          | `[file.themecad.js]` | Scaffold a starter `.themecad.js` theme module (default: `theme.themecad.js`).                                |
| `convert`                       | `<input> [out.js]`   | Convert a `.pcad`, `.tcad`, JSON, or legacy `.html` harness into a `.themecad.js` module.                     |

### Options (`themecad`)

| Flag                                             | Default                                        | Description                                                                         |
| :----------------------------------------------- | :--------------------------------------------- | :---------------------------------------------------------------------------------- |
| `-o, --out <path>`                               | module `output.css` or `<stem>-tokens.css`     | Write generated CSS (or JSON for `interpolate` when ending in `.json`) to `<path>`. |
| `--manifest [path]`                              | module `output.manifest` or `<stem>-themes.js` | Write JS theme manifest to `<path>`.                                                |
| `--no-manifest`                                  | —                                              | Skip writing the JS theme manifest.                                                 |
| `--stdout`                                       | `false`                                        | Print generated CSS (or JSON) to `stdout` without writing files.                    |
| `--tokens [path]`                                | `<stem>-tokens.json`                           | Also emit W3C Design Tokens JSON.                                                   |
| `--guide [path]`                                 | `<stem>-integration.md`                        | Also emit a Markdown integration guide.                                             |
| `--all`                                          | `false`                                        | Write CSS, JS manifest, W3C tokens JSON, and Markdown guide.                        |
| `--prefix <str>`                                 | `color-`                                       | Override CSS custom property prefix.                                                |
| `--format <fmt>`                                 | `oklch`                                        | Override colour output format: `oklch`, `oklab`, `rgb`, or `hex`.                   |
| `--scope <selector>`                             | `:root`                                        | Override base CSS selector.                                                         |
| `--switch-mode <modes>` _(alias: `--switching`)_ | `media,attribute`                              | Comma-separated switching modes: `media`, `attribute`, `class`.                     |
| `--default-theme <id>` _(alias: `--default`)_    | —                                              | Override default theme emitted on the base scope.                                   |
| `--fallback` / `--no-fallback`                   | `false`                                        | Prepend `rgb()` fallback declarations before `oklch()`/`oklab()`.                   |
| `--max-iterations <n>`                           | sketch setting                                 | Override solver iteration limit.                                                    |
| `--tolerance <n>`                                | sketch setting                                 | Override solver convergence tolerance (or interpolation tolerance).                 |
| `--path <id>`                                    | —                                              | _(interpolate)_ Use a declared `path` ID from the sketch.                           |
| `--themes <ids>` _(alias: `--scenarios`)_        | all themes                                     | _(interpolate)_ Comma-separated theme IDs or `all`.                                 |
| `--closed`                                       | `false`                                        | _(interpolate)_ Close the path from the last theme back to the first.               |
| `--all-pairs`                                    | `false`                                        | _(interpolate)_ Refine all pairwise transitions between themes (state grid).        |
| `--residual-tolerance <n>`                       | —                                              | _(interpolate)_ Maximum constraint residual at interpolated probes.                 |
| `--max-depth <n>`                                | —                                              | _(interpolate)_ Maximum bisection depth per leg.                                    |
| `--max-keyframes <n>`                            | —                                              | _(interpolate)_ Maximum total keyframes.                                            |
| `--keyframe-name <name>`                         | `theme-transition`                             | _(interpolate)_ Name for emitted CSS `@keyframes`.                                  |
| `--json`                                         | `false`                                        | Print structured JSON report to `stdout` (agent-friendly).                          |
| `--check, --dry-run`                             | `false`                                        | Solve and report without writing any files.                                         |
| `--strict`                                       | `false`                                        | Exit with code `1` if any constraint is unmet (or interpolation exceeds tolerance). |
| `-h, --help`                                     | —                                              | Show usage help and exit `0`.                                                       |

### Examples (`themecad`)

```bash
# Solve a theme module strictly and print a JSON report
themecad solve theme.themecad.js --strict --json

# Dry-run check in CI without writing files
themecad solve theme.themecad.js --check --strict --json

# Inspect resolved tokens and residuals
themecad inspect theme.themecad.js

# Generate CSS, JS manifest, W3C tokens JSON, and Markdown integration guide
themecad solve theme.themecad.js --all

# Interpolate a closed CSS @keyframes loop between dark and light themes
themecad interpolate theme.themecad.js --themes dark,light --closed --stdout

# Scaffold a new starter theme module
themecad init my-theme.themecad.js
```

---

## `pointcad` CLI

### Synopsis

```text
pointcad <command> <input> [options]
pointcad <input> [options]              # shorthand for "pointcad solve <input>"
```

`<input>` may be a local file (`.pcad`, `.pointcad`, `.tcad`, `.json`), an `http(s)://` URL, or `-` to read from `stdin`.

### Subcommands

| Command                         | Arguments          | Description                                                                                              |
| :------------------------------ | :----------------- | :------------------------------------------------------------------------------------------------------- |
| `solve` _(default)_             | `<input>`          | Parse, solve, and print a summary or emit the solved sketch.                                             |
| `interpolate` _(alias: `path`)_ | `<input>`          | Adaptively interpolate a trajectory between scenarios (or an all-pairs state grid) and emit JSON or CSV. |
| `inspect`                       | `<input>`          | Show detailed points, variables, and constraint residuals (without writing files).                       |
| `validate`                      | `<input>`          | Parse and validate syntax and references without running the solver.                                     |
| `convert`                       | `<input> [output]` | Convert between `.pcad` (PCS), `.json`, and `.csv`.                                                      |
| `init`                          | `[file.pcad]`      | Scaffold a starter 3D Euclidean `.pcad` sketch (default: `sketch.pcad`).                                 |

### Options (`pointcad`)

| Flag                       | Default                      | Description                                                                                       |
| :------------------------- | :--------------------------- | :------------------------------------------------------------------------------------------------ |
| `-o, --out <path>`         | —                            | Write solved, interpolated, or converted output to `<path>`.                                      |
| `--format <fmt>`           | inferred from `-o` or `pcad` | Output format for `-o` / `--stdout`: `pcad`, `json`, or `csv`.                                    |
| `--stdout`                 | `false`                      | Print emitted `pcad`/`json`/`csv` to `stdout` (suppresses human summary).                         |
| `--set <name=val>`         | —                            | Override a variable value before solving (repeatable).                                            |
| `--move <pt=x,y,z>`        | —                            | Override a point's seed coordinates before solving (repeatable).                                  |
| `--scenario <id\|all>`     | `all` if scenarios exist     | Solve a specific scenario ID or `all`.                                                            |
| `--primary <id>`           | —                            | Scenario applied to top-level output when solving multiple scenarios.                             |
| `--adopt` / `--no-adopt`   | `--adopt`                    | Adopt solved coordinates into emitted `.pcad`/`.json` (or keep original seeds with `--no-adopt`). |
| `--frame <auto\|none>`     | sketch setting               | Override rigid-body gauge-fix alignment.                                                          |
| `--max-iterations <n>`     | sketch setting               | Override solver iteration limit.                                                                  |
| `--tolerance <n>`          | sketch setting               | Override solver convergence tolerance (or interpolation point tolerance).                         |
| `--objective-scale <n>`    | sketch setting               | Override solver objective weight scale.                                                           |
| `--no-solve`               | `false`                      | _(inspect)_ Evaluate constraints at current seed positions without solving.                       |
| `--scenarios <s0,s1,...>`  | `all`                        | _(interpolate)_ Ordered comma-separated scenario IDs or `all`.                                    |
| `--path <id>`              | —                            | _(interpolate)_ Declared path ID from the sketch.                                                 |
| `--closed`                 | `false`                      | _(interpolate)_ Close the path from the last scenario back to the first.                          |
| `--all-pairs`              | `false`                      | _(interpolate)_ Refine all pairwise transitions between scenarios (state grid).                   |
| `--var-tolerance <n>`      | —                            | _(interpolate)_ Max free-variable linear interpolation error.                                     |
| `--residual-tolerance <n>` | —                            | _(interpolate)_ Max constraint residual at interpolated probes.                                   |
| `--max-depth <n>`          | `10`                         | _(interpolate)_ Max bisection depth per leg.                                                      |
| `--max-keyframes <n>`      | `256`                        | _(interpolate)_ Max total keyframes.                                                              |
| `--shared <policy>`        | —                            | _(interpolate)_ Shared variable policy: `lock`, `interpolate`, or `free`.                         |
| `--json`                   | `false`                      | Print structured JSON report to `stdout` (agent-friendly).                                        |
| `--check, --dry-run`       | `false`                      | Solve and report without writing any files.                                                       |
| `--strict`                 | `false`                      | Exit with code `1` if any constraint has `status === "bad"` (or interpolation exceeds tolerance). |
| `-h, --help`               | —                            | Show usage help and exit `0`.                                                                     |

### Exit Codes (Both CLIs)

| Exit Code | Meaning                                                                                      |
| :-------: | :------------------------------------------------------------------------------------------- |
|    `0`    | Success (valid input, all constraints satisfied under `--strict`).                           |
|    `1`    | Parse error, runtime/I/O error, unknown flag, or unmet constraint(s) when `--strict` is set. |

### Examples (`pointcad`)

```bash
# Scaffold and solve a 3D Euclidean sketch
pointcad init bracket.pcad
pointcad solve bracket.pcad --strict --json

# Override a parameter and emit solved coordinates as CSV to stdout
pointcad solve bracket.pcad --set span=120 --format csv --stdout

# Pipe a sketch from stdin and validate syntax without solving
cat bracket.pcad | pointcad validate - --json

# Inspect residuals at initial seeds without solving
pointcad inspect bracket.pcad --no-solve

# Convert a .pcad sketch to JSON
pointcad convert bracket.pcad bracket.json

# Interpolate between scenarios and export keyframes to CSV
pointcad interpolate mechanism.pcad --scenarios open,closed --out path.csv
```

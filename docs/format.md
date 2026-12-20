# Point CAD & Theme CAD — File & Language Format Specification

This document specifies the text, JavaScript module, and JSON serialization formats read and written by Point CAD and Theme CAD.

For exhaustive statement-by-statement syntax catalogs and recipes, see:

- **Core Point-CAD Sketch (PCS) Reference**: [`../theme-designer/pointcad-language.md`](../theme-designer/pointcad-language.md)
- **ThemeCAD OKLab Language Guide**: [`../theme-designer/language.md`](../theme-designer/language.md)

---

## 1. Format Identity

| Format                     | Extension(s)                    | MIME Type(s)                                | Encoding            | Current Version                                                 |
| :------------------------- | :------------------------------ | :------------------------------------------ | :------------------ | :-------------------------------------------------------------- |
| **Point-CAD Sketch (PCS)** | `.pcad`                         | `application/vnd.pointcad`, `text/x-pcad`   | UTF-8 text, LF/CRLF | PCS v1 (unversioned header; space declared via `space`)         |
| **ThemeCAD Palette**       | `.tcad`                         | `application/vnd.themecad`, `text/x-tcad`   | UTF-8 text, LF/CRLF | PCS v1 + `space oklab` extension                                |
| **ThemeCAD JS Module**     | `.themecad.js`, `.themecad.mjs` | `text/javascript`, `application/javascript` | UTF-8 ES Module     | Schema v1 (`export default { project, pcad, output, preview }`) |
| **Sketch JSON**            | `.json`                         | `application/json`                          | UTF-8 JSON          | `version: 1` (`CURRENT_VERSION = 1`)                            |

---

## 2. Grammar & Schema

### 2.1 PCS / ThemeCAD Text Grammar (`.pcad` / `.tcad`)

PCS is a line-oriented declarative DSL. Comments begin with `#` and run to end of line.

```ebnf
program        = { statement NEWLINE } ;

statement      = header_stmt
               | var_stmt
               | point_stmt
               | constraint_stmt
               | macro_def
               | macro_call
               | scenario_block
               | path_stmt
               | solver_stmt
               | view_stmt
               | theme_ext_stmt ;

header_stmt    = "space" IDENT
               | "units" IDENT IDENT ;

var_stmt       = "var" var_decl { "," var_decl } ;
var_decl       = IDENT [ "=" scalar_expr ] { "locked" | "free" | "shared" | "id" IDENT } ;

point_stmt     = "point" IDENT "at" coord_expr { "fixed" | "free" | role_kw | "label" STRING | "id" IDENT } ;
role_kw        = "anchor" | "orientation" | "derived" | "helper" ;

constraint_stmt = measure_expr comparator target_expr { constraint_mod } ;
comparator     = "=" | "==" | ">=" | "<=" | "->" ;
constraint_mod = "weight" NUMBER | "id" IDENT | "note" STRING | "disabled" | "enabled" ;

scenario_block = ("scenario" | "theme") IDENT "{" { scenario_item NEWLINE } "}" ;
scenario_item  = [ "point" ] IDENT "at" coord_expr
               | "var" IDENT "=" scalar_expr ;

path_stmt      = "path" IDENT IDENT { "->" IDENT } [ "closed" ] [ "tolerance" NUMBER ] ;
solver_stmt    = "solver" IDENT { "iterations" NUMBER | "tolerance" NUMBER | "frame" ("auto" | "none") } ;

theme_ext_stmt = "gamut" ("srgb" | "off")
               | "project" STRING
               | "template" ("html" | "css") STRING
               | "output" ("css" | "manifest" | "tokens" | "guide") STRING { output_opt } ;
```

**Coordinate literals (`coord_expr`)**:

- In `euclidean3`: Cartesian 3-tuples `(x, y, z)` and parse-time vector arithmetic (`A + B`, `(A + B) / 2`, `2 * A`).
- In `oklab`: Cartesian `(L, a, b)`, `oklch(L% C H)`, `#rgb` / `#rrggbb`, `rgb(r g b)`, and `hsl(h s% l%)`.

### 2.2 Sketch JSON Schema (`version: 1`)

```json
{
  "version": 1,
  "space": "euclidean3",
  "units": { "length": "mm", "angle": "deg" },
  "variables": [{ "id": "V1", "name": "L", "value": 100, "locked": true, "shared": false }],
  "points": [{ "id": "P1", "label": "A", "seed": [0, 0, 0], "fixed": true }],
  "constraints": [
    {
      "id": "C1",
      "type": "distance",
      "points": ["P1", "P2"],
      "target": { "kind": "value", "value": 100 },
      "weight": 1,
      "enabled": true
    }
  ],
  "scenarios": [],
  "paths": [],
  "solver": { "method": "gauss-newton", "maxIterations": 200, "tolerance": 1e-7, "frame": "auto" }
}
```

### 2.3 ThemeCAD JS Module (`.themecad.js`)

An ES module exporting a default object (or named exports) with:

- `project` (`string`): Human-readable project name.
- `pcad` (`string`): Inline ThemeCAD PCS script.
- `output` (`object`, optional): Paths and formatting options for `css`, `manifest`, `tokens`, and `guide`.
- `preview` (`object`, optional): Inline or relative `html` / `css` preview template.

---

## 3. Semantics & Validation Rules

1. **Parse-time vs. solve-time expressions**: Arithmetic expressions in `var`, `point at ...`, and literal targets evaluate once at parse time. Compound measure expressions (`distance A B + distance B C = ropeLen`) evaluate dynamically inside every solver iteration.
2. **Identifier uniqueness & scoping**: Point labels, variable names, and scenario IDs must be unique within a sketch. Macro bodies (`def name(params) { ... }`) hygienically rename local points and variables on expansion.
3. **Space capability checking**: Colour constraints (`dL`, `dC`, `dH`, `L`, `C`, `H`, `lock`, `contrast`, `apca`, `gamut`) require a space providing `toPolar` / `toLinearSRGB` (`space oklab`). Using them in `euclidean3` produces a structured validation diagnostic.
4. **Structured diagnostics**: `parse()` returns `{ ok, sketch, errors }` where each error carries `{ line, col, message }`; `validateSketch()` returns `{ path, message }[]`. Malformed input never throws unhandled exceptions during editing.
5. **Canonical emission**: `emit(sketch)` serializes the in-memory sketch back into valid PCS text that round-trips cleanly through `parse()`.

---

## 4. Versioning & Compatibility

- **JSON sketches** carry an integer `version` field (`CURRENT_VERSION = 1`). `migrate(doc)` upgrades older snapshots before validation; unknown future fields on entities are preserved where safe.
- **PCS / `.tcad` scripts** are forward-compatible via pluggable space, constraint-kind, and statement registries (`registry.registerStatement`). Unknown statements report a clear parse error with line and column rather than silently dropping rules.

---

## 5. Security & Limits

- **No `eval` / `new Function` in PCS**: The `.pcad` and `.tcad` parser is a pure recursive-descent parser over a fixed token grammar; parsing untrusted `.pcad`/`.tcad` text executes zero arbitrary JavaScript.
- **`.themecad.js` modules**: Because `.themecad.js` files are native ES modules, only load them from trusted sources (same trust boundary as any JS file). Prefer `.tcad` / `.pcad` for untrusted user-supplied palettes.
- **No network fetches during parse**: `parse()` and `fromJSON()` perform zero network I/O. External `template html` / `template css` references are resolved explicitly by the host harness relative to the document URL.
- **Solver & path budgets**: `maxIterations` (default `200`) and path refinement keyframe/depth caps prevent runaway CPU usage on degenerate or infeasible inputs.

---

## 6. Complete Annotated Examples

### Minimal Valid 3D Sketch (`.pcad`)

```pcad
space euclidean3
units mm deg

point A at (0, 0, 0) fixed
point B at (10, 0, 0) fixed
point C at (5, 8, 0)

distance A C = 10
distance B C = 10
```

### Multi-Theme Colour Palette (`.tcad`)

```pcad
space oklab
units none deg
gamut srgb
project "Minimal UI Theme"

var stepL = -0.04 locked

point canvas   at oklch(98% 0.005 90)  anchor
point brand    at #3b5bdb              anchor
point surface1 at oklch(94% 0.005 90)  derived
point text     at oklch(20% 0.01 260)  derived
point link     at oklch(45% 0.14 260)  derived

dL canvas surface1 = stepL
lock H canvas surface1
contrast text canvas >= 7
contrast link canvas >= 4.5
lock H brand link

theme light {
  canvas at oklch(98% 0.005 90)
  brand  at #3b5bdb
  var stepL = -0.04
}

theme dark {
  canvas at oklch(16% 0.01 260)
  brand  at oklch(72% 0.14 262)
  text   at oklch(90% 0.01 260)
  link   at oklch(74% 0.14 262)
  var stepL = 0.04
}
```

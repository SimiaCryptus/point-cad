# Point-CAD — Language Reference (PCS)

_For humans and AI coding agents._
Complete specification of the core **Point-CAD Sketch (PCS)** constraint language for 3D Euclidean geometry and general point spaces (`.pcad` files).

- **Point-CAD 3D Demo:** `https://pcad.cognotik.com/demo/` ([Open](./demo/index.html))
- **Point-CAD CLI Reference:** `https://pcad.cognotik.com/pointcad-cli.md` ([HTML](./pointcad-cli.html))
- **ThemeCAD Language Guide (OKLab colour extension):** `https://pcad.cognotik.com/language.md` ([HTML](./language.html))
- **ThemeCAD Onboarding:** `https://pcad.cognotik.com/onboarding.md` ([HTML](./onboarding.html))
- **This page (Markdown / HTML):** `https://pcad.cognotik.com/pointcad-language.md` ([HTML](./pointcad-language.html))

---

## 1. Mental Model

Instead of computing coordinates by hand, a Point-CAD sketch declares:

1. **Points** in a coordinate space (Euclidean ℝ³ by default) — either `fixed` anchors or `free` points positioned from initial _seeds_.
2. **Variables** — named scalar numbers that can be `locked` (fixed parameters), `free` (solved alongside points), or `shared` across multiple scenarios.
3. **Constraints** — geometric relationships (`distance`, `angle`) paired with equality (`=`), inequality (`>=`, `<=`), or optimization (`-> min`, `-> max`) targets.
4. **Macros** (`def`) — reusable parametric constructions with hygienic local points and variables.
5. **Scenarios** (`scenario`) — named input overrides solved jointly over one shared constraint graph.

A damped Gauss-Newton / Levenberg-Marquardt solver adjusts every free point and free variable simultaneously to minimize the weighted least-squares residual.

---

## 2. Lexical Rules & Expressions

- **Line-oriented:** statements are separated by newlines. Blank lines are ignored.
- **Comments:** `# ...` to end of line.
- **Identifiers:** `[A-Za-z_][A-Za-z0-9_]*`. Avoid reserved keywords (`space`, `units`, `var`, `point`, `def`, `scenario`, `solver`, `view`, `solve`, `reset`, `adopt`, `center`, `delete`, `set`, `move`, `at`, `fixed`, `free`, `locked`, `shared`, `label`, `id`, `weight`, `note`, `disabled`, `enabled`, `min`, `max`, `minimize`, `maximize`, `to`, `scenarios`, `camera`, `target`, `up`, `perspective`, `orthographic`, `fov`, `grid`, `show`, `hide`, `iterations`, `tolerance`, `objective`, `method`, `frame`, plus active constraint kinds like `distance` and `angle`).
- **Strings:** double-quoted `"..."` (supports `\"`, `\\`, `\n`).
- **Numbers:** signed decimals or scientific notation (`-12.5`, `100`, `1e-6`).

### Scalar & Vector Expressions

Anywhere a number or point position is expected (variable values, point seeds, constraint literal targets, `view` vectors, `set` / `move` commands), PCS evaluates arithmetic expressions at parse time:

- **Scalar arithmetic:** `+`, `-`, `*`, `/`, unary `-` / `+`, parentheses, and references to previously declared variables.
- **Vector tuples:** `(x, y, z)` in `euclidean3` (number of components must match the active space's dimension).
- **Vector arithmetic:**
  - `vec + vec`, `vec - vec`, `-vec`
  - `vec * scalar`, `scalar * vec`, `vec / scalar`
  - Point names evaluate to their seed vector, making relative seed placement concise:

```pcad
point A at (0, 0, 0) fixed
point B at (100, 0, 0)
point C at (100, 80, 0)
point M at (A + B) / 2          # midpoint seed
point E at C + (B - A)          # parallelogram fourth corner seed
```

**Note:** Expressions are evaluated once at parse time to compute initial seeds or literal targets; to make a relationship stay true during solving, express it as a constraint.

---

## 3. Space & Units

Place these at the top of the sketch:

```pcad
space euclidean3
units mm deg
```

| Statement                | Purpose                                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `space <id>`             | Selects the active coordinate space. Defaults to `euclidean3` (ℝ³). Extensions may register additional spaces (e.g. `oklab` in ThemeCAD). |
| `units <length> <angle>` | Declares display units for lengths and angles (default: `mm deg`).                                                                        |

---

## 4. Variables

```pcad
var NAME [= EXPR] [locked | free] [shared] [id ID] [, NAME2 ...]
```

Multiple variables may be declared in a single comma-separated `var` statement (e.g. `var h1, h2`).

| Modifier          | Behaviour                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| _(none)_ / `free` | **Free, per scenario:** the solver may adjust this variable starting from its initial value (default `0`).                                       |
| `locked`          | **Fixed parameter:** the solver never changes it. Can still be overridden per scenario (`var NAME = EXPR` inside `scenario`) or via CLI `--set`. |
| `shared`          | **Free, shared across scenarios:** one unknown solved jointly across every `scenario` block.                                                     |
| `id ID`           | Optional explicit stable identifier (auto-generated as `V1`, `V2`, … if omitted).                                                                |

**Examples:**

```pcad
var beamLength = 120 locked
var theta = 30                      # free: solver adjusts it
var arm = 60 shared                 # free and coupled across all scenarios
var h1, h2                          # two free helper variables initialized to 0
```

---

## 5. Points

```pcad
point NAME at VECTOR_EXPR [fixed | free] [label "…"] [id ID]
```

| Modifier           | Behaviour                                                                         |
| ------------------ | --------------------------------------------------------------------------------- |
| `fixed`            | Anchor point — coordinates are held constant during solving.                      |
| `free` _(default)_ | Free point — coordinates are solver unknowns initialized at `VECTOR_EXPR`.        |
| `label "…"`        | Optional human-readable display label (also usable to reference the point).       |
| `id ID`            | Optional explicit stable identifier (auto-generated as `P1`, `P2`, … if omitted). |

**Seeds and branches:** Nonlinear geometric constraints often have multiple valid solutions (e.g. a triangle reflected across its base). The seed vector selects which solution branch the solver converges to.

```pcad
point A at (0, 0, 0) fixed
point B at (100, 0, 0)
point C at (100, 80, 0)
point D at (0, 0, 50) label "ridge"
```

---

## 6. Built-in Constraints

Built-in constraint kinds work in `euclidean3` and every other registered space.

| Kind       | Syntax         | Arity    | Measure                                                                                 |
| ---------- | -------------- | -------- | --------------------------------------------------------------------------------------- |
| `distance` | `distance A B` | 2 points | Geodesic (Euclidean) distance between `A` and `B`                                       |
| `angle`    | `angle A B C`  | 3 points | Interior angle at middle point `B` between `B -> A` and `B -> C`, in `[0, 180]` degrees |

### Targets & Modifiers

Every constraint pairs a measure with a target and optional trailing modifiers:

```pcad
KIND P1 P2 [P3 ...] TARGET [weight N] [note "…"] [disabled | enabled] [id ID]
```

| Target Form                 | Meaning                                                          | Residual                   |
| --------------------------- | ---------------------------------------------------------------- | -------------------------- |
| `= EXPR` or `= VAR`         | **Equality:** measure must equal the number or variable          | `measure - target`         |
| `>= EXPR` or `>= VAR`       | **Lower bound (`atLeast`):** zero error once `measure >= target` | `max(0, target - measure)` |
| `<= EXPR` or `<= VAR`       | **Upper bound (`atMost`):** zero error once `measure <= target`  | `max(0, measure - target)` |
| `-> min` (or `-> minimize`) | **Objective:** pull measure as small as possible                 | soft weighted term         |
| `-> max` (or `-> maximize`) | **Objective:** pull measure as large as possible                 | soft weighted term         |

| Modifier               | Meaning                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `weight N`             | Multiplier on the constraint's residual (default `1`). Higher weights win in over-constrained compromises; small weights (e.g. `0.1`–`0.5`) make soft objectives gentle. |
| `note "…"`             | Optional annotation stored on the constraint.                                                                                                                            |
| `disabled` / `enabled` | Temporarily deactivate or activate a constraint without deleting it.                                                                                                     |
| `id ID`                | Optional explicit constraint ID (auto-generated as `C1`, `C2`, … if omitted).                                                                                            |

**Examples:**

```pcad
distance A B = 100
distance B C = beamLength
distance A C >= 120
distance A C -> min
distance A D -> max weight 0.5
angle A B C = 90
angle B C D = theta weight 2 note "roof pitch"
```

---

## 7. Macros (`def`)

Macros package reusable geometric constructions (midpoints, parallel lines, symmetric reflections, trusses).

### Definition

```pcad
def NAME(param1, param2, ...) {
  # any valid PCS statements (points, vars, constraints, other macro calls)
}
```

### Invocation

Call a macro by name followed by space-separated arguments (identifiers or numbers):

```pcad
NAME arg1 arg2 ...
```

### Hygiene & Rules

- Any `point` or `var` declared inside a macro body is automatically scoped to that specific macro call instance (e.g. `parallel#1.E`, `parallel#1.h1`), so calling the same macro multiple times never causes name collisions.
- Parameters are substituted with the caller's argument tokens.
- Nested `def` declarations inside a macro body are not allowed; macro call nesting is capped at depth 16.

### Example: Parallel Segments via Parallelogram

```pcad
def parallel(A, B, C, D) {
  point E at C + (B - A)
  point M at (A + E) / 2
  var h1, h2
  distance A M = h1
  distance M E = h1
  angle A M E = 180
  distance B M = h2
  distance M C = h2
  angle B M C = 180
  angle E C D = 0
}

parallel A B C D
```

---

## 8. Scenarios (`scenario`)

A `scenario` defines a named set of overrides on point positions and variable values. Solving over scenarios builds a single stacked problem so multiple configurations of the same mechanism or structure are solved together.

```pcad
scenario NAME {
  [point] P at VECTOR_EXPR
  var V = EXPR
}
```

- Points not mentioned in a scenario keep their model seed.
- Free points solve independently per scenario.
- Free variables solve independently per scenario unless declared `shared`, in which case a single unknown serves all scenarios.

```pcad
var arm = 60 shared

point O at (0, 0, 0) fixed
point P at (60, 0, 0) fixed
point E at (30, 40, 0)

distance O E = arm
distance P E = arm

scenario narrow { P at (50, 0, 0) }
scenario wide   { P at (90, 0, 0) }
```

---

## 9. Solver & Viewport Configuration

### `solver`

```pcad
solver [gauss-newton] [iterations N] [tolerance N] [objective N] [frame auto|none]
```

| Option                     | Default        | Meaning                                                                                                                                                                                                                      |
| -------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `method` (or leading name) | `gauss-newton` | Damped Gauss-Newton / Levenberg-Marquardt solver.                                                                                                                                                                            |
| `iterations N`             | `200`          | Maximum solver iterations.                                                                                                                                                                                                   |
| `tolerance N`              | `1e-6`         | Convergence threshold on equality residual norm.                                                                                                                                                                             |
| `objective N`              | `0.001`        | Global scale factor applied to `-> min` / `-> max` objectives so they yield to hard constraints.                                                                                                                             |
| `frame auto\|none`         | `auto`         | Rigid-body gauge fix: when `auto` and 0 or 1 points are fixed, centres the solved cloud and aligns it to its principal axes so rigid motions are not reported as slack DOF. Use `frame none` to keep raw solver coordinates. |

### `view`

Configures the 3D viewport camera and display overlays (used by the web UI, ignored by headless CLI solving):

```pcad
view [camera (x, y, z)] [target (x, y, z)] [up (x, y, z)]
     [perspective | orthographic] [fov N]
     [grid xy|xz|yz|none]
     [show seeds|labels|axes ...] [hide seeds|labels|axes ...]
```

```pcad
view camera (300, 250, 400) target (50, 40, 20) up (0, 0, 1) perspective fov 45 grid xy show labels axes
```

---

## 10. Console & Interactive Commands

These verbs can be entered in the interactive script console or included in a sketch script:

| Command                     | Effect                                                                   |
| --------------------------- | ------------------------------------------------------------------------ |
| `solve`                     | Run the solver on the current sketch.                                    |
| `solve scenarios`           | Run the stacked solver across all defined scenarios.                     |
| `solve scenario NAME`       | Solve a single named scenario.                                           |
| `reset`                     | Discard solved positions/variables and revert to seeds.                  |
| `adopt`                     | Copy the current solution into the base point seeds and variable values. |
| `center`                    | Centre and principal-axis-align the sketch's seeds in place.             |
| `set VAR = EXPR`            | Update a variable's value.                                               |
| `move POINT to VECTOR_EXPR` | Move a point's seed coordinates.                                         |
| `delete ID_OR_NAME`         | Remove a point, variable, constraint, or macro call.                     |

---

## 11. Complete Example

```pcad
# Roof truss in Euclidean R^3 (mm, degrees)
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

solver gauss-newton iterations 200 tolerance 1e-6 frame auto
view camera (300, 250, 400) target (50, 40, 20) up (0, 0, 1) perspective
```

Run it from the command line with the [Point-CAD CLI](./pointcad-cli.html):

```bash
node pointcad.mjs solve truss.pcad --strict --json
```

---

## Scenario Path Interpolation (`path`)

Declare a parametric interpolation path connecting two or more scenarios:

```pcad
path stroke crank0 -> crank60 -> crank120 tolerance 0.25 residual-tolerance 0.3 max-depth 8
path fullCycle crank0 -> crank60 -> crank120 closed tolerance 0.25 max-keyframes 128 shared lock
```

| Option                           | Meaning                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `closed`                         | Append a closing leg from the last scenario back to the first.                        |
| `tolerance <n>`                  | Maximum allowed point chord error between linearly interpolated keyframes.            |
| `var-tolerance <n>`              | Maximum allowed free-variable linear interpolation error (defaults to `tolerance`).   |
| `residual-tolerance <n>`         | Optional maximum constraint residual checked at interpolated quarter/midpoint probes. |
| `max-depth <n>`                  | Maximum adaptive bisection depth per leg (default `10`).                              |
| `max-keyframes <n>`              | Total keyframe budget (default `256`).                                                |
| `shared lock\|interpolate\|free` | Policy for `shared` variables during intermediate solves (default `lock`).            |

Adaptive refinement warm-starts intermediate solves along the path and inserts keyframes only where the solved manifold deviates from linear interpolation beyond tolerance.

---

## Compound Measure Expressions (Routed Tendons, Pulleys & Coupled Joints)

Any scalar measures can be combined in linear arithmetic expressions using `+`, `-`, and leading scalar multipliers (`coeff * measure`), with `=`, `==`, `>=`, `<=`, or `-> min` / `-> max`. `dist` is accepted as a shorthand alias for `distance`, and a measure expression may also appear on the right-hand side of `=`, `==`, `>=`, or `<=`:

```pcad
# Continuous multi-segment routed tendon / string
dist BaseL Eye1L + dist Eye1L Eye2L + dist Eye2L Eye3L == totalLeft

# 2:1 mechanical-advantage pulley counterweight
2 * dist Tower1 Carriage + dist Tower1 Counterweight == hoistRope

# Differential length or equal-length constraints
distance A B = distance C D
dist T1 P - dist T2 P == diffAB

# Coupled bi-articular joint angle expression
angle Up Shoulder Elbow - angle Shoulder Elbow Tip == foldBias

# Slack cable upper bound or minimum total cable energy
distance A B + distance B C <= maxCable
distance A B + distance B C -> min
```

Internally, compound expressions compile to the built-in `expr` constraint kind, render routed `distance` sub-terms as dashed cable glyphs in the 3D viewport, round-trip cleanly through `emit()`, and work seamlessly with multi-scenario solves and adaptive path/state-grid interpolation.

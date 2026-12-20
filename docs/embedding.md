# Embedding & Integration Guide

Point CAD and Theme CAD ship as zero-dependency ES modules so you can embed interactive 3D constraint sketches, invoke the solver headlessly in browser or Node.js, or automate builds via CLI.

See the runnable standalone host-page demo at [`../examples/embed.html`](../examples/embed.html).

---

## 1. Integration Modes

### Mode 1: `<point-cad>` Custom Element (Web Component)

Import `theme-designer/index.js` to register the `<point-cad>` custom element (idempotently — safe if imported more than once).

```html
<script type="module" src="./theme-designer/index.js"></script>

<point-cad
  id="sketch"
  style="display: block; height: 480px;"
  theme="dark"
  panels="variables,points,constraints,script,solve"
  open="constraints,solve"
></point-cad>

<script type="module">
  const el = document.getElementById('sketch');
  await customElements.whenDefined('point-cad');
  el.fromScript(`
    space euclidean3
    point A at (0, 0, 0) fixed
    point B at (10, 0, 0) fixed
    point C at (5, 8, 0)
    distance A C = 10
    distance B C = 10
  `);
  const res = el.solve();
  console.log('Converged:', res.converged);
</script>
```

To enable ThemeCAD OKLab space, colour constraints, and swatch/preview panels inside `<point-cad>`, also import `./theme-designer/extensions/theme/ui/index.js`.

### Mode 2: Headless Core + Language ESM API

Use `core/` and `lang/` directly in Node.js, Web Workers, or custom UIs with zero DOM dependencies:

```js
import { registry, buildProblem, gaussNewtonSolver } from './theme-designer/core/index.js';
import { parse, emit } from './theme-designer/lang/index.js';

const parsed = parse(
  `
  space euclidean3
  point A at (0, 0, 0) fixed
  point B at (12, 0, 0)
  distance A B = 20
`,
  { registry }
);

if (!parsed.ok) throw new Error(parsed.errors[0].message);

const problem = buildProblem(parsed.sketch, registry);
const result = gaussNewtonSolver.solve(problem);
console.log(result.converged, result.points);
console.log(emit(parsed.sketch, { registry }));
```

For ThemeCAD colour solving and CSS/tokens generation in Node.js:

```js
import { registry } from './theme-designer/core/index.js';
import { parse } from './theme-designer/lang/index.js';
import { solveThemes, emitCSS, emitTokensString } from './theme-designer/extensions/theme/index.js';

const { sketch } = parse(tcadSource, { registry });
const result = solveThemes(sketch, { registry });
const css = emitCSS(sketch, result, {
  prefix: 'color-',
  format: 'oklch',
  switchMode: 'media,attribute',
  registry,
});
const tokensJson = emitTokensString(sketch, result, { registry });
```

### Mode 3: Node.js CLIs

Both CLIs are bundled into zero-dependency single-file ESM scripts:

```bash
# ThemeCAD CLI — solve .themecad.js / .tcad and emit CSS, tokens, manifest, or guide
node theme-designer/themecad.mjs solve theme.themecad.js --strict --json

# Point-CAD CLI — solve, validate, inspect, sweep, or convert .pcad / .json sketches
node theme-designer/pointcad.mjs solve sketch.pcad --json
node theme-designer/pointcad.mjs validate sketch.pcad
```

Full CLI flags and exit codes are documented in [`../theme-designer/onboarding.md`](../theme-designer/onboarding.md) and [`../theme-designer/pointcad-cli.md`](../theme-designer/pointcad-cli.md).

---

## 2. `<point-cad>` Attributes, Properties & Methods

### HTML Attributes

| Attribute  | Type                 | Default                                            | Description                                                            |
| :--------- | :------------------- | :------------------------------------------------- | :--------------------------------------------------------------------- |
| `src`      | `string` (URL)       | `""`                                               | Fetches and loads a `.pcad`, `.tcad`, or `.json` sketch on connect.    |
| `theme`    | `"dark" \| "light"`  | `"dark"`                                           | Sets the Shadow DOM colour theme for the viewport and floating panels. |
| `panels`   | comma-separated list | `"variables,points,constraints,script,solve,path"` | Controls which toolbar window toggles are available.                   |
| `open`     | comma-separated list | `"constraints,solve"`                              | Controls which floating tool windows start open.                       |
| `readonly` | boolean attribute    | `false`                                            | Disables interactive editing while keeping orbit/zoom/inspect enabled. |

### Public Properties & Methods

| Member                       | Signature / Type                     | Description                                                                   |
| :--------------------------- | :----------------------------------- | :---------------------------------------------------------------------------- |
| `el.sketch`                  | `Sketch` (get/set)                   | Gets or replaces the active sketch document.                                  |
| `el.result`                  | `SolveResult \| null`                | Most recent solver output (points, variables, residuals, DOF, `perScenario`). |
| `el.activeScenario`          | `string \| null` (get/set)           | Switches the displayed scenario solution.                                     |
| `el.fromScript(src)`         | `(string) => { ok, sketch, errors }` | Parses PCS/ThemeCAD text into the element.                                    |
| `el.toScript()`              | `() => string`                       | Emits the current sketch as canonical PCS text.                               |
| `el.fromJSON(json)`          | `(string \| object) => Sketch`       | Loads a JSON sketch snapshot.                                                 |
| `el.toJSON()`                | `() => object`                       | Exports the current sketch as a versioned JSON object.                        |
| `el.solve(opts?)`            | `(object?) => SolveResult`           | Runs the configured solver and updates the viewport & panels.                 |
| `el.refinePath(spec, opts?)` | `async => PathResult`                | Adaptively refines a scenario interpolation path.                             |
| `el.setPathParam(u)`         | `(number) => Sample`                 | Samples the active path at $u \in [0, 1]$ and updates display.                |

---

## 3. Custom Events & Lifecycle

All events bubble and are composed (cross Shadow DOM boundaries):

| Event                  | `event.detail`                               | When Fired                                                            |
| :--------------------- | :------------------------------------------- | :-------------------------------------------------------------------- |
| `pointcad:change`      | `{ reason, sketch }`                         | Sketch mutated via UI, script edit, `fromScript`, or scenario switch. |
| `pointcad:solve`       | `{ result, sketch }`                         | After `solve()` finishes.                                             |
| `pointcad:error`       | `{ kind, detail }`                           | Parse, validation, fetch, or solver error.                            |
| `pointcad:select`      | `{ selection }`                              | Point selection changed in viewport or panel.                         |
| `pointcad:path`        | `{ pathResult, pathGraph }`                  | Scenario path or graph refined/cleared.                               |
| `pointcad:path-sample` | `{ u, sample }` or `{ from, to, t, sample }` | Path scrubber moved.                                                  |

### Style Isolation & Multi-Instance Safety

- `<point-cad>` encapsulates its DOM and CSS inside an open **Shadow DOM**, preventing host page styles from leaking in and Point CAD styles from leaking out.
- Multiple `<point-cad>` elements on the same page maintain independent sketches, solver results, viewports, and floating windows.
- Removing an element from the DOM (`disconnectedCallback`) cleans up its resize observer and animation frame loop.

---

## 4. Security & CSP Compatibility

- Zero external runtime dependencies, zero CDN requests, and zero `eval()` / `new Function()` usage in `core/`, `lang/`, and `<point-cad>`.
- Compatible with strict Content Security Policies (`script-src 'self'`).
- Host pages can synchronize dark/light appearance dynamically by updating the `theme` attribute (`el.setAttribute('theme', 'light')` or `'dark'`).

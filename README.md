# Point CAD & Theme CAD

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)
[![Live App](https://img.shields.io/badge/Live-pcad.cognotik.com-0ea5e9)](https://pcad.cognotik.com/)

Zero-dependency parametric 3D point-structure sketcher and perceptual OKLab colour theme designer powered by a damped Gauss-Newton / Levenberg-Marquardt constraint solver, a declarative `.pcad` / `.tcad` DSL, an embeddable `<point-cad>` Web Component, and Node.js CLIs.

---

## Architecture Overview

```text
point-cad/
├── theme-designer/
│   ├── core/               # Space-agnostic model, problem builder, Gauss-Newton solver, scenario interpolation
│   ├── lang/               # PCS (.pcad / .tcad) lexer, parser, macro expander, emitter, command runner
│   ├── ui/                 # <point-cad> custom element, 3D canvas viewport, floating tool panels, logger
│   ├── extensions/theme/   # OKLab colour space, WCAG/APCA/gamut constraints, CSS/tokens/manifest emitters, PWA harness
│   ├── samples/            # 25+ 3D mechanism/polyhedra (.pcad) and palette (.tcad) sketches
│   ├── cli.mjs             # ThemeCAD CLI source (bundled to themecad.mjs)
│   └── pointcad-cli.mjs    # Point-CAD CLI source (bundled to pointcad.mjs)
├── scripts/
│   ├── build-cli.mjs       # Zero-dep single-file ESM bundler for themecad.mjs & pointcad.mjs
│   ├── build-docs.mjs      # Markdown -> static HTML doc generator
│   └── check.mjs           # Fail-at-end local + CI quality gate
├── docs/                   # Model, format, and embedding specifications
├── examples/               # Standalone host-page embedding demo (embed.html)
├── test/                   # Node built-in unit test suite
└── e2e/                    # @cognotik/e2e-demo-kit Playwright narrated demos
```

---

## Quickstart

Requires **Node.js >= 22.0.0** (zero runtime dependencies).

```bash
# Run unit tests (core solver, parser, OKLab theme extension, logger, interpolation)
npm test

# Run the full local quality gate (tests + CLI bundle + ThemeCAD strict check + docs build + manifest check)
npm run check

# Individual build steps
npm run build:cli       # Bundle theme-designer/themecad.mjs and theme-designer/pointcad.mjs
npm run build:theme     # Solve UI ThemeCAD palette with --strict
npm run build:docs      # Render Markdown docs to static HTML in theme-designer/

# Serve locally for development
npx http-server theme-designer -p 8080
```

---

## Library & CLI Usage

### Embeddable `<point-cad>` Web Component

```html
<script type="module" src="./theme-designer/index.js"></script>
<point-cad src="./theme-designer/samples/tetrahedron.pcad" open="constraints,solve"></point-cad>
```

### Programmatic ESM API

```js
import { registry, buildProblem, gaussNewtonSolver } from './theme-designer/core/index.js';
import { parse } from './theme-designer/lang/index.js';

const { sketch } = parse(
  `
  space euclidean3
  point A at (0, 0, 0) fixed
  point B at (10, 0, 0)
  distance A B = 25
`,
  { registry }
);

const problem = buildProblem(sketch, registry);
const result = gaussNewtonSolver.solve(problem);
console.log(result.converged, result.residualNorm);
```

### Node.js CLIs

```bash
# Solve a ThemeCAD palette and emit CSS + manifest + tokens
node theme-designer/themecad.mjs solve theme-designer/ui-theme.themecad.js --strict --json

# Solve a 3D Point-CAD sketch
node theme-designer/pointcad.mjs solve theme-designer/samples/four-bar.pcad --json
```

---

## Documentation

- **End-User Overview**: [`COGNOTIK.md`](./COGNOTIK.md)
- **Constraint Model & Solver Specification**: [`docs/model.md`](./docs/model.md)
- **File & Language Format Specification (`.pcad` / `.tcad` / `.themecad.js`)**: [`docs/format.md`](./docs/format.md)
- **Embedding & Integration Guide**: [`docs/embedding.md`](./docs/embedding.md) · Live demo: [`examples/embed.html`](./examples/embed.html)
- **Detailed Language & CLI References**:
  - [`theme-designer/pointcad-language.md`](./theme-designer/pointcad-language.md) (Core PCS)
  - [`theme-designer/language.md`](./theme-designer/language.md) (ThemeCAD OKLab extension)
  - [`theme-designer/pointcad-cli.md`](./theme-designer/pointcad-cli.md) (Point-CAD CLI)
  - [`theme-designer/onboarding.md`](./theme-designer/onboarding.md) (ThemeCAD Onboarding & CLI)

---

## License

Licensed under the [Apache License 2.0](./LICENSE).

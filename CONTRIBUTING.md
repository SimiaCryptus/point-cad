# Contributing to Point-CAD & ThemeCAD

## Prerequisites

- **Node.js >= 22.0.0**
- **npm >= 10**

## Local Workflow

```bash
npm test             # Run unit and theme-designer tests
npm run build        # Build standalone CLI bundle, UI theme, and docs
npm run check        # Run full fail-at-end quality gate
```

## Quality Gates

Every pull request must pass `npm run check`:

- **Unit Tests**: `node --test` across `test/*.test.mjs` and `theme-designer/test/*.test.mjs`
- **CLI Build**: `npm run build:cli`
- **ThemeCAD Verification**: `npm run theme:check` (`--strict --json`)
- **Docs Build**: `npm run build:docs`

## Architecture Guidelines

- Keep the Point-CAD solver core and PCS parser zero-dependency, pure ESM JavaScript runnable in both browsers and Node.js.
- Maintain strict `--json` output cleanliness on `stdout` for both `themecad` and `pointcad` CLIs.
- Use structured logging instead of ad-hoc `console.log` calls in browser UI modules.

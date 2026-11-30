// Palette -> JS theme manifest module (.js) summarizing all available themes,
// their light/dark color-scheme polarity, preview swatches, token maps, and
// a lightweight `applyTheme()` helper so host apps can support an extensible
// theme collection without hardcoding theme names.

import {registry as defaultRegistry} from '../../core/registry.js';
import {exportedPoints, kebab, themeList, themeMetadata} from './themes.js';

const FORMATS = ['oklch', 'oklab', 'rgb', 'hex'];

const splitList = (v) =>
    Array.isArray(v)
        ? v.map((x) => String(x).trim()).filter(Boolean)
        : String(v ?? '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);

/** Convert a camelCase / kebab-case / snake_case theme id into a display label. */
export function humanizeThemeId(id) {
    if (!id) return 'Default';
    return String(id)
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[-_]+/g, ' ')
        .trim()
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function findPointByNames(points, candidates) {
    const byLower = new Map(points.map((p) => [String(p.label || '').toLowerCase(), p]));
    for (const name of candidates) {
        const hit = byLower.get(name.toLowerCase());
        if (hit) return hit;
    }
    return null;
}

/**
 * Build the structured theme manifest data object for a solved sketch.
 */
export function emitManifest(sketch, result = null, options = {}) {
    if (!sketch || typeof sketch !== 'object') {
        throw new TypeError('emitManifest requires a valid sketch object');
    }
    const meta = themeMetadata(sketch);
    const {
        project = meta.project || 'Untitled',
        prefix = meta.output.prefix ?? 'color-',
        format = meta.output.format ?? 'oklch',
        scope = meta.output.scope ?? ':root',
        switchMode = meta.output.switchMode ?? ['media', 'attribute'],
        defaultTheme = meta.output.defaultTheme ?? null,
        cssFile = meta.output.css ?? null,
        space = null,
        registry = defaultRegistry,
    } = options;

    const sp = space ?? registry?.getSpace?.(sketch.space);
    if (!sp || typeof sp.formatLiteral !== 'function') {
        throw new Error(`Space '${sketch.space}' cannot format colours`);
    }
    const fmt = FORMATS.includes(format) ? format : 'oklch';
    const modes = splitList(switchMode);
    const points = exportedPoints(sketch);
    const themes = themeList(sketch, result);

    const defEntry = themes.find((t) => t.id === defaultTheme) ?? themes[0] ?? null;
    const resolvedDefault = defEntry?.id ?? 'default';

    const canvasPt = findPointByNames(points, ['canvas', 'background', 'bg', 'surface0', 'surface']) ?? points[0] ?? null;
    const surfacePt = findPointByNames(points, ['surface1', 'surface', 'card', 'panel']) ?? canvasPt;
    const textPt = findPointByNames(points, ['text', 'foreground', 'fg', 'ink']);
    const brandPt = findPointByNames(points, ['brand', 'primary', 'link']);
    const accentPt = findPointByNames(points, ['accent', 'accent2', 'secondary']) ?? brandPt;

    const hexOf = (colors, pt) => {
        if (!pt) return null;
        const c = colors.get(pt.id);
        return c ? sp.formatLiteral(c, 'hex') : null;
    };

    const entries = themes.map((t) => {
        const id = t.id ?? 'default';
        const canvasCoord = canvasPt ? t.colors.get(canvasPt.id) : null;
        const lightness = Array.isArray(canvasCoord) && Number.isFinite(canvasCoord[0]) ? canvasCoord[0] : null;
        let colorScheme = 'light';
        if (lightness != null) {
            colorScheme = lightness < 0.5 ? 'dark' : 'light';
        } else if (/dark|night|midnight|dim/i.test(id)) {
            colorScheme = 'dark';
        }

        const swatches = {};
        const cHex = hexOf(t.colors, canvasPt);
        const sHex = hexOf(t.colors, surfacePt);
        const tHex = hexOf(t.colors, textPt);
        const bHex = hexOf(t.colors, brandPt);
        const aHex = hexOf(t.colors, accentPt);
        if (cHex) swatches.canvas = cHex;
        if (sHex) swatches.surface = sHex;
        if (tHex) swatches.text = tHex;
        if (bHex) swatches.brand = bHex;
        if (aHex) swatches.accent = aHex;

        const tokens = {};
        for (const p of points) {
            const c = t.colors.get(p.id);
            const prop = `--${prefix}${kebab(p.label || String(p.id))}`;
            tokens[prop] = c ? sp.formatLiteral(c, fmt) : null;
        }

        return {
            id,
            label: humanizeThemeId(id),
            colorScheme,
            isDefault: id === resolvedDefault,
            attribute: id,
            className: `theme-${id}`,
            swatches,
            tokens,
        };
    });

    return {
        project,
        defaultTheme: resolvedDefault,
        prefix,
        scope,
        switchMode: modes,
        css: cssFile,
        themes: entries,
    };
}

/**
 * Emit a standalone ES module (.js) exporting the theme manifest summary and
 * lightweight runtime helpers (`themes`, `themeIds`, `getTheme`, `applyTheme`).
 */
export function emitManifestJS(sketch, result = null, options = {}) {
    const data = emitManifest(sketch, result, options);
    const json = (v) => JSON.stringify(v, null, 2);

    return [
        '// Generated by ThemeCAD — do not hand-edit.',
        '// Re-generate from your .themecad.js source via the ThemeCAD CLI.',
        '',
        `export const project = ${JSON.stringify(data.project)};`,
        `export const defaultTheme = ${JSON.stringify(data.defaultTheme)};`,
        `export const prefix = ${JSON.stringify(data.prefix)};`,
        `export const scope = ${JSON.stringify(data.scope)};`,
        `export const switchMode = ${JSON.stringify(data.switchMode)};`,
        `export const css = ${JSON.stringify(data.css)};`,
        '',
        `export const themes = ${json(data.themes)};`,
        '',
        'export const themeIds = themes.map((t) => t.id);',
        '',
        'export function getTheme(id) {',
        '  return themes.find((t) => t.id === id) ?? null;',
        '}',
        '',
        '/**',
        ' * Apply a theme by id to a DOM element (defaults to document.documentElement).',
        " * Pass null, '' or 'system' to clear explicit overrides and follow prefers-color-scheme.",
        ' */',
        "export function applyTheme(id, root = typeof document !== 'undefined' ? document.documentElement : null) {",
        '  if (!root) return null;',
        '  for (const t of themes) {',
        '    root.classList?.remove(t.className);',
        '  }',
        "  if (!id || id === 'system' || id === 'auto') {",
        "    root.removeAttribute?.('data-theme');",
        "    if (root.style) root.style.colorScheme = '';",
        '    return null;',
        '  }',
        '  const theme = getTheme(id);',
        '  if (!theme) return null;',
        "  if (switchMode.includes('attribute')) {",
        "    root.setAttribute?.('data-theme', theme.attribute);",
        '  }',
        "  if (switchMode.includes('class')) {",
        '    root.classList?.add(theme.className);',
        '  }',
        '  if (root.style) {',
        '    root.style.colorScheme = theme.colorScheme;',
        '  }',
        '  return theme;',
        '}',
        '',
        'export default {',
        '  project,',
        '  defaultTheme,',
        '  prefix,',
        '  scope,',
        '  switchMode,',
        '  css,',
        '  themes,',
        '  themeIds,',
        '  getTheme,',
        '  applyTheme,',
        '};',
        '',
    ].join('\n');
}

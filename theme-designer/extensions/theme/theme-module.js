// JavaScript theme module format (.themecad.js / .mjs) shared by the
// ThemeCAD browser UI and the Node.js CLI.
//
// A theme module is a standard ES module exporting a theme configuration object
// (as `export default { ... }`, `export default () => ({ ... })`, or named
// exports `pcad`, `project`, `output`, `preview`, `doc`).

export const THEME_JS_EXTENSIONS = Object.freeze(['.themecad.js', '.themecad.mjs', '.theme.js', '.theme.mjs', '.js', '.mjs']);
export const THEME_JS_MIMES = Object.freeze(['text/javascript', 'application/javascript', 'application/ecmascript']);

const FORMATS = ['oklch', 'oklab', 'rgb', 'hex'];

const asSwitchList = (v) => {
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
    if (typeof v === 'string') return v.split(',').map((x) => x.trim()).filter(Boolean);
    return null;
};

const asSwitchString = (v) => {
    const list = asSwitchList(v);
    return list ? list.join(',') : undefined;
};

/**
 * Heuristic check for whether a filename or source text represents a
 * JavaScript theme module (as opposed to raw PCS, JSON, or HTML).
 */
export function isThemeModuleSource(text, name = '', contentType = '') {
    const ct = String(contentType || '').toLowerCase();
    if (ct.includes('javascript') || ct.includes('ecmascript')) return true;
    const cleanName = String(name || '').split('?')[0].split('#')[0].toLowerCase();
    if (/\.(m?js)$/i.test(cleanName)) return true;
    const src = String(text ?? '').trimStart();
    if (!src || src.startsWith('<') || src.startsWith('{')) return false;
    return /(?:^|\n)\s*export\s+(?:default\b|const\b|let\b|var\b|function\b|async\b)/.test(src);
}

/**
 * Normalize an imported JS module namespace (or plain theme config object)
 * into a canonical `{ project, pcad, output, preview, doc }` payload compatible
 * with both `themeDoc` (browser UI) and the Node.js CLI.
 */
export async function normalizeThemeModule(mod, sourceName = '') {
    if (!mod || typeof mod !== 'object') {
        throw new TypeError(`Theme module${sourceName ? ` "${sourceName}"` : ''} did not export an object.`);
    }

    let raw = 'default' in mod ? mod.default : mod;
    if (typeof raw === 'function') {
        raw = await raw();
    }
    if (!raw || typeof raw !== 'object') {
        // Fall back to named exports if default wasn't an object.
        raw = mod;
    }

    const pcad = raw.pcad ?? raw.sketch ?? raw.script ?? mod.pcad ?? mod.sketch ?? mod.script ?? null;
    if (pcad != null && typeof pcad !== 'string') {
        throw new TypeError(`Theme module${sourceName ? ` "${sourceName}"` : ''}: "pcad" must be a string.`);
    }

    const rawDoc = (raw.doc && typeof raw.doc === 'object') ? raw.doc : (mod.doc && typeof mod.doc === 'object' ? mod.doc : {});
    const rawOut = (raw.output && typeof raw.output === 'object') ? raw.output : (mod.output && typeof mod.output === 'object' ? mod.output : {});
    const rawPreview = (raw.preview && typeof raw.preview === 'object')
        ? raw.preview
        : (rawDoc.preview && typeof rawDoc.preview === 'object'
            ? rawDoc.preview
            : (mod.preview && typeof mod.preview === 'object' ? mod.preview : {}));

    const project = raw.project ?? rawDoc.project ?? mod.project ?? undefined;
    const prefix = rawOut.prefix ?? raw.prefix ?? rawDoc.prefix ?? undefined;
    const formatRaw = rawOut.format ?? raw.format ?? rawDoc.format ?? undefined;
    const format = formatRaw && FORMATS.includes(formatRaw) ? formatRaw : formatRaw;
    const scope = rawOut.scope ?? raw.scope ?? rawDoc.scope ?? undefined;
    const switchModeRaw = rawOut.switchMode ?? rawOut.switching ?? raw.switchMode ?? raw.switching ?? rawDoc.switchMode ?? undefined;
    const switchMode = asSwitchString(switchModeRaw);
    const defaultTheme = rawOut.defaultTheme ?? rawOut.default ?? raw.defaultTheme ?? rawDoc.defaultTheme ?? undefined;
    const fallback = rawOut.fallback ?? raw.fallback ?? rawDoc.fallback ?? undefined;

    const output = {
        css: rawOut.css ?? raw.outputCssPath ?? rawDoc.outputCssPath ?? undefined,
        manifest: rawOut.manifest ?? raw.outputManifestPath ?? rawDoc.outputManifestPath ?? undefined,
        tokens: rawOut.tokens ?? raw.outputTokensPath ?? rawDoc.outputTokensPath ?? undefined,
        guide: rawOut.guide ?? raw.outputGuidePath ?? rawDoc.outputGuidePath ?? undefined,
        prefix,
        format,
        scope,
        switchMode,
        defaultTheme,
        fallback: fallback !== undefined ? Boolean(fallback) : undefined,
    };

    const preview = {};
    if (typeof rawPreview.html === 'string') preview.html = rawPreview.html;
    if (typeof rawPreview.css === 'string') preview.css = rawPreview.css;

    const doc = {
        ...rawDoc,
    };
    if (project !== undefined) doc.project = String(project);
    if (output.css !== undefined) doc.outputCssPath = String(output.css);
    if (output.manifest !== undefined) doc.outputManifestPath = String(output.manifest);
    if (output.tokens !== undefined) doc.outputTokensPath = String(output.tokens);
    if (output.guide !== undefined) doc.outputGuidePath = String(output.guide);
    if (output.prefix !== undefined) doc.prefix = String(output.prefix);
    if (output.format !== undefined) doc.format = String(output.format);
    if (output.scope !== undefined) doc.scope = String(output.scope);
    if (output.switchMode !== undefined) doc.switchMode = output.switchMode;
    if (output.defaultTheme !== undefined) doc.defaultTheme = String(output.defaultTheme);
    if (output.fallback !== undefined) doc.fallback = output.fallback;
    if (Object.keys(preview).length > 0) {
        doc.preview = {...(rawDoc.preview ?? {}), ...preview};
    }

    return {
        project: doc.project ?? null,
        pcad: pcad != null ? String(pcad) : null,
        output,
        preview,
        doc,
    };
}

const escTemplate = (s) =>
    String(s ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/`/g, '\\`')
        .replace(/\$\{/g, '\\${');

const formatTemplateLiteral = (s) => '`' + escTemplate(String(s ?? '').replace(/\s+$/, '')) + '`';

/**
 * Serialize a ThemeCAD project (`doc` + `pcad` string) as a clean, readable
 * ES module (.themecad.js) that can be loaded by both the ThemeCAD UI and the
 * Node.js CLI.
 */
export function formatThemeModule(pcad, doc = {}) {
    const d = doc ?? {};
    const switchList = asSwitchList(d.switchMode) ?? ['media', 'attribute'];
    const outputEntries = [];
    if (d.outputCssPath) outputEntries.push(`    css: ${JSON.stringify(d.outputCssPath)},`);
    if (d.outputManifestPath) outputEntries.push(`    manifest: ${JSON.stringify(d.outputManifestPath)},`);
    if (d.outputTokensPath) outputEntries.push(`    tokens: ${JSON.stringify(d.outputTokensPath)},`);
    if (d.outputGuidePath) outputEntries.push(`    guide: ${JSON.stringify(d.outputGuidePath)},`);
    outputEntries.push(`    prefix: ${JSON.stringify(d.prefix ?? 'color-')},`);
    outputEntries.push(`    format: ${JSON.stringify(d.format ?? 'oklch')},`);
    outputEntries.push(`    scope: ${JSON.stringify(d.scope ?? ':root')},`);
    outputEntries.push(`    switchMode: ${JSON.stringify(switchList)},`);
    if (d.defaultTheme) outputEntries.push(`    defaultTheme: ${JSON.stringify(d.defaultTheme)},`);
    if (d.fallback) outputEntries.push(`    fallback: true,`);

    const lines = [
        '// ThemeCAD theme module — load in the ThemeCAD UI (Open… or ?src=<url>)',
        '// or solve directly to CSS with: node themecad.mjs solve <this-file>',
        'export default {',
        `  project: ${JSON.stringify(d.project || 'My app')},`,
        '',
        '  output: {',
        ...outputEntries,
        '  },',
        '',
        `  pcad: ${formatTemplateLiteral(pcad)},`,
    ];

    const hasPreviewHtml = typeof d.preview?.html === 'string' && d.preview.html.trim().length > 0;
    const hasPreviewCss = typeof d.preview?.css === 'string' && d.preview.css.trim().length > 0;
    if (hasPreviewHtml || hasPreviewCss) {
        lines.push('', '  preview: {');
        if (hasPreviewHtml) lines.push(`    html: ${formatTemplateLiteral(d.preview.html)},`);
        if (hasPreviewCss) lines.push(`    css: ${formatTemplateLiteral(d.preview.css)},`);
        lines.push('  },');
    }

    const proseKeys = [
        'summary',
        'replacements',
        'plumbing',
        'alpha',
        'skip',
        'order',
        'findings',
        'inventory',
        'tokenMap',
        'relations',
        'expected',
    ];
    const docEntries = proseKeys
        .filter((k) => typeof d[k] === 'string' && d[k].trim().length > 0)
        .map((k) => `    ${k}: ${formatTemplateLiteral(d[k])},`);

    if (docEntries.length > 0) {
        lines.push('', '  doc: {', ...docEntries, '  },');
    }

    lines.push('};', '');
    return lines.join('\n');
}

#!/usr/bin/env node
// Zero-dependency markdown-to-HTML generator for ThemeCAD's root documentation
// pages (onboarding.md -> onboarding.html, language.md -> language.html).
// Produces semantic, accessible static HTML readable by both humans and agents,
// with a direct link to the raw .md source.

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESIGNER = path.resolve(__dirname, '../theme-designer');

const DOCS = [
    {
        slug: 'onboarding',
        title: 'ThemeCAD — Onboarding Reference',
        description: 'Quick start, JavaScript theme module format, Node.js CLI reference, and extensible theme manifest guide for ThemeCAD.',
        navLabel: 'ThemeCAD Onboarding',
    },
    {
        slug: 'language',
        title: 'ThemeCAD — Language Guide (OKLab)',
        description: 'Reference for the ThemeCAD OKLab colour constraint language: coordinates, colour literals, variables, point roles, contrast/gamut rules, and themes.',
        navLabel: 'ThemeCAD Language',
    },
    {
        slug: 'pointcad-cli',
        title: 'Point-CAD — CLI Reference',
        description: 'Complete reference for the general Point-CAD Node.js CLI: solving, inspecting, validating, sweeping parameters, and converting .pcad and .json sketches.',
        navLabel: 'Point-CAD CLI',
    },
    {
        slug: 'pointcad-language',
        title: 'Point-CAD — Language Reference (PCS)',
        description: 'Specification of the Point-CAD Sketch (PCS) constraint language: 3D geometry, vector expressions, distance/angle rules, macros, scenarios, and solver.',
        navLabel: 'Point-CAD Language',
    },
];

const escHtml = (s) =>
    String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const slugify = (s) =>
    String(s)
        .toLowerCase()
        .replace(/`[^`]*`/g, (m) => m.slice(1, -1))
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'section';

function renderInline(text) {
    // Protect inline code spans first
    const codeSpans = [];
    let s = text.replace(/`([^`]+)`/g, (_, code) => {
        const idx = codeSpans.length;
        codeSpans.push(`<code>${escHtml(code)}</code>`);
        return `\u0000CODE${idx}\u0000`;
    });

    s = escHtml(s);

    // Links: [label](href)
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
        const cleanHref = href.replace(/&amp;/g, '&');
        return `<a href="${cleanHref}">${label}</a>`;
    });

    // Bold & italic
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');

    // Restore code spans
    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeSpans[Number(idx)]);
    return s;
}

function parseMarkdown(md) {
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    const toc = [];
    let i = 0;

    const isTableSep = (line) => /^\s*\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
    const splitRow = (line) =>
        line
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());

    while (i < lines.length) {
        const line = lines[i];

        // Blank line
        if (!line.trim()) {
            i++;
            continue;
        }

        // Fenced code block
        const fenceMatch = /^```([A-Za-z0-9_-]*)\s*$/.exec(line);
        if (fenceMatch) {
            const lang = fenceMatch[1] || '';
            const buf = [];
            i++;
            while (i < lines.length && !/^```\s*$/.test(lines[i])) {
                buf.push(lines[i]);
                i++;
            }
            if (i < lines.length) i++;
            const cls = lang ? ` class="language-${escHtml(lang)}"` : '';
            out.push(`<pre><code${cls}>${escHtml(buf.join('\n'))}</code></pre>`);
            continue;
        }

        // Horizontal rule
        if (/^---+\s*$/.test(line)) {
            out.push('<hr/>');
            i++;
            continue;
        }

        // Headings
        const hMatch = /^(#{1,4})\s+(.+)$/.exec(line);
        if (hMatch) {
            const level = hMatch[1].length;
            const raw = hMatch[2].trim();
            const id = slugify(raw);
            if (level === 2) toc.push({id, text: raw});
            out.push(`<h${level} id="${id}">${renderInline(raw)}</h${level}>`);
            i++;
            continue;
        }

        // Table
        if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
            const headers = splitRow(line);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
                rows.push(splitRow(lines[i]));
                i++;
            }
            out.push(
                '<div class="table-wrap"><table><thead><tr>' +
                    headers.map((h) => `<th>${renderInline(h)}</th>`).join('') +
                    '</tr></thead><tbody>' +
                    rows
                        .map((r) => '<tr>' + r.map((c) => `<td>${renderInline(c)}</td>`).join('') + '</tr>')
                        .join('') +
                    '</tbody></table></div>'
            );
            continue;
        }

        // Unordered list
        if (/^\s*-\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
                const itemLines = [lines[i].replace(/^\s*-\s+/, '')];
                i++;
                while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*-\s+/.test(lines[i])) {
                    itemLines.push(lines[i].trim());
                    i++;
                }
                items.push(itemLines.join(' '));
            }
            out.push('<ul>' + items.map((it) => `<li>${renderInline(it)}</li>`).join('') + '</ul>');
            continue;
        }

        // Ordered list
        if (/^\s*\d+\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                const itemLines = [lines[i].replace(/^\s*\d+\.\s+/, '')];
                i++;
                while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
                    itemLines.push(lines[i].trim());
                    i++;
                }
                items.push(itemLines.join(' '));
            }
            out.push('<ol>' + items.map((it) => `<li>${renderInline(it)}</li>`).join('') + '</ol>');
            continue;
        }

        // Paragraph
        const pLines = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !/^```/.test(lines[i]) &&
            !/^#{1,4}\s/.test(lines[i]) &&
            !/^---+\s*$/.test(lines[i]) &&
            !/^\s*-\s+/.test(lines[i]) &&
            !/^\s*\d+\.\s+/.test(lines[i])
        ) {
            pLines.push(lines[i].trim());
            i++;
        }
        out.push(`<p>${renderInline(pLines.join(' '))}</p>`);
    }

    return {html: out.join('\n'), toc};
}

function wrapPage(doc, bodyHtml, toc) {
    const docMenuItems = DOCS.map((d) =>
        d.slug === doc.slug
            ? `<a class="active" href="./${d.slug}.html" aria-current="page">${d.navLabel}</a>`
            : `<a href="./${d.slug}.html">${d.navLabel}</a>`
    ).join('\n          ');

    const navLinks = [
        `<a class="brand" href="./index.html">Theme CAD</a>`,
        `<details class="docs-menu" id="theme-menu">
        <summary title="Switch UI colour theme (powered by ThemeCAD)"><span class="theme-dot" data-theme-dot></span><span data-theme-label>Theme</span></summary>
        <div class="docs-dropdown" data-theme-list role="group" aria-label="UI Themes"></div>
      </details>`,
        `<details class="docs-menu" id="docs-menu">
        <summary>Docs: ${escHtml(doc.navLabel)}</summary>
        <nav class="docs-dropdown" aria-label="Documentation">
          ${docMenuItems}
        </nav>
      </details>`,
        `<a class="raw-md" href="./${doc.slug}.md" title="Raw Markdown source (ideal for AI agents)">Raw .md</a>`,
    ].join('\n      ');

    const tocHtml = toc.length
        ? `<nav class="toc" aria-label="On this page"><h2>Contents</h2><ul>${toc
              .map((t) => `<li><a href="#${t.id}">${renderInline(t.text)}</a></li>`)
              .join('')}</ul></nav>`
        : '';

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${escHtml(doc.title)}</title>
  <meta name="description" content="${escHtml(doc.description)}"/>
  <link rel="canonical" href="https://pcad.cognotik.com/${doc.slug}.html"/>
  <meta property="og:image" content="https://tools.cognotik.com/og-image.png"/>
  <link rel="icon" type="image/svg+xml" href="./favicon.svg"/>
  <link rel="icon" type="image/png" sizes="32x32" href="./favicon-32.png"/>
  <link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png"/>
  <link rel="alternate" type="text/markdown" href="./${doc.slug}.md"/>
  <link rel="stylesheet" href="./ui-tokens.css"/>
  <script>(function(){try{var t=localStorage.getItem('pcad-ui-theme');if(t&&t!=='system')document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
  <style>
    :root {
      --bg: var(--color-canvas);
      --surface: var(--color-surface-1);
      --surface-2: var(--color-surface-2);
      --surface-3: var(--color-surface-3);
      --border: var(--color-border);
      --text: var(--color-text);
      --muted: var(--color-text-muted);
      --link: var(--color-link);
      --code-bg: var(--color-surface-2);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font: 15px/1.65 'Inter', system-ui, -apple-system, sans-serif;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      gap: 16px;
      align-items: center;
      flex-wrap: wrap;
      padding: 10px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    header a {
      color: var(--muted);
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
    }
    header a.brand {
      color: var(--text);
      font-weight: 700;
      margin-right: auto;
    }
    header a:hover, header a.active {
      color: var(--link);
    }
    .docs-menu {
      position: relative;
    }
    .docs-menu summary {
      list-style: none;
      padding: 4px 10px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface-2);
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      user-select: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .docs-menu summary::-webkit-details-marker {
      display: none;
    }
    .docs-menu summary::after {
      content: '▾';
      font-size: 11px;
      color: var(--muted);
    }
    .docs-menu summary:hover,
    .docs-menu[open] summary {
      border-color: var(--link);
      color: var(--link);
    }
    .docs-dropdown {
      position: absolute;
      right: 0;
      top: calc(100% + 6px);
      min-width: 210px;
      padding: 6px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      display: flex;
      flex-direction: column;
      gap: 2px;
      z-index: 100;
    }
    .docs-dropdown a,
    .docs-dropdown .theme-option {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      box-sizing: border-box;
      padding: 6px 10px;
      border: 0;
      border-radius: 5px;
      background: transparent;
      color: var(--text);
      font: 13px/1.4 inherit;
      text-align: left;
      white-space: nowrap;
      cursor: pointer;
    }
    .docs-dropdown a:hover,
    .docs-dropdown .theme-option:hover {
      background: var(--surface-3);
      color: var(--link);
    }
    .docs-dropdown a.active,
    .docs-dropdown .theme-option.active {
      background: color-mix(in oklab, var(--color-brand) 16%, transparent);
      color: var(--link);
      font-weight: 600;
    }
    .theme-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1px solid color-mix(in oklab, var(--text) 25%, transparent);
      flex: none;
    }
    .theme-chips {
      display: inline-flex;
      gap: 2px;
      flex: none;
    }
    .theme-chips i {
      display: block;
      width: 10px;
      height: 10px;
      border-radius: 3px;
      border: 1px solid color-mix(in oklab, var(--text) 20%, transparent);
    }
    .docs-dropdown .menu-sep {
      height: 1px;
      background: var(--border);
      margin: 4px 0;
    }
    header a.raw-md {
      padding: 3px 10px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface-2);
      color: var(--text);
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 12px;
    }
    header a.raw-md:hover {
      border-color: var(--link);
      color: var(--link);
    }
    .layout {
      max-width: 1120px;
      margin: 0 auto;
      padding: 32px 24px 64px;
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr);
      gap: 40px;
      align-items: start;
    }
    @media (max-width: 860px) {
      .layout { grid-template-columns: 1fr; gap: 24px; }
      .toc { position: static !important; }
    }
    .toc {
      position: sticky;
      top: 64px;
      padding: 14px 16px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 13px;
    }
    .toc h2 {
      margin: 0 0 8px;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .toc ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .toc li { margin: 5px 0; }
    .toc a { color: var(--muted); text-decoration: none; }
    .toc a:hover { color: var(--link); }
    article { min-width: 0; }
    article h1 { font-size: 28px; margin: 0 0 12px; line-height: 1.25; }
    article h2 { font-size: 21px; margin: 36px 0 12px; padding-bottom: 6px; border-bottom: 1px solid var(--border); }
    article h3 { font-size: 16px; margin: 24px 0 8px; }
    article p { margin: 0 0 14px; }
    article a { color: var(--link); }
    article ul, article ol { margin: 0 0 16px; padding-left: 24px; }
    article li { margin: 5px 0; }
    article hr { border: 0; border-top: 1px solid var(--border); margin: 28px 0; }
    code {
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 0.88em;
      background: var(--code-bg);
      padding: 2px 6px;
      border-radius: 4px;
      border: 1px solid var(--border);
    }
    pre {
      margin: 0 0 18px;
      padding: 14px 16px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow-x: auto;
      line-height: 1.5;
    }
    pre code {
      background: none;
      border: 0;
      padding: 0;
      font-size: 13px;
    }
    .table-wrap {
      overflow-x: auto;
      margin: 0 0 18px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    th, td {
      text-align: left;
      padding: 8px 12px;
      border: 1px solid var(--border);
      vertical-align: top;
    }
    th {
      background: var(--surface);
      font-weight: 600;
    }
  </style>
</head>
<body>
  <header>
      ${navLinks}
  </header>
  <div class="layout">
    ${tocHtml}
    <article>
${bodyHtml}
    </article>
  </div>
  <script type="module">
    import {initThemeSwitcher} from './ui-theme-switcher.js';
    initThemeSwitcher(document.getElementById('theme-menu'));
  </script>
  <script>
    (function () {
      var m = document.getElementById('docs-menu');
      if (!m) return;
      document.addEventListener('click', function (e) {
        if (m.open && !m.contains(e.target)) m.open = false;
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && m.open) m.open = false;
      });
    })();
  </script>
</body>
</html>
`;
}

for (const doc of DOCS) {
    const mdPath = path.join(DESIGNER, `${doc.slug}.md`);
    const htmlPath = path.join(DESIGNER, `${doc.slug}.html`);
    const md = fs.readFileSync(mdPath, 'utf8');
    const {html, toc} = parseMarkdown(md);
    const page = wrapPage(doc, html, toc);
    fs.writeFileSync(htmlPath, page, 'utf8');
    console.log(`Built theme-designer/${doc.slug}.html (${(page.length / 1024).toFixed(1)} KB)`);
}

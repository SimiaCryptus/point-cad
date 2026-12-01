// Shared extensible UI theme switcher backed by ThemeCAD's generated ui-themes.js manifest.
// Adding a new `theme` block to ui-theme.themecad.js and re-running the CLI updates
// ui-tokens.css and ui-themes.js, and every page using this helper picks it up automatically.

import {applyTheme, defaultTheme, getTheme, themes} from './ui-themes.js';

export const STORAGE_KEY = 'pcad-ui-theme';

function resolveSystemScheme() {
    if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
}

function readStoredTheme() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'system') return 'system';
        if (saved && getTheme(saved)) return saved;
    } catch {
        /* ignore storage errors */
    }
    return defaultTheme;
}

function writeStoredTheme(id) {
    try {
        localStorage.setItem(STORAGE_KEY, id);
    } catch {
        /* ignore storage errors */
    }
}

/**
 * Apply the selected theme id ('system' or any id from ui-themes.js), update
 * <meta name="theme-color">, and sync any <point-cad> elements on the page.
 */
export function setUITheme(id, {persist = true, root = document.documentElement} = {}) {
    const target = id === 'system' ? 'system' : getTheme(id) ? id : defaultTheme;
    const applied = applyTheme(target, root);

    const activeTheme = applied ?? getTheme(resolveSystemScheme()) ?? getTheme(defaultTheme);
    if (activeTheme) {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta && activeTheme.swatches?.canvas) {
            meta.setAttribute('content', activeTheme.swatches.canvas);
        }
        for (const cad of document.querySelectorAll('point-cad')) {
            cad.setAttribute('theme', activeTheme.colorScheme);
        }
    }

    if (persist) writeStoredTheme(target);
    return {id: target, theme: activeTheme};
}

/**
 * Mount a dynamic theme selector inside a <select> element or a <details> dropdown
 * (with live colour swatch chips from ui-themes.js).
 */
export function initThemeSwitcher(targetEl = null) {
    const initial = readStoredTheme();

    const syncUI = (activeId) => {
        if (!targetEl) return;
        if (targetEl.tagName === 'SELECT') {
            targetEl.value = activeId;
            return;
        }
        const summary = targetEl.querySelector('summary');
        const activeTheme = activeId === 'system' ? null : getTheme(activeId);
        if (summary) {
            const labelEl = summary.querySelector('[data-theme-label]');
            const dotEl = summary.querySelector('[data-theme-dot]');
            if (labelEl) labelEl.textContent = activeTheme ? activeTheme.label : 'Auto';
            if (dotEl && activeTheme?.swatches) {
                dotEl.style.background = activeTheme.swatches.brand || activeTheme.swatches.canvas;
            } else if (dotEl) {
                dotEl.style.background = 'linear-gradient(135deg, #0a0d14 50%, #f8fafd 50%)';
            }
        }
        for (const btn of targetEl.querySelectorAll('[data-theme-id]')) {
            const isActive = btn.dataset.themeId === activeId;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-pressed', String(isActive));
        }
    };

    if (targetEl && targetEl.tagName === 'SELECT') {
        targetEl.replaceChildren();
        const sysOpt = document.createElement('option');
        sysOpt.value = 'system';
        sysOpt.textContent = 'Auto (System)';
        targetEl.append(sysOpt);
        for (const t of themes) {
            const opt = document.createElement('option');
            opt.value = t.id;
            opt.textContent = t.label;
            targetEl.append(opt);
        }
        targetEl.addEventListener('change', () => {
            const {id} = setUITheme(targetEl.value);
            syncUI(id);
        });
    } else if (targetEl && targetEl.tagName === 'DETAILS') {
        const list = targetEl.querySelector('[data-theme-list]') || targetEl.querySelector('nav, div');
        if (list) {
            list.replaceChildren();
            const makeItem = (id, label, swatches) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'theme-option';
                btn.dataset.themeId = id;
                const chips = document.createElement('span');
                chips.className = 'theme-chips';
                if (swatches) {
                    for (const hex of [swatches.canvas, swatches.surface, swatches.brand, swatches.accent].filter(Boolean)) {
                        const s = document.createElement('i');
                        s.style.background = hex;
                        chips.append(s);
                    }
                } else {
                    const s = document.createElement('i');
                    s.style.background = 'linear-gradient(135deg, #0a0d14 50%, #f8fafd 50%)';
                    chips.append(s);
                }
                const text = document.createElement('span');
                text.textContent = label;
                btn.append(chips, text);
                btn.addEventListener('click', () => {
                    const {id: nextId} = setUITheme(id);
                    syncUI(nextId);
                    targetEl.open = false;
                });
                return btn;
            };
            for (const t of themes) {
                list.append(makeItem(t.id, t.label, t.swatches));
            }
            const sep = document.createElement('div');
            sep.className = 'menu-sep';
            list.append(sep);
            list.append(makeItem('system', 'Auto (System)', null));
        }

        document.addEventListener('click', (e) => {
            if (targetEl.open && !targetEl.contains(e.target)) targetEl.open = false;
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && targetEl.open) targetEl.open = false;
        });
    }

    const {id: appliedId} = setUITheme(initial, {persist: false});
    syncUI(appliedId);

    // Keep open tabs & system preference changes in sync
    if (typeof window !== 'undefined') {
        window.addEventListener('storage', (e) => {
            if (e.key !== STORAGE_KEY) return;
            const next = readStoredTheme();
            setUITheme(next, {persist: false});
            syncUI(next);
        });
        if (window.matchMedia) {
            window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
                if (readStoredTheme() === 'system') {
                    setUITheme('system', {persist: false});
                }
            });
        }
    }

    return {
        themes,
        setTheme: (id) => {
            const res = setUITheme(id);
            syncUI(res.id);
            return res;
        },
    };
}

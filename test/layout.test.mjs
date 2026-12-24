import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clearLayout,
  clampWindowRect,
  deserializeLayout,
  LAYOUT_STORAGE_KEY,
  loadLayout,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  saveLayout,
} from '../theme-designer/ui/layout-store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

describe('layout-store (point-cad.layout.v1)', () => {
  it('uses the versioned storage key point-cad.layout.v1', () => {
    assert.equal(LAYOUT_STORAGE_KEY, 'point-cad.layout.v1');
    assert.equal(MIN_WINDOW_WIDTH, 260);
    assert.equal(MIN_WINDOW_HEIGHT, 120);
  });

  it('clamps floating window rectangles to minimum 260x120 and viewport bounds', () => {
    const small = clampWindowRect({ x: -999, y: -50, w: 100, h: 40 }, 1000, 700);
    assert.equal(small.w, 260);
    assert.equal(small.h, 120);
    assert.equal(small.y, 0);
    assert.ok(small.x >= 120 - small.w);

    const huge = clampWindowRect({ x: 2000, y: 1200, w: 2000, h: 1200 }, 1000, 700);
    assert.equal(huge.w, 984);
    assert.equal(huge.h, 684);
    assert.equal(huge.x, 880);
    assert.equal(huge.y, 660);
  });

  it('round-trips valid layouts and strips malformed fields defensively', () => {
    const storage = makeMemoryStorage();
    const ok = saveLayout(
      {
        activeMobile: 'script',
        zOrder: ['points', 'script'],
        windows: {
          script: { open: true, collapsed: true, dock: 'right', x: 100, y: 80, w: 520, h: 440 },
          points: { open: false, collapsed: false, dock: 'float', x: 40, y: 60, w: 320, h: 280 },
        },
      },
      storage
    );
    assert.equal(ok, true);
    assert.ok(storage._map.has('point-cad.layout.v1'));

    const loaded = loadLayout(storage);
    assert.equal(loaded.version, 1);
    assert.equal(loaded.activeMobile, 'script');
    assert.deepEqual(loaded.zOrder, ['points', 'script']);
    assert.deepEqual(loaded.windows.script, {
      open: true,
      collapsed: true,
      dock: 'right',
      x: 100,
      y: 80,
      w: 520,
      h: 440,
    });

    const sanitized = deserializeLayout({
      version: 1,
      activeMobile: 42,
      zOrder: ['script', 123, '', 'points'],
      windows: {
        script: {
          open: 'yes',
          collapsed: 'no',
          dock: 'invalid-zone',
          x: Number.NaN,
          y: 90,
          w: 100,
          h: 50,
        },
      },
    });
    assert.equal(sanitized.activeMobile, null);
    assert.deepEqual(sanitized.zOrder, ['script', 'points']);
    assert.deepEqual(sanitized.windows.script, {
      open: undefined,
      collapsed: false,
      dock: 'float',
      x: null,
      y: 90,
      w: null,
      h: null,
    });
  });

  it('clears corrupted JSON and degrades silently when storage throws', () => {
    const storage = makeMemoryStorage();
    storage.setItem(LAYOUT_STORAGE_KEY, '{not-valid-json');
    assert.equal(loadLayout(storage), null);
    assert.equal(storage.getItem(LAYOUT_STORAGE_KEY), null);

    const throwingStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };
    assert.equal(loadLayout(throwingStorage), null);
    assert.equal(saveLayout({ windows: {} }, throwingStorage), false);
    assert.equal(clearLayout(throwingStorage), false);
  });
});

describe('workspace UI standards compliance (point-cad theme-designer)', () => {
  it('replaces native CSS resize: both with pointer-captured grips and mobile sheet CSS', () => {
    const css = fs.readFileSync(path.join(ROOT, 'theme-designer', 'ui', 'styles.css'), 'utf8');
    assert.equal(/resize:\s*both/i.test(css), false, 'styles.css must not use native resize: both');
    assert.ok(css.includes('.pc-window-grip'));
    assert.ok(css.includes('cursor: nwse-resize'));
    assert.ok(css.includes('touch-action: none'));
    assert.ok(css.includes('@media (max-width: 760px)'));
    assert.ok(css.includes('max-height: 60dvh'));
    assert.ok(css.includes('env(safe-area-inset-bottom)'));
    assert.ok(css.includes('font-size: 16px'));
    assert.ok(css.includes('min-height: 44px'));
    assert.ok(css.includes('scrollbar-width: none'));
  });

  it('implements pointer-captured drag/resize, ARIA window controls, and layout persistence', () => {
    const domJs = fs.readFileSync(path.join(ROOT, 'theme-designer', 'ui', 'dom.js'), 'utf8');
    const cadJs = fs.readFileSync(path.join(ROOT, 'theme-designer', 'ui', 'point-cad.js'), 'utf8');
    const html = fs.readFileSync(path.join(ROOT, 'theme-designer', 'index.html'), 'utf8');

    assert.ok(domJs.includes('setPointerCapture'));
    assert.ok(domJs.includes('DRAG_DEADZONE = 6'));
    assert.ok(domJs.includes('aria-expanded'));
    assert.ok(domJs.includes('aria-controls'));
    assert.ok(domJs.includes('aria-haspopup'));
    assert.ok(cadJs.includes('Reset layout'));
    assert.ok(cadJs.includes('requestAnimationFrame'));
    assert.ok(html.includes('100dvh'));
    assert.ok(html.includes('viewport-fit=cover'));
  });
});

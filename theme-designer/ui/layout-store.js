// Versioned localStorage persistence and viewport clamping for <point-cad> tool windows.

export const LAYOUT_STORAGE_KEY = 'point-cad.layout.v1';
export const MIN_WINDOW_WIDTH = 260;
export const MIN_WINDOW_HEIGHT = 120;
export const DEFAULT_WINDOW_WIDTH = 380;
export const DOCK_MODES = Object.freeze(['float', 'left', 'right']);

const clamp = (v, lo, hi) => Math.min(Math.max(lo, hi), Math.max(lo, v));

function finiteNum(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isValidDock(v) {
  return typeof v === 'string' && DOCK_MODES.includes(v);
}

/**
 * Clamp a floating window rectangle so its dimensions respect minimums and
 * viewport bounds and its title bar remains reachable inside the container.
 */
export function clampWindowRect(
  rect,
  containerWidth,
  containerHeight,
  {
    minW = MIN_WINDOW_WIDTH,
    minH = MIN_WINDOW_HEIGHT,
    defaultW = DEFAULT_WINDOW_WIDTH,
    defaultH = null,
  } = {}
) {
  const cw = Math.max(minW + 16, finiteNum(containerWidth) ?? 1024);
  const ch = Math.max(minH + 16, finiteNum(containerHeight) ?? 768);
  const maxW = Math.max(minW, cw - 16);
  const maxH = Math.max(minH, ch - 16);

  const rawW = finiteNum(rect?.w) ?? finiteNum(defaultW) ?? DEFAULT_WINDOW_WIDTH;
  const w = Math.round(clamp(rawW, minW, maxW));

  const rawH = finiteNum(rect?.h) ?? finiteNum(defaultH);
  const h = rawH != null ? Math.round(clamp(rawH, minH, maxH)) : null;

  const minX = Math.min(8, 120 - w);
  const maxX = Math.max(minX, cw - 120);
  const rawX = finiteNum(rect?.x) ?? Math.max(8, cw - w - 12);
  const x = Math.round(clamp(rawX, minX, maxX));

  const maxY = Math.max(0, ch - 40);
  const rawY = finiteNum(rect?.y) ?? 52;
  const y = Math.round(clamp(rawY, 0, maxY));

  return { x, y, w, h };
}

/**
 * Defensively deserialize a persisted layout payload.
 * Unknown or malformed fields are ignored; returns null if the payload is unusable.
 */
export function deserializeLayout(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isObject(parsed)) return null;
  if (parsed.version !== undefined && parsed.version !== 1) return null;

  const rawWindows = isObject(parsed.windows) ? parsed.windows : {};
  const windows = {};
  for (const [name, entry] of Object.entries(rawWindows)) {
    if (!name || !isObject(entry)) continue;
    const dock = isValidDock(entry.dock) ? entry.dock : 'float';
    const w = finiteNum(entry.w);
    const h = finiteNum(entry.h);
    windows[name] = {
      open: typeof entry.open === 'boolean' ? entry.open : undefined,
      collapsed: typeof entry.collapsed === 'boolean' ? entry.collapsed : false,
      dock,
      x: finiteNum(entry.x),
      y: finiteNum(entry.y),
      w: w != null && w >= MIN_WINDOW_WIDTH ? w : null,
      h: h != null && h >= MIN_WINDOW_HEIGHT ? h : null,
    };
  }

  const zOrder = Array.isArray(parsed.zOrder)
    ? parsed.zOrder.filter((x) => typeof x === 'string' && x.length > 0)
    : [];

  const activeMobile =
    typeof parsed.activeMobile === 'string' && parsed.activeMobile.length > 0
      ? parsed.activeMobile
      : null;

  return {
    version: 1,
    activeMobile,
    zOrder,
    windows,
  };
}

export function loadLayout(storage = globalThis.localStorage, key = LAYOUT_STORAGE_KEY) {
  if (!storage || typeof storage.getItem !== 'function') return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const layout = deserializeLayout(raw);
    if (!layout) {
      try {
        storage.removeItem(key);
      } catch {
        // ignore cleanup failure
      }
      return null;
    }
    return layout;
  } catch {
    return null;
  }
}

export function saveLayout(layout, storage = globalThis.localStorage, key = LAYOUT_STORAGE_KEY) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    const payload = {
      version: 1,
      activeMobile: layout?.activeMobile ?? null,
      zOrder: Array.isArray(layout?.zOrder) ? layout.zOrder : [],
      windows: isObject(layout?.windows) ? layout.windows : {},
    };
    storage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearLayout(storage = globalThis.localStorage, key = LAYOUT_STORAGE_KEY) {
  if (!storage || typeof storage.removeItem !== 'function') return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

// Minimal DOM helpers shared by the panels.

export function h(tag, attrs = {}, ...children) {
  let el;
  try {
    el = document.createElement(tag);
  } catch (err) {
    console.error(`[dom.h] Failed to create element with tag "${tag}":`, err);
    throw err;
  }
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function')
      el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k === 'disabled') el.disabled = !!v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else {
      try {
        el.setAttribute(k, v === true ? '' : v);
      } catch (err) {
        console.error(`[dom.h] Failed to set attribute "${k}" on <${tag}>:`, err);
      }
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    try {
      el.append(c instanceof Node ? c : String(c));
    } catch (err) {
      console.error(`[dom.h] Failed to append child to <${tag}>:`, c, err);
    }
  }
  return el;
}

export function fmt(n, digits = 3) {
  if (typeof digits !== 'number' || digits < 0) {
    console.warn(`[dom.fmt] Invalid digits value (${digits}), falling back to 3.`);
    digits = 3;
  }
  if (n == null || !Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  if (a !== 0 && (a < 1e-4 || a >= 1e7)) return n.toExponential(2);
  return String(Math.round(n * 10 ** digits) / 10 ** digits);
}

const clamp = (v, lo, hi) => Math.min(Math.max(lo, hi), Math.max(lo, v));
const MIN_WIN_W = 260;
const MIN_WIN_H = 120;
const DRAG_DEADZONE = 6;
let zTop = 20;
let winSeq = 0;

function isControl(target) {
  return target instanceof Element && target.closest('button, input, select, textarea, a') !== null;
}

/** Raise a floating window above its siblings. */
export function bringToFront(el) {
  if (!el || !el.style) {
    console.warn('[dom.bringToFront] Invalid DOM element passed; cannot set z-index:', el);
    return zTop;
  }
  const next = ++zTop;
  el.style.zIndex = String(next);
  return next;
}

/** Sync the internal z-index counter when restoring persisted stacking order. */
export function syncZTop(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > zTop) {
    zTop = Math.floor(value);
  }
}

/**
 * Floating tool window: draggable title bar (6px deadzone), collapse/expand,
 * options menu trigger, close button, and pointer-captured resize grip.
 * Dispatches bubbling events:
 * - `pc-window-close`
 * - `pc-window-collapse`
 * - `pc-window-menu` (`{ anchor }`)
 * - `pc-window-focus`
 * - `pc-window-move` (`{ x, y, dock }`)
 * - `pc-window-resize` (`{ w, h, x, y }` or `{ reset: true }`)
 */
export function panelShell(title, body, { onClose = null, fill = false } = {}) {
  const seq = ++winSeq;
  const slug =
    String(title ?? 'window')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'window';
  const titleId = `pc-win-${slug}-${seq}-title`;
  const bodyId = `pc-win-${slug}-${seq}-body`;

  const win = h('section', {
    class: 'pc-window',
    role: 'region',
    'aria-labelledby': titleId,
    dataset: { dock: 'float' },
  });

  const titleEl = h('span', { class: 'pc-panel-title', id: titleId }, title);

  const collapseBtn = h(
    'button',
    {
      class: 'pc-window-btn pc-window-collapse',
      type: 'button',
      title: `Collapse ${title}`,
      'aria-label': `Collapse ${title}`,
      'aria-expanded': 'true',
      'aria-controls': bodyId,
      onclick: () => {
        win.dispatchEvent(new CustomEvent('pc-window-collapse', { bubbles: true }));
      },
    },
    '▾'
  );

  const menuBtn = h(
    'button',
    {
      class: 'pc-window-btn pc-window-menu-btn',
      type: 'button',
      title: `${title} window options`,
      'aria-label': `${title} window options`,
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
      onclick: () => {
        win.dispatchEvent(
          new CustomEvent('pc-window-menu', {
            bubbles: true,
            detail: { anchor: menuBtn },
          })
        );
      },
    },
    '⋮'
  );

  const closeBtn = h(
    'button',
    {
      class: 'pc-window-btn pc-window-close',
      type: 'button',
      title: `Close ${title}`,
      'aria-label': `Close ${title}`,
      onclick: () => {
        try {
          if (onClose) onClose();
          else win.dispatchEvent(new CustomEvent('pc-window-close', { bubbles: true }));
        } catch (err) {
          console.error(`[dom.panelShell] Error during window close action for "${title}":`, err);
        }
      },
    },
    '✕'
  );

  const tools = h('div', { class: 'pc-window-tools' }, collapseBtn, menuBtn, closeBtn);
  const head = h('header', { class: 'pc-window-head' }, titleEl, tools);
  const bodyWrap = h(
    'div',
    { id: bodyId, class: `pc-panel-body${fill ? ' pc-panel-fill' : ''}` },
    body
  );
  const grip = h('div', {
    class: 'pc-window-grip',
    'aria-hidden': 'true',
    title: 'Drag to resize · double-click to reset size',
  });

  win.append(head, bodyWrap, grip);

  // Focus-raise in capture phase so clicking anywhere inside a floating window brings it to front.
  win.addEventListener(
    'pointerdown',
    () => {
      if (win.closest('.pc-mobile')) return;
      bringToFront(win);
      win.dispatchEvent(new CustomEvent('pc-window-focus', { bubbles: true }));
    },
    true
  );

  // Double-click title bar to collapse/expand (ignoring interactive buttons and mobile sheet mode).
  head.addEventListener('dblclick', (e) => {
    if (isControl(e.target) || win.closest('.pc-mobile')) return;
    win.dispatchEvent(new CustomEvent('pc-window-collapse', { bubbles: true }));
  });

  // Pointer-captured header drag with 6px deadzone.
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || isControl(e.target) || win.closest('.pc-mobile')) return;
    const parent = win.offsetParent ?? win.parentElement;
    if (!parent) {
      console.warn(
        `[dom.panelShell] Cannot drag window "${title}": missing offsetParent or parentElement.`
      );
      return;
    }
    const rootEl = win.closest('.pc-root');
    const sx = e.clientX;
    const sy = e.clientY;
    let x0 = win.offsetLeft;
    let y0 = win.offsetTop;
    let dragging = false;

    const move = (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_DEADZONE) return;
        dragging = true;
        if (win.dataset.dock === 'left' || win.dataset.dock === 'right') {
          const pr = parent.getBoundingClientRect();
          const wr = win.getBoundingClientRect();
          x0 = Math.round(wr.left - pr.left);
          y0 = Math.round(wr.top - pr.top);
          win.dataset.dock = 'float';
          win.classList.remove('pc-dock-left', 'pc-dock-right');
          win.style.bottom = '';
          win.style.left = `${x0}px`;
          win.style.top = `${y0}px`;
          win.style.right = 'auto';
          win.style.width = `${Math.round(wr.width)}px`;
          if (!win.classList.contains('pc-collapsed')) {
            win.style.height = `${Math.round(Math.min(wr.height, Math.max(MIN_WIN_H, parent.clientHeight - 80)))}px`;
          }
        } else {
          x0 = win.offsetLeft;
          y0 = win.offsetTop;
          win.style.left = `${x0}px`;
          win.style.top = `${y0}px`;
          win.style.right = 'auto';
        }
        win.classList.add('pc-is-dragging');
        rootEl?.classList.add('pc-dragging');
      }
      const w = win.offsetWidth || 380;
      const minX = Math.min(8, 120 - w);
      const maxX = Math.max(minX, parent.clientWidth - 120);
      const nx = clamp(x0 + ev.clientX - sx, minX, maxX);
      const ny = clamp(y0 + ev.clientY - sy, 0, Math.max(0, parent.clientHeight - 40));
      win.style.left = `${Math.round(nx)}px`;
      win.style.top = `${Math.round(ny)}px`;
    };

    const stop = () => {
      head.removeEventListener('pointermove', move);
      head.removeEventListener('pointerup', stop);
      head.removeEventListener('pointercancel', stop);
      try {
        if (head.hasPointerCapture && head.hasPointerCapture(e.pointerId)) {
          head.releasePointerCapture(e.pointerId);
        }
      } catch (err) {
        console.warn(
          `[dom.panelShell] Failed to release pointer capture ${e.pointerId} for "${title}":`,
          err
        );
      }
      if (!dragging) return;
      win.classList.remove('pc-is-dragging');
      rootEl?.classList.remove('pc-dragging');
      win.dispatchEvent(
        new CustomEvent('pc-window-move', {
          bubbles: true,
          detail: {
            x: win.offsetLeft,
            y: win.offsetTop,
            dock: win.dataset.dock || 'float',
          },
        })
      );
    };

    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', stop);
    head.addEventListener('pointercancel', stop);
    try {
      head.setPointerCapture(e.pointerId);
    } catch (err) {
      console.warn(
        `[dom.panelShell] Failed to set pointer capture ${e.pointerId} on "${title}":`,
        err
      );
    }
  });

  // Pointer-captured bottom-right resize grip (replaces native CSS resize: both).
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || win.closest('.pc-mobile') || win.classList.contains('pc-collapsed')) {
      return;
    }
    const parent = win.offsetParent ?? win.parentElement;
    if (!parent) return;
    e.preventDefault();
    e.stopPropagation();

    const rootEl = win.closest('.pc-root');
    const sx = e.clientX;
    const sy = e.clientY;
    const startW = win.offsetWidth;
    const startH = win.offsetHeight;
    const dock = win.dataset.dock || 'float';

    if (dock === 'float') {
      const curLeft = win.offsetLeft;
      const curTop = win.offsetTop;
      win.style.left = `${curLeft}px`;
      win.style.top = `${curTop}px`;
      win.style.right = 'auto';
    }

    win.classList.add('pc-is-resizing');
    rootEl?.classList.add('pc-resizing');

    const move = (ev) => {
      const maxW = Math.max(MIN_WIN_W, parent.clientWidth - 16);
      const maxH = Math.max(MIN_WIN_H, parent.clientHeight - 16);
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (dock === 'right') {
        const nw = clamp(startW - dx, MIN_WIN_W, maxW);
        win.style.width = `${Math.round(nw)}px`;
      } else if (dock === 'left') {
        const nw = clamp(startW + dx, MIN_WIN_W, maxW);
        win.style.width = `${Math.round(nw)}px`;
      } else {
        const nw = clamp(startW + dx, MIN_WIN_W, maxW);
        const nh = clamp(startH + dy, MIN_WIN_H, maxH);
        win.style.width = `${Math.round(nw)}px`;
        win.style.height = `${Math.round(nh)}px`;
      }
    };

    const stop = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', stop);
      grip.removeEventListener('pointercancel', stop);
      try {
        if (grip.hasPointerCapture && grip.hasPointerCapture(e.pointerId)) {
          grip.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release errors
      }
      win.classList.remove('pc-is-resizing');
      rootEl?.classList.remove('pc-resizing');
      win.dispatchEvent(
        new CustomEvent('pc-window-resize', {
          bubbles: true,
          detail: {
            w: Math.round(win.offsetWidth),
            h: dock === 'float' ? Math.round(win.offsetHeight) : null,
            x: dock === 'float' ? win.offsetLeft : null,
            y: dock === 'float' ? win.offsetTop : null,
          },
        })
      );
    };

    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', stop);
    grip.addEventListener('pointercancel', stop);
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {
      // fallback if pointer capture is unavailable
    }
  });

  // Double-click grip to reset default window size.
  grip.addEventListener('dblclick', (e) => {
    if (win.closest('.pc-mobile')) return;
    e.preventDefault();
    e.stopPropagation();
    win.dispatchEvent(
      new CustomEvent('pc-window-resize', {
        bubbles: true,
        detail: { reset: true },
      })
    );
  });

  return win;
}

export function statusDot(status, title) {
  if (!status) {
    console.warn('[dom.statusDot] Missing status argument, defaulting to "unknown".');
    status = 'unknown';
  }
  return h('span', { class: `pc-dot pc-status-${status}`, title: title ?? status });
}

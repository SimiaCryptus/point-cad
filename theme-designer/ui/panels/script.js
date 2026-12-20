import { h, panelShell } from '../dom.js';
import { mountMonacoEditor } from '../monaco-pcs.js';

export function createScriptPanel(ctx) {
  if (!ctx) {
    console.error('createScriptPanel initialized without ctx');
  }
  let dirty = false;
  const history = [];
  let hIdx = 0;

  let monacoHandle = null;
  let monacoState = 'idle'; // 'idle' | 'loading' | 'ready' | 'failed'
  let suppressChange = false;

  // Fallback textarea (shown immediately and kept if Monaco CDN is unavailable)
  const ta = h('textarea', { class: 'pc-script pc-grow', spellcheck: 'false', rows: 18 });
  const monacoHost = h('div', { class: 'pc-monaco-host pc-grow', hidden: true });
  const editorWrap = h('div', { class: 'pc-editor-wrap pc-grow' }, ta, monacoHost);

  const errBox = h('div', { class: 'pc-errors' });
  const applyBtn = h(
    'button',
    { class: 'pc-btn pc-primary', type: 'button', onclick: apply },
    'Apply script'
  );
  const revertBtn = h('button', { class: 'pc-btn', type: 'button', onclick: revert }, 'Revert');
  const consoleIn = h('input', {
    type: 'text',
    class: 'pc-in pc-console',
    placeholder: 'console › point E at (10, 20, 30) · solve · set theta = 45',
  });

  function getEditorValue() {
    return monacoHandle ? monacoHandle.getValue() : ta.value;
  }

  function setEditorValue(text) {
    const next = text ?? '';
    if (ta.value !== next) ta.value = next;
    if (monacoHandle && monacoHandle.getValue() !== next) {
      suppressChange = true;
      try {
        monacoHandle.setValue(next);
      } finally {
        suppressChange = false;
      }
    }
  }

  function isEditorFocused() {
    if (monacoHandle) return monacoHandle.hasFocus();
    return ta.matches(':focus');
  }

  ta.addEventListener('input', () => {
    dirty = true;
    el.classList.add('pc-dirty');
  });
  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      apply();
    }
  });
  consoleIn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const line = consoleIn.value.trim();
      if (!line) return;
      try {
        if (typeof ctx?.exec !== 'function') {
          console.error('ctx.exec is not a function');
          showErrors([{ message: 'Execution context missing exec method' }], 'console');
          return;
        }
        const res = ctx.exec(line);
        if (res && res.ok) {
          history.push(line);
          hIdx = history.length;
          consoleIn.value = '';
          showErrors([]);
        } else {
          const errors = res?.errors || [{ message: 'Command failed' }];
          console.warn('Script console command failed:', line, errors);
          showErrors(errors, 'console');
        }
      } catch (err) {
        console.error('Exception executing script console command:', line, err);
        showErrors([{ message: err.message || String(err) }], 'console');
      }
    } else if (e.key === 'ArrowUp' && history.length) {
      hIdx = Math.max(0, hIdx - 1);
      consoleIn.value = history[hIdx];
      e.preventDefault();
    } else if (e.key === 'ArrowDown' && history.length) {
      hIdx = Math.min(history.length, hIdx + 1);
      consoleIn.value = history[hIdx] ?? '';
      e.preventDefault();
    }
  });

  const body = h(
    'div',
    { class: 'pc-fill' },
    editorWrap,
    h('div', { class: 'pc-row' }, applyBtn, revertBtn),
    errBox,
    consoleIn
  );
  const el = panelShell('Script', body, { fill: true });
  el.style.width = '520px';
  el.style.height = '440px';

  // Keep Monaco sized to the floating window when resized
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (monacoHandle && !el.hidden) {
        monacoHandle.layout();
      }
    });
    ro.observe(editorWrap);
  }

  function ensureMonaco() {
    if (monacoState !== 'idle' || typeof window === 'undefined') return;
    monacoState = 'loading';
    mountMonacoEditor(monacoHost, {
      value: ta.value,
      readonly: Boolean(ctx?.readonly),
      ctx,
      onChange: (val) => {
        if (suppressChange) return;
        ta.value = val;
        dirty = true;
        el.classList.add('pc-dirty');
      },
      onApply: () => apply(),
    })
      .then((handle) => {
        monacoHandle = handle;
        monacoState = 'ready';
        ta.hidden = true;
        monacoHost.hidden = false;
        if (!dirty && typeof ctx?.toScript === 'function') {
          setEditorValue(ctx.toScript());
        } else if (ta.value !== handle.getValue()) {
          setEditorValue(ta.value);
        }
        requestAnimationFrame(() => handle.layout());
      })
      .catch((err) => {
        monacoState = 'failed';
        console.warn(
          '[ScriptPanel] Monaco Editor unavailable, using plain textarea:',
          err?.message ?? err
        );
      });
  }

  function apply() {
    try {
      if (typeof ctx?.fromScript !== 'function') {
        console.error('ctx.fromScript is not a function');
        showErrors([{ line: 0, message: 'Script execution context missing fromScript method' }]);
        return;
      }
      const res = ctx.fromScript(getEditorValue());
      if (res && res.ok) {
        dirty = false;
        el.classList.remove('pc-dirty');
        showErrors([]);
      } else {
        const errors = res?.errors || [{ line: 0, message: 'Failed to apply script' }];
        console.warn('Script execution returned errors:', errors);
        showErrors(errors);
      }
    } catch (err) {
      console.error('Exception applying script:', err);
      showErrors([{ line: 0, message: err.message || String(err) }]);
    }
  }

  function revert() {
    try {
      dirty = false;
      el.classList.remove('pc-dirty');
      update();
      showErrors([]);
    } catch (err) {
      console.error('Exception reverting script:', err);
    }
  }

  function showErrors(errors = [], where) {
    const list = Array.isArray(errors) ? errors : [errors];
    if (list.length > 0) {
      console.warn(`Script panel error(s) [${where || 'script'}]:`, list);
    }
    errBox.replaceChildren(
      ...list.map((e) => {
        const msg = typeof e === 'string' ? e : (e?.message ?? String(e));
        const prefix =
          where === 'console' ? 'console: ' : e && e.line != null ? `line ${e.line}: ` : '';
        return h('div', { class: 'pc-error' }, `${prefix}${msg}`);
      })
    );
  }

  function update() {
    try {
      const ro = Boolean(ctx?.readonly);
      ta.disabled = ro;
      consoleIn.disabled = ro;
      applyBtn.disabled = ro;
      revertBtn.disabled = ro;
      if (monacoHandle) {
        monacoHandle.setReadOnly(ro);
        monacoHandle.setTheme();
        if (!el.hidden) requestAnimationFrame(() => monacoHandle.layout());
      } else if (!el.hidden) {
        ensureMonaco();
      }
      if (dirty || isEditorFocused()) return;
      if (typeof ctx?.toScript !== 'function') {
        return;
      }
      const text = ctx.toScript();
      setEditorValue(text ?? '');
    } catch (err) {
      console.error('Exception during script panel update:', err);
    }
  }

  return { el, update, showErrors };
}

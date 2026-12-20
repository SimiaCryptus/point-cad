import { h, panelShell } from '../dom.js';

export function createLogPanel(ctx) {
  const pre = h('pre', {
    class: 'pc-log-output pc-grow',
    role: 'log',
    'aria-live': 'polite',
    'aria-label': 'Event log',
  });

  const countLabel = h('span', { class: 'pc-muted pc-log-count' }, '0 lines');
  const copyBtn = h(
    'button',
    {
      class: 'pc-btn',
      type: 'button',
      title: 'Copy log output to clipboard',
      onclick: () => {
        const text = (ctx.logs ?? []).join('\n');
        navigator.clipboard?.writeText(text).then(
          () => {
            copyBtn.textContent = 'Copied';
            setTimeout(() => {
              copyBtn.textContent = 'Copy';
            }, 1500);
          },
          () => {
            copyBtn.textContent = 'Copy failed';
            setTimeout(() => {
              copyBtn.textContent = 'Copy';
            }, 1500);
          }
        );
      },
    },
    'Copy'
  );
  const clearBtn = h(
    'button',
    {
      class: 'pc-btn',
      type: 'button',
      title: 'Clear log output',
      onclick: () => ctx.clearLog?.(),
    },
    'Clear'
  );

  const body = h(
    'div',
    { class: 'pc-fill' },
    pre,
    h(
      'div',
      { class: 'pc-row pc-gap' },
      countLabel,
      h('span', { class: 'pc-spacer' }),
      copyBtn,
      clearBtn
    )
  );
  const el = panelShell('Log', body, { fill: true });
  el.style.width = '460px';
  el.style.height = '240px';

  let lastCount = -1;

  function update() {
    const lines = ctx.logs ?? [];
    if (lines.length === lastCount) return;
    lastCount = lines.length;
    pre.textContent = lines.join('\n');
    pre.scrollTop = pre.scrollHeight;
    countLabel.textContent = `${lines.length} ${lines.length === 1 ? 'line' : 'lines'}`;
    copyBtn.disabled = lines.length === 0;
    clearBtn.disabled = lines.length === 0;
  }

  return { el, update };
}

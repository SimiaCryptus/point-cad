import { h, panelShell } from '../dom.js';

export function createDocumentPanel(ctx) {
  const badgeEl = h('span', { class: 'pc-doc-badge', hidden: true });
  const titleEl = h('div', { class: 'pc-doc-title' }, 'Untitled Drawing');
  const descEl = h('div', { class: 'pc-doc-desc' });
  const metaList = h('dl', { class: 'pc-doc-meta-grid' });

  const scenarioSel = h('select', {
    class: 'pc-in pc-doc-scenario-sel',
    'aria-label': 'Active scenario',
    onchange: () => {
      ctx.setActiveScenario?.(scenarioSel.value);
      ctx.addLog?.(`scenario: ${scenarioSel.value}`);
    },
  });
  const scenarioRow = h(
    'div',
    { class: 'pc-row pc-gap pc-doc-scenario', hidden: true },
    h('label', {}, 'Scenario'),
    scenarioSel
  );

  const headRow = h('div', { class: 'pc-row pc-gap pc-doc-head' }, titleEl, badgeEl);
  const body = h('div', { class: 'pc-doc-panel' }, headRow, descEl, scenarioRow, metaList);
  const el = panelShell('Document', body);
  el.style.width = '360px';

  function update() {
    const sk = ctx.sketch;
    const info = ctx.documentInfo ?? {};
    const meta = sk?.meta ?? {};
    const pts = sk?.points?.length ?? 0;
    const vars = sk?.variables?.length ?? 0;
    const cons = sk?.constraints?.length ?? 0;
    const scens = sk?.scenarios ?? [];

    const sourceBase = info.source
      ? (info.source
          .split('/')
          .pop()
          ?.replace(/\.(pcad|tcad|json|js|mjs)$/i, '') ?? '')
      : '';
    const title = info.title || meta.project || meta.name || sourceBase || 'Untitled Drawing';
    const category = info.category || (sk?.space === 'oklab' ? 'ThemeCAD' : '');
    const description = info.description || meta.description || meta.summary || '';

    titleEl.textContent = title;
    badgeEl.textContent = category;
    badgeEl.hidden = !category;

    descEl.textContent = description || 'No description provided for this drawing.';
    descEl.classList.toggle('pc-muted', !description);

    scenarioRow.hidden = scens.length === 0;
    if (scens.length > 0) {
      const active = ctx.activeScenario ?? scens[0].id;
      scenarioSel.replaceChildren(...scens.map((s) => h('option', { value: s.id }, s.id)));
      if (scens.some((s) => s.id === active)) {
        scenarioSel.value = active;
      }
    }

    const rows = [
      ['Space', sk?.space ?? 'euclidean3'],
      ['Units', `${sk?.units?.length ?? 'mm'} / ${sk?.units?.angle ?? 'deg'}`],
      [
        'Entities',
        `${vars} var${vars === 1 ? '' : 's'} · ${pts} pt${pts === 1 ? '' : 's'} · ${cons} constraint${cons === 1 ? '' : 's'}`,
      ],
    ];
    if (scens.length > 0) {
      rows.push(['Scenarios', scens.map((s) => s.id).join(', ')]);
    }
    if (info.source) {
      rows.push(['Source', info.source]);
    }
    if (ctx.result) {
      const r = ctx.result;
      rows.push([
        'Solver',
        r.converged
          ? `Converged (${r.iterations} iter, res ${r.residualNorm.toExponential(2)})`
          : `Not converged (${r.iterations} iter)`,
      ]);
    }

    metaList.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  }

  return { el, update };
}

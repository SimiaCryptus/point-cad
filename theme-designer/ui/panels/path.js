// Path / Motion tool window: adaptive parametric scenario interpolation,
// keyframe density bar, interactive 60 FPS scrubber and playback controls.
import { fmt, h, panelShell } from '../dom.js';
import { defaultPathTolerance, refinePathAsync } from '../../core/index.js';

export function createPathPanel(ctx) {
  let abortCtrl = null;
  let playing = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let lastSpace = null;

  const sourceSel = h('select', { class: 'pc-in' });
  const closedChk = h('input', { type: 'checkbox' });
  const tolIn = h('input', {
    type: 'number',
    step: 'any',
    min: '0',
    class: 'pc-in pc-in-num',
    title: 'Maximum allowed linear interpolation point error',
  });
  const resTolIn = h('input', {
    type: 'number',
    step: 'any',
    min: '0',
    placeholder: 'auto',
    class: 'pc-in pc-in-num',
    title: 'Optional maximum constraint residual at interpolated probes',
  });
  const depthIn = h('input', {
    type: 'number',
    min: '1',
    max: '16',
    step: '1',
    value: '8',
    class: 'pc-in pc-in-num',
  });
  const maxKfIn = h('input', {
    type: 'number',
    min: '4',
    max: '1024',
    step: '1',
    value: '128',
    class: 'pc-in pc-in-num',
  });

  const refineBtn = h(
    'button',
    {
      class: 'pc-btn pc-primary',
      type: 'button',
      onclick: () => (abortCtrl ? cancelRefine() : runRefine()),
    },
    'Refine path'
  );
  const clearBtn = h(
    'button',
    {
      class: 'pc-btn',
      type: 'button',
      onclick: () => {
        stopPlay();
        ctx.setPathResult(null);
      },
    },
    'Clear'
  );

  // Scrubber & playback
  const densityBar = h('div', { class: 'pc-path-density', title: 'Adaptive keyframe distribution' });
  const slider = h('input', {
    type: 'range',
    min: '0',
    max: '1',
    step: '0.001',
    value: '0',
    class: 'pc-path-slider',
    disabled: true,
    oninput: () => {
      const u = Number(slider.value);
      ctx.setPathParam(u);
    },
  });
  const playBtn = h(
    'button',
    {
      class: 'pc-btn',
      type: 'button',
      disabled: true,
      onclick: () => (playing ? stopPlay() : startPlay()),
    },
    'Play'
  );
  const loopChk = h('input', { type: 'checkbox', checked: true });
  const paramReadout = h('span', { class: 'pc-muted pc-path-readout' }, 'u = 0.000');

  const scrubberBox = h(
    'div',
    { class: 'pc-path-scrubber' },
    densityBar,
    slider,
    h(
      'div',
      { class: 'pc-row pc-gap' },
      playBtn,
      h('label', { class: 'pc-inline-check' }, loopChk, ' Loop'),
      h('span', { class: 'pc-spacer' }),
      paramReadout
    )
  );

  const statsEl = h('div', { class: 'pc-path-stats pc-muted' });
  const warnEl = h('ul', { class: 'pc-path-warnings' });

  const form = h(
    'div',
    { class: 'pc-path-form' },
    h('div', { class: 'pc-row pc-gap' }, h('label', {}, 'Path'), sourceSel),
    h(
      'div',
      { class: 'pc-path-grid' },
      h('label', {}, 'Tolerance', tolIn),
      h('label', {}, 'Residual tol', resTolIn),
      h('label', {}, 'Max depth', depthIn),
      h('label', {}, 'Max keyframes', maxKfIn)
    ),
    h(
      'div',
      { class: 'pc-row pc-gap' },
      h('label', { class: 'pc-inline-check' }, closedChk, ' Closed loop'),
      h('span', { class: 'pc-spacer' }),
      refineBtn,
      clearBtn
    )
  );

  const body = h('div', { class: 'pc-path-body' }, form, scrubberBox, statsEl, warnEl);
  const el = panelShell('Path', body);
  el.style.width = '340px';

  function stopPlay() {
    playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    playBtn.textContent = 'Play';
  }

  function startPlay() {
    if (!ctx.pathResult) return;
    playing = true;
    playBtn.textContent = 'Pause';
    lastFrameMs = performance.now();
    const tick = (now) => {
      if (!playing || !ctx.pathResult) return;
      const dt = Math.min(0.1, (now - lastFrameMs) / 1000);
      lastFrameMs = now;
      let u = ctx.pathU + dt * 0.25; // 4-second full sweep
      if (u > 1) {
        if (loopChk.checked) u = u - Math.floor(u);
        else {
          u = 1;
          stopPlay();
        }
      }
      slider.value = String(u);
      ctx.setPathParam(u);
      if (playing) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function cancelRefine() {
    if (abortCtrl) {
      abortCtrl.abort();
      abortCtrl = null;
    }
    refineBtn.textContent = 'Refine path';
  }

  async function runRefine() {
    const sk = ctx.sketch;
    const scens = sk.scenarios ?? [];
    if (scens.length < 2) {
      statsEl.textContent = 'Define at least 2 scenarios to interpolate a path.';
      return;
    }
    stopPlay();
    const selVal = sourceSel.value;
    let pathSpec;
    if (selVal.startsWith('path:')) {
      const pid = selVal.slice(5);
      const declared = (sk.paths ?? []).find((p) => p.id === pid);
      pathSpec = declared ? { ...declared, closed: closedChk.checked } : scens.map((s) => s.id);
    } else if (selVal === 'pair' && scens.length >= 2) {
      pathSpec = { scenarios: [scens[0].id, scens[1].id], closed: closedChk.checked };
    } else {
      pathSpec = { scenarios: scens.map((s) => s.id), closed: closedChk.checked };
    }

    const tol = Number(tolIn.value);
    const resTol = resTolIn.value.trim() ? Number(resTolIn.value) : null;
    const maxDepth = Math.max(1, Math.round(Number(depthIn.value) || 8));
    const maxKeyframes = Math.max(4, Math.round(Number(maxKfIn.value) || 128));

    abortCtrl = new AbortController();
    refineBtn.textContent = 'Cancel';
    statsEl.textContent = 'Refining path…';
    warnEl.replaceChildren();

    try {
      const result = await refinePathAsync(sk, pathSpec, ctx.registry, {
        tolerance: Number.isFinite(tol) && tol > 0 ? tol : defaultPathTolerance(sk.space),
        residualTolerance: Number.isFinite(resTol) && resTol > 0 ? resTol : null,
        maxDepth,
        maxKeyframes,
        signal: abortCtrl.signal,
        onProgress: (p) => {
          statsEl.textContent = `Refining… ${p.keyframeCount} keyframes (${p.solveCount} solves)`;
        },
      });
      abortCtrl = null;
      refineBtn.textContent = 'Refine path';
      ctx.setPathResult(result);
    } catch (err) {
      abortCtrl = null;
      refineBtn.textContent = 'Refine path';
      console.error('[PathPanel] Path refinement failed:', err);
      statsEl.textContent = `Error: ${err.message}`;
    }
  }

  function renderDensity(res) {
    densityBar.replaceChildren();
    if (!res || !res.keyframes?.length) return;
    for (const seg of res.segments ?? []) {
      const left = `${(seg.u0 * 100).toFixed(3)}%`;
      const width = `${Math.max(0.2, (seg.u1 - seg.u0) * 100).toFixed(3)}%`;
      const cls =
        seg.status === 'ok'
          ? 'pc-seg-ok'
          : seg.status === 'infeasible' || seg.status === 'discontinuity'
            ? 'pc-seg-bad'
            : 'pc-seg-warn';
      densityBar.append(
        h('span', {
          class: `pc-path-seg ${cls}`,
          style: `left:${left};width:${width}`,
          title: `u=[${seg.u0.toFixed(3)}, ${seg.u1.toFixed(3)}] err=${seg.maxPointError.toExponential(2)} (${seg.status})`,
        })
      );
    }
    for (const kf of res.keyframes) {
      densityBar.append(
        h('span', {
          class: `pc-path-tick${kf.scenario ? ' pc-path-tick-ep' : ''}`,
          style: `left:${(kf.u * 100).toFixed(3)}%`,
          title: kf.scenario ? `Scenario: ${kf.scenario} (u=${kf.u.toFixed(3)})` : `Keyframe u=${kf.u.toFixed(3)}`,
        })
      );
    }
  }

  function update() {
    const sk = ctx.sketch;
    const scens = sk.scenarios ?? [];
    const paths = sk.paths ?? [];

    if (lastSpace !== sk.space) {
      lastSpace = sk.space;
      tolIn.value = String(defaultPathTolerance(sk.space));
    }

    const prevSel = sourceSel.value;
    const opts = [];
    for (const p of paths) {
      opts.push(h('option', { value: `path:${p.id}` }, `${p.id} (${p.scenarios.join(' → ')})`));
    }
    if (scens.length >= 2) {
      opts.push(
        h('option', { value: 'all' }, `All scenarios (${scens.map((s) => s.id).join(' → ')})`)
      );
      if (scens.length > 2) {
        opts.push(h('option', { value: 'pair' }, `${scens[0].id} → ${scens[1].id}`));
      }
    } else {
      opts.push(h('option', { value: '' }, 'Need ≥ 2 scenarios'));
    }
    sourceSel.replaceChildren(...opts);
    if ([...sourceSel.options].some((o) => o.value === prevSel)) sourceSel.value = prevSel;

    const hasScenarios = scens.length >= 2;
    refineBtn.disabled = !hasScenarios && !abortCtrl;

    const res = ctx.pathResult;
    slider.disabled = !res;
    playBtn.disabled = !res;
    clearBtn.disabled = !res;
    if (res) {
      slider.value = String(ctx.pathU ?? 0);
      const sample = ctx.pathSample;
      const segTag = sample?.segmentStatus && sample.segmentStatus !== 'ok' ? ` [${sample.segmentStatus}]` : '';
      paramReadout.textContent = `u = ${fmt(ctx.pathU ?? 0, 3)}${segTag}`;
      renderDensity(res);
      const st = res.stats;
      statsEl.textContent =
        `${st.keyframeCount} keyframes · ${st.solveCount} solves · max err ${st.maxPointError.toExponential(2)} · ${st.durationMs}ms` +
        (st.allWithinTolerance ? ' · OK' : ' · partial');
      warnEl.replaceChildren(...(st.warnings ?? []).map((w) => h('li', {}, w)));
    } else {
      densityBar.replaceChildren();
      paramReadout.textContent = 'u = 0.000';
      if (!abortCtrl) {
        statsEl.textContent = hasScenarios
          ? 'Click "Refine path" to compute adaptive keyframes.'
          : 'Add at least 2 scenarios to interpolate between them.';
      }
      warnEl.replaceChildren();
    }
  }

  return { el, update };
}

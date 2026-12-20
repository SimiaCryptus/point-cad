// Path / Motion tool window: adaptive parametric scenario interpolation,
// closed-loop cycle playback, all-pairs state-grid linear mixing, and dynamic
// random-walk playback across the valid state grid.
import { fmt, h, panelShell } from '../dom.js';
import {
  chooseNextWalkTarget,
  defaultPathTolerance,
  getScenarioEdge,
  refinePathAsync,
  refineScenarioGraphAsync,
} from '../../core/index.js';

const smoothstep = (x) => x * x * (3 - 2 * x);

export function createPathPanel(ctx) {
  let abortCtrl = null;
  let playing = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let lastSpace = null;
  let mode = 'cycle'; // 'cycle' | 'pair' | 'graph'
  let lastPairStart = null;
  let lastPairEnd = null;
  let walkPrev = null;
  let walkProgress = 0;
  let walkDwell = 0;
  let speedScale = 1;

  const modeSel = h(
    'select',
    {
      class: 'pc-in',
      onchange: () => {
        stopPlay();
        mode = modeSel.value;
        update();
      },
    },
    h('option', { value: 'cycle' }, 'Cycle (closed loop)'),
    h('option', { value: 'pair' }, 'State to state (A → B)'),
    h('option', { value: 'graph' }, 'All pairs (state grid)')
  );

  const sourceSel = h('select', { class: 'pc-in' });
  const closedChk = h('input', { type: 'checkbox', checked: true });
  const closedLabel = h('label', { class: 'pc-inline-check' }, closedChk, ' Closed loop');
  const sourceRow = h('div', { class: 'pc-row pc-gap' }, h('label', {}, 'Path'), sourceSel);

  // State-to-state selectors (visible in 'pair' mode)
  const pairStartSel = h('select', {
    class: 'pc-in',
    title: 'Start scenario state (u = 0)',
    onchange: () => {
      if (
        pairStartSel.value === pairEndSel.value &&
        lastPairStart &&
        lastPairStart !== pairStartSel.value
      ) {
        pairEndSel.value = lastPairStart;
      }
      lastPairStart = pairStartSel.value;
      lastPairEnd = pairEndSel.value;
      update();
    },
  });
  const swapPairBtn = h(
    'button',
    {
      class: 'pc-btn',
      type: 'button',
      title: 'Swap start and end states',
      onclick: () => {
        const a = pairStartSel.value;
        pairStartSel.value = pairEndSel.value;
        pairEndSel.value = a;
        lastPairStart = pairStartSel.value;
        lastPairEnd = pairEndSel.value;
        update();
      },
    },
    '⇄'
  );
  const pairEndSel = h('select', {
    class: 'pc-in',
    title: 'End scenario state (u = 1)',
    onchange: () => {
      if (
        pairEndSel.value === pairStartSel.value &&
        lastPairEnd &&
        lastPairEnd !== pairEndSel.value
      ) {
        pairStartSel.value = lastPairEnd;
      }
      lastPairStart = pairStartSel.value;
      lastPairEnd = pairEndSel.value;
      update();
    },
  });
  const statePairRow = h(
    'div',
    { class: 'pc-row pc-gap pc-pair-row', hidden: true },
    pairStartSel,
    swapPairBtn,
    pairEndSel
  );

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
        ctx.setPathGraph(null);
      },
    },
    'Clear'
  );

  // Pair mixer (visible in all-pairs state grid mode)
  const fromSel = h('select', {
    class: 'pc-in',
    title: 'Source scenario state (t = 0)',
    onchange: () => {
      stopPlay();
      if (ctx.pathGraph) ctx.setPairMix(fromSel.value, toSel.value, Number(slider.value));
    },
  });
  const toSel = h('select', {
    class: 'pc-in',
    title: 'Target scenario state (t = 1)',
    onchange: () => {
      stopPlay();
      if (ctx.pathGraph) ctx.setPairMix(fromSel.value, toSel.value, Number(slider.value));
    },
  });
  const pairRow = h(
    'div',
    { class: 'pc-row pc-gap pc-pair-row', hidden: true },
    fromSel,
    h('span', { class: 'pc-muted' }, '→'),
    toSel
  );

  // Scrubber & playback
  const densityBar = h('div', {
    class: 'pc-path-density',
    title: 'Adaptive keyframe distribution',
  });
  const slider = h('input', {
    type: 'range',
    min: '0',
    max: '1',
    step: '0.001',
    value: '0',
    class: 'pc-path-slider',
    disabled: true,
    oninput: () => {
      const val = Number(slider.value);
      if (mode === 'graph' && ctx.pathGraph) {
        ctx.setPairMix(fromSel.value, toSel.value, val);
      } else if (ctx.pathResult) {
        ctx.setPathParam(val);
      }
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
  const loopLabel = h('label', { class: 'pc-inline-check' }, loopChk, ' Loop');
  const paramReadout = h('span', { class: 'pc-muted pc-path-readout' }, 'u = 0.000');

  const scrubberBox = h(
    'div',
    { class: 'pc-path-scrubber' },
    pairRow,
    densityBar,
    slider,
    h(
      'div',
      { class: 'pc-row pc-gap' },
      playBtn,
      loopLabel,
      h('span', { class: 'pc-spacer' }),
      paramReadout
    )
  );

  const statsEl = h('div', { class: 'pc-path-stats pc-muted' });
  const warnEl = h('ul', { class: 'pc-path-warnings' });

  const form = h(
    'div',
    { class: 'pc-path-form' },
    h('div', { class: 'pc-row pc-gap' }, h('label', {}, 'Mode'), modeSel),
    sourceRow,
    statePairRow,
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
      closedLabel,
      h('span', { class: 'pc-spacer' }),
      refineBtn,
      clearBtn
    )
  );

  const body = h('div', { class: 'pc-path-body' }, form, scrubberBox, statsEl, warnEl);
  const el = panelShell('Path', body);
  el.style.width = '360px';

  function notifyAutoplay(isPlaying) {
    ctx.onAutoplayChange?.({
      playing: isPlaying,
      mode: mode === 'graph' ? 'grid' : mode,
      from: mode === 'pair' ? pairStartSel.value || null : null,
      to: mode === 'pair' ? pairEndSel.value || null : null,
      loop: loopChk.checked,
      speed: speedScale,
    });
  }

  function stopPlay() {
    const wasPlaying = playing;
    playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    playBtn.textContent = mode === 'graph' ? 'Random walk' : 'Play';
    if (wasPlaying) notifyAutoplay(false);
  }

  function startPlay() {
    if (mode === 'graph') {
      startRandomWalk();
      return;
    }
    if (!ctx.pathResult) return;
    playing = true;
    playBtn.textContent = 'Pause';
    notifyAutoplay(true);
    lastFrameMs = performance.now();
    const tick = (now) => {
      if (!playing || !ctx.pathResult) return;
      const dt = Math.min(0.1, (now - lastFrameMs) / 1000);
      lastFrameMs = now;
      let u = ctx.pathU + dt * 0.22 * speedScale; // ~4.5s full cycle at 1x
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

  function startRandomWalk() {
    const graph = ctx.pathGraph;
    if (!graph || graph.scenarios.length < 2) return;
    playing = true;
    playBtn.textContent = 'Pause walk';
    notifyAutoplay(true);
    let current = ctx.pairFrom ?? graph.scenarios[0];
    let target =
      ctx.pairTo && ctx.pairTo !== current
        ? ctx.pairTo
        : chooseNextWalkTarget(graph, current, walkPrev);
    if (!target) {
      stopPlay();
      return;
    }
    walkProgress = ctx.pairT ?? 0;
    walkDwell = 0;
    lastFrameMs = performance.now();

    const tick = (now) => {
      if (!playing || !ctx.pathGraph) return;
      const dt = Math.min(0.1, (now - lastFrameMs) / 1000);
      lastFrameMs = now;
      if (walkDwell > 0) {
        walkDwell = Math.max(0, walkDwell - dt);
      } else {
        walkProgress += dt * 0.55 * speedScale; // ~1.8s per transition edge at 1x
        if (walkProgress >= 1) {
          ctx.setPairMix(current, target, 1);
          walkPrev = current;
          current = target;
          target = chooseNextWalkTarget(ctx.pathGraph, current, walkPrev);
          if (!target) {
            stopPlay();
            return;
          }
          walkProgress = 0;
          walkDwell = 0.25; // brief pause at each scenario node
        } else {
          const eased = smoothstep(walkProgress);
          slider.value = String(eased);
          ctx.setPairMix(current, target, eased);
        }
      }
      if (playing) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function cancelRefine() {
    if (abortCtrl) {
      abortCtrl.abort();
      abortCtrl = null;
    }
    refineBtn.textContent = mode === 'graph' ? 'Refine all pairs' : 'Refine path';
  }

  async function runRefine() {
    const sk = ctx.sketch;
    const scens = sk.scenarios ?? [];
    if (scens.length < 2) {
      statsEl.textContent = 'Define at least 2 scenarios to interpolate.';
      return;
    }
    stopPlay();

    const tol = Number(tolIn.value);
    const resTol = resTolIn.value.trim() ? Number(resTolIn.value) : null;
    const maxDepth = Math.max(1, Math.round(Number(depthIn.value) || 8));
    const maxKeyframes = Math.max(4, Math.round(Number(maxKfIn.value) || 128));
    const commonOpts = {
      tolerance: Number.isFinite(tol) && tol > 0 ? tol : defaultPathTolerance(sk.space),
      residualTolerance: Number.isFinite(resTol) && resTol > 0 ? resTol : null,
      maxDepth,
      maxKeyframes,
    };

    abortCtrl = new AbortController();
    refineBtn.textContent = 'Cancel';
    statsEl.textContent = mode === 'graph' ? 'Refining all scenario pairs…' : 'Refining path…';
    warnEl.replaceChildren();

    try {
      if (mode === 'graph') {
        const graph = await refineScenarioGraphAsync(sk, null, ctx.registry, {
          ...commonOpts,
          signal: abortCtrl.signal,
          onProgress: (p) => {
            statsEl.textContent = `Refining pair ${p.edgeIndex + 1}/${p.totalEdges} (${p.from} → ${p.to}) · ${p.keyframeCount} keyframes`;
          },
        });
        abortCtrl = null;
        refineBtn.textContent = 'Refine all pairs';
        ctx.setPathGraph(graph);
      } else if (mode === 'pair') {
        const fromId = pairStartSel.value;
        const toId = pairEndSel.value;
        if (!fromId || !toId || fromId === toId) {
          abortCtrl = null;
          refineBtn.textContent = 'Refine path';
          statsEl.textContent = 'Select two different scenarios to interpolate between.';
          return;
        }
        statsEl.textContent = `Refining ${fromId} → ${toId}…`;
        const result = await refinePathAsync(
          sk,
          { scenarios: [fromId, toId], closed: false },
          ctx.registry,
          {
            ...commonOpts,
            signal: abortCtrl.signal,
            onProgress: (p) => {
              statsEl.textContent = `Refining ${fromId} → ${toId}… ${p.keyframeCount} keyframes (${p.solveCount} solves)`;
            },
          }
        );
        abortCtrl = null;
        refineBtn.textContent = 'Refine path';
        ctx.setPathResult(result);
      } else {
        const selVal = sourceSel.value;
        let pathSpec;
        if (selVal.startsWith('path:')) {
          const pid = selVal.slice(5);
          const declared = (sk.paths ?? []).find((p) => p.id === pid);
          pathSpec = declared
            ? { ...declared, closed: closedChk.checked }
            : { scenarios: scens.map((s) => s.id), closed: closedChk.checked };
        } else if (selVal === 'pair' && scens.length >= 2) {
          pathSpec = { scenarios: [scens[0].id, scens[1].id], closed: closedChk.checked };
        } else {
          pathSpec = { scenarios: scens.map((s) => s.id), closed: closedChk.checked };
        }
        const result = await refinePathAsync(sk, pathSpec, ctx.registry, {
          ...commonOpts,
          signal: abortCtrl.signal,
          onProgress: (p) => {
            statsEl.textContent = `Refining… ${p.keyframeCount} keyframes (${p.solveCount} solves)`;
          },
        });
        abortCtrl = null;
        refineBtn.textContent = 'Refine path';
        ctx.setPathResult(result);
      }
    } catch (err) {
      abortCtrl = null;
      refineBtn.textContent = mode === 'graph' ? 'Refine all pairs' : 'Refine path';
      console.error('[PathPanel] Refinement failed:', err);
      statsEl.textContent = `Error: ${err.message}`;
    }
  }

  function renderDensity(res, reversed = false) {
    densityBar.replaceChildren();
    if (!res || !res.keyframes?.length) return;
    for (const seg of res.segments ?? []) {
      const u0 = reversed ? 1 - seg.u1 : seg.u0;
      const u1 = reversed ? 1 - seg.u0 : seg.u1;
      const left = `${(u0 * 100).toFixed(3)}%`;
      const width = `${Math.max(0.2, (u1 - u0) * 100).toFixed(3)}%`;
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
          title: `t=[${u0.toFixed(3)}, ${u1.toFixed(3)}] err=${seg.maxPointError.toExponential(2)} (${seg.status})`,
        })
      );
    }
    for (const kf of res.keyframes) {
      const u = reversed ? 1 - kf.u : kf.u;
      densityBar.append(
        h('span', {
          class: `pc-path-tick${kf.scenario ? ' pc-path-tick-ep' : ''}`,
          style: `left:${(u * 100).toFixed(3)}%`,
          title: kf.scenario
            ? `Scenario: ${kf.scenario} (${u.toFixed(3)})`
            : `Keyframe (${u.toFixed(3)})`,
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

    // Sync mode UI visibility
    modeSel.value = mode;
    sourceRow.hidden = mode !== 'cycle';
    statePairRow.hidden = mode !== 'pair';
    closedLabel.hidden = mode !== 'cycle';
    pairRow.hidden = mode !== 'graph' || !ctx.pathGraph;
    loopLabel.hidden = mode === 'graph';
    if (!abortCtrl) refineBtn.textContent = mode === 'graph' ? 'Refine all pairs' : 'Refine path';
    if (!playing) playBtn.textContent = mode === 'graph' ? 'Random walk' : 'Play';

    // Sync state-to-state selectors
    const scenIdsAll = scens.map((s) => s.id);
    const prevStart = pairStartSel.value || lastPairStart;
    const prevEnd = pairEndSel.value || lastPairEnd;
    if (scenIdsAll.length >= 2) {
      pairStartSel.replaceChildren(...scenIdsAll.map((id) => h('option', { value: id }, id)));
      pairEndSel.replaceChildren(...scenIdsAll.map((id) => h('option', { value: id }, id)));
      pairStartSel.value = scenIdsAll.includes(prevStart) ? prevStart : scenIdsAll[0];
      const fallbackEnd = scenIdsAll.find((id) => id !== pairStartSel.value) ?? scenIdsAll[1];
      pairEndSel.value =
        scenIdsAll.includes(prevEnd) && prevEnd !== pairStartSel.value ? prevEnd : fallbackEnd;
      lastPairStart = pairStartSel.value;
      lastPairEnd = pairEndSel.value;
      pairStartSel.disabled = false;
      pairEndSel.disabled = false;
      swapPairBtn.disabled = false;
    } else {
      pairStartSel.replaceChildren(h('option', { value: '' }, 'Need ≥ 2 scenarios'));
      pairEndSel.replaceChildren(h('option', { value: '' }, 'Need ≥ 2 scenarios'));
      pairStartSel.disabled = true;
      pairEndSel.disabled = true;
      swapPairBtn.disabled = true;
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
    const invalidPair =
      mode === 'pair' &&
      (!pairStartSel.value || !pairEndSel.value || pairStartSel.value === pairEndSel.value);
    refineBtn.disabled = (!hasScenarios || invalidPair) && !abortCtrl;

    if (mode === 'graph') {
      const graph = ctx.pathGraph;
      slider.disabled = !graph;
      playBtn.disabled = !graph;
      clearBtn.disabled = !graph && !ctx.pathResult;
      if (graph) {
        const scenIds = graph.scenarios;
        fromSel.replaceChildren(...scenIds.map((id) => h('option', { value: id }, id)));
        toSel.replaceChildren(...scenIds.map((id) => h('option', { value: id }, id)));
        fromSel.value = ctx.pairFrom ?? scenIds[0];
        toSel.value = ctx.pairTo ?? scenIds[1];
        slider.value = String(ctx.pairT ?? 0);
        const found = getScenarioEdge(graph, fromSel.value, toSel.value);
        if (found) renderDensity(found.edge, found.reversed);
        else densityBar.replaceChildren();
        const sample = ctx.pathSample;
        const segTag =
          sample?.segmentStatus && sample.segmentStatus !== 'ok'
            ? ` [${sample.segmentStatus}]`
            : '';
        paramReadout.textContent = `t = ${fmt(ctx.pairT ?? 0, 3)}${segTag}`;
        const st = graph.stats;
        statsEl.textContent = `${st.edgeCount} pairs (${st.validEdgeCount} valid) · ${st.totalKeyframes} keyframes · max err ${st.maxPointError.toExponential(2)} · ${st.durationMs}ms`;
        warnEl.replaceChildren(...(st.warnings ?? []).slice(0, 6).map((w) => h('li', {}, w)));
      } else {
        densityBar.replaceChildren();
        paramReadout.textContent = 't = 0.000';
        if (!abortCtrl) {
          statsEl.textContent = hasScenarios
            ? `Click "Refine all pairs" to solve all ${(scens.length * (scens.length - 1)) / 2} transitions.`
            : 'Add at least 2 scenarios to build a state grid.';
        }
        warnEl.replaceChildren();
      }
      return;
    }

    const res = ctx.pathResult;
    slider.disabled = !res;
    playBtn.disabled = !res;
    clearBtn.disabled = !res && !ctx.pathGraph;
    if (res) {
      slider.value = String(ctx.pathU ?? 0);
      const sample = ctx.pathSample;
      const segTag =
        sample?.segmentStatus && sample.segmentStatus !== 'ok' ? ` [${sample.segmentStatus}]` : '';
      paramReadout.textContent = `u = ${fmt(ctx.pathU ?? 0, 3)}${segTag}`;
      renderDensity(res, false);
      const st = res.stats;
      statsEl.textContent =
        `${st.keyframeCount} keyframes · ${st.solveCount} solves · max err ${st.maxPointError.toExponential(2)} · ${st.durationMs}ms` +
        (st.allWithinTolerance ? ' · OK' : ' · partial');
      warnEl.replaceChildren(...(st.warnings ?? []).slice(0, 6).map((w) => h('li', {}, w)));
    } else {
      densityBar.replaceChildren();
      paramReadout.textContent = 'u = 0.000';
      if (!abortCtrl) {
        statsEl.textContent = hasScenarios
          ? mode === 'pair'
            ? `Click "Refine path" to interpolate from ${pairStartSel.value} to ${pairEndSel.value}.`
            : 'Click "Refine path" to compute adaptive closed-loop keyframes.'
          : 'Add at least 2 scenarios to interpolate between them.';
      }
      warnEl.replaceChildren();
    }
  }

  function normalizeMode(raw) {
    const m = String(raw ?? '')
      .trim()
      .toLowerCase();
    if (m === 'grid' || m === 'graph' || m === 'walk' || m === 'random-walk' || m === 'all-pairs') {
      return 'graph';
    }
    if (m === 'pair' || m === 'state' || m === 'ab') return 'pair';
    return 'cycle';
  }

  async function autoplay(opts = {}) {
    stopPlay();
    cancelRefine();
    const sk = ctx.sketch;
    const scens = sk.scenarios ?? [];
    if (scens.length < 2) return false;
    mode = normalizeMode(opts.mode ?? 'grid');
    if (opts.loop != null) loopChk.checked = Boolean(opts.loop);
    if (opts.closed != null) closedChk.checked = Boolean(opts.closed);
    if (opts.speed != null && Number.isFinite(Number(opts.speed)) && Number(opts.speed) > 0) {
      speedScale = Number(opts.speed);
    } else {
      speedScale = 1;
    }
    update();
    if (mode === 'pair') {
      const ids = scens.map((s) => s.id);
      if (opts.from && ids.includes(opts.from)) pairStartSel.value = opts.from;
      if (opts.to && ids.includes(opts.to) && opts.to !== pairStartSel.value) {
        pairEndSel.value = opts.to;
      }
      lastPairStart = pairStartSel.value;
      lastPairEnd = pairEndSel.value;
    }
    await runRefine();
    if (mode === 'graph' && ctx.pathGraph) {
      startRandomWalk();
      return true;
    }
    if (mode !== 'graph' && ctx.pathResult) {
      startPlay();
      return true;
    }
    return false;
  }

  return {
    el,
    update,
    autoplay,
    stopPlay,
    isPlaying: () => playing,
  };
}

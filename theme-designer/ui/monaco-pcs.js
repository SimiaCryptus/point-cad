// Monaco Editor lazy loader and Point-CAD Sketch (PCS) language features:
// Monarch syntax highlighting, context-aware autocompletion, Shadow-DOM-safe
// hover documentation cards, live parser diagnostics, and style mirroring.
import { parse } from '../lang/index.js';

export const MONACO_VERSION = '0.52.2';
export const MONACO_CDN_BASE = `https://cdn.jsdelivr.net/npm/monaco-editor@${MONACO_VERSION}/min/vs`;
export const LANGUAGE_ID = 'pointcad';

const modelContextMap = new WeakMap();
const modelErrorsMap = new WeakMap();
let languageRegistered = false;
const mirroredRoots = new WeakSet();

export const KEYWORD_DOCS = {
  space: {
    badge: 'statement',
    syntax: 'space <id>',
    doc: 'Select the geometric or perceptual coordinate space for the sketch (e.g. euclidean3 for 3D CAD, oklab for perceptual colour palettes).',
    snippet: 'space ${1:euclidean3}',
  },
  units: {
    badge: 'statement',
    syntax: 'units <lengthUnit> <angleUnit>',
    doc: 'Set display units for lengths and angles (e.g. units mm deg, units none deg).',
    snippet: 'units ${1:mm} ${2:deg}',
  },
  var: {
    badge: 'statement',
    syntax: 'var <name> = <value> [locked|free] [shared] [min <lo>] [max <hi>]',
    doc: 'Declare a scalar parameter variable. Mark it locked to hold it constant during solving, or leave it free so the solver can optimize it.',
    snippet: 'var ${1:L} = ${2:100} ${3|locked,free|}',
  },
  point: {
    badge: 'statement',
    syntax: 'point <id> at (<x>, <y>, <z>) [fixed|free] [shared] [label "<text>"]',
    doc: 'Declare a point with initial seed coordinates (or a #rrggbb hex colour in oklab space). Expressions like (A + C) / 2 are also supported.',
    snippet: 'point ${1:P} at (${2:0}, ${3:0}, ${4:0})${5: fixed}',
  },
  def: {
    badge: 'statement',
    syntax: 'def <name>(<p1>, <p2>, …) { … }',
    doc: 'Define a hygienic parametric macro that expands helper points, variables, and constraints whenever invoked by name.',
    snippet: 'def ${1:macroName}(${2:A}, ${3:B}) {\n\t$0\n}',
  },
  scenario: {
    badge: 'statement',
    syntax: 'scenario <id> { … }',
    doc: 'Define a named pose, mechanism configuration, or theme override block (e.g. different actuator lengths, crank angles, or dark/light palette targets).',
    snippet: 'scenario ${1:pose1} {\n\t$0\n}',
  },
  path: {
    badge: 'statement',
    syntax: 'path <id> <scen1> -> <scen2> [-> <scen3> …] [closed|open]',
    doc: 'Declare an ordered scenario interpolation path for adaptive keyframe refinement and playback.',
    snippet: 'path ${1:cycle} ${2:s1} -> ${3:s2} closed',
  },
  solver: {
    badge: 'statement',
    syntax:
      'solver <method> [iterations <N>] [tolerance <eps>] [objective <scale>] [frame auto|none]',
    doc: 'Configure the numerical constraint solver (default gauss-newton), iteration budget, convergence tolerance, and rigid-body frame gauge fixing.',
    snippet: 'solver gauss-newton iterations ${1:200} tolerance ${2:1e-6}',
  },
  view: {
    badge: 'statement',
    syntax:
      'view camera (<x>, <y>, <z>) target (<x>, <y>, <z>) [up (<x>, <y>, <z>)] [perspective|orthographic] [fov <deg>] [grid show|hide]',
    doc: 'Configure the 3D viewport camera position, target, up vector, projection mode, field of view, and grid visibility.',
    snippet: 'view camera (${1:120}, ${2:120}, ${3:120}) target (${4:0}, ${5:0}, ${6:0})',
  },
  solve: {
    badge: 'command',
    syntax: 'solve [scenarios | <scenarioId>]',
    doc: 'Run the constraint solver on the current sketch (or across all/specific scenarios).',
    snippet: 'solve',
  },
  reset: {
    badge: 'command',
    syntax: 'reset',
    doc: 'Reset all solved point coordinates and variables back to their initial seed values.',
    snippet: 'reset',
  },
  adopt: {
    badge: 'command',
    syntax: 'adopt',
    doc: 'Copy the current solved point coordinates and variables into the seed state.',
    snippet: 'adopt',
  },
  center: {
    badge: 'command',
    syntax: 'center',
    doc: 'Re-centre the sketch and align it to its principal axes.',
    snippet: 'center',
  },
  set: {
    badge: 'command',
    syntax: 'set <varName> = <value>',
    doc: 'Update an existing variable value in place.',
    snippet: 'set ${1:varName} = ${2:0}',
  },
  move: {
    badge: 'command',
    syntax: 'move <pointId> to (<x>, <y>, <z>)',
    doc: 'Move an existing point seed position to new coordinates.',
    snippet: 'move ${1:P} to (${2:0}, ${3:0}, ${4:0})',
  },
  delete: {
    badge: 'command',
    syntax: 'delete <entityId>',
    doc: 'Remove a point, variable, or constraint by id.',
    snippet: 'delete ${1:id}',
  },
  at: {
    badge: 'modifier',
    syntax: 'point <id> at (<x>, <y>, <z>)',
    doc: 'Specifies the initial seed coordinates (or vector expression / hex colour) for a point.',
  },
  to: {
    badge: 'modifier',
    syntax: 'move <pointId> to (<x>, <y>, <z>)',
    doc: 'Target coordinate clause used by the move command.',
  },
  fixed: {
    badge: 'modifier',
    syntax: 'point <id> at (…) fixed',
    doc: 'Anchor modifier: pins the point at its seed coordinates so the solver cannot move it.',
  },
  free: {
    badge: 'modifier',
    syntax: 'var <name> = <v> free',
    doc: 'Allows the solver to vary this variable or point to satisfy constraints.',
  },
  locked: {
    badge: 'modifier',
    syntax: 'var <name> = <v> locked',
    doc: 'Holds a variable constant during solving (acts as an input parameter).',
  },
  shared: {
    badge: 'modifier',
    syntax: 'point|var … shared',
    doc: 'Shares a point or variable across all scenarios instead of solving separate copies per scenario.',
  },
  label: {
    badge: 'modifier',
    syntax: 'point <id> at (…) label "<text>"',
    doc: 'Sets a human-readable display label shown next to the point in the 3D viewport.',
  },
  id: {
    badge: 'modifier',
    syntax: '… id <constraintId>',
    doc: 'Assigns an explicit identifier to a constraint so it can be referenced or overridden in scenarios.',
  },
  min: {
    badge: 'modifier',
    syntax: '<measure> <pts…> -> min  |  var <v> = <n> min <lo>',
    doc: 'Either a soft minimization objective (measure -> min) or a lower bound on a free variable (var x = 10 min 0).',
  },
  max: {
    badge: 'modifier',
    syntax: '<measure> <pts…> -> max  |  var <v> = <n> max <hi>',
    doc: 'Either a soft maximization objective (measure -> max) or an upper bound on a free variable (var x = 10 max 100).',
  },
  minimize: {
    badge: 'objective',
    syntax: 'minimize <measure> <points…> [weight <w>]',
    doc: 'Soft objective: encourages the solver to minimize the given scalar measure.',
    snippet: 'minimize ${1:distance} ${2:A} ${3:B} weight ${4:1}',
  },
  maximize: {
    badge: 'objective',
    syntax: 'maximize <measure> <points…> [weight <w>]',
    doc: 'Soft objective: encourages the solver to maximize the given scalar measure.',
    snippet: 'maximize ${1:distance} ${2:A} ${3:B} weight ${4:1}',
  },
  weight: {
    badge: 'modifier',
    syntax: '… weight <number>',
    doc: 'Relative weight multiplier applied to a constraint or objective residual (default 1).',
  },
  note: {
    badge: 'modifier',
    syntax: '… note "<text>"',
    doc: 'Attach a human-readable annotation to a constraint.',
  },
  disabled: {
    badge: 'modifier',
    syntax: '… disabled',
    doc: 'Temporarily exclude a constraint from the solver without deleting it.',
  },
  enabled: {
    badge: 'modifier',
    syntax: '… enabled',
    doc: 'Explicitly enable a constraint.',
  },
  iterations: {
    badge: 'solver option',
    syntax: 'solver … iterations <N>',
    doc: 'Maximum number of Gauss-Newton solver iterations (e.g. 200).',
  },
  tolerance: {
    badge: 'solver option',
    syntax: 'solver … tolerance <eps>',
    doc: 'Convergence threshold for the residual norm (e.g. 1e-6).',
  },
  objective: {
    badge: 'solver option',
    syntax: 'solver … objective <scale>',
    doc: 'Global weight scale applied to soft minimize/maximize objectives (default 0.001).',
  },
  frame: {
    badge: 'solver option',
    syntax: 'solver … frame auto|none',
    doc: 'Controls rigid-body gauge fixing: auto re-centres and aligns unanchored sketches; none disables automatic frame alignment.',
  },
  auto: {
    badge: 'option',
    syntax: 'frame auto',
    doc: 'Enables automatic rigid-body gauge fixing when fewer than 2 points are fixed.',
  },
  none: {
    badge: 'option',
    syntax: 'frame none  |  units none deg',
    doc: 'Disables rigid-body frame alignment, or selects dimensionless length units.',
  },
  camera: {
    badge: 'view option',
    syntax: 'view camera (<x>, <y>, <z>) …',
    doc: '3D world position of the viewport camera eye.',
  },
  target: {
    badge: 'view option',
    syntax: 'view … target (<x>, <y>, <z>)',
    doc: '3D point the viewport camera looks at (orbit pivot).',
  },
  up: {
    badge: 'view option',
    syntax: 'view … up (<x>, <y>, <z>)',
    doc: 'World up direction vector for the camera (typically (0, 0, 1) or (0, 1, 0)).',
  },
  perspective: {
    badge: 'view option',
    syntax: 'view … perspective',
    doc: 'Use perspective 3D projection.',
  },
  orthographic: {
    badge: 'view option',
    syntax: 'view … orthographic',
    doc: 'Use parallel orthographic projection (no foreshortening).',
  },
  fov: {
    badge: 'view option',
    syntax: 'view … fov <degrees>',
    doc: 'Vertical field of view angle in degrees for perspective projection.',
  },
  grid: {
    badge: 'view option',
    syntax: 'view … grid show|hide',
    doc: 'Show or hide the reference ground grid in the viewport.',
  },
  closed: {
    badge: 'path option',
    syntax: 'path <id> s1 -> s2 closed',
    doc: 'Connects the last scenario back to the first to form a seamless closed loop.',
  },
  open: {
    badge: 'path option',
    syntax: 'path <id> s1 -> s2 open',
    doc: 'Leaves the scenario path open-ended from start to finish.',
  },
  mm: { badge: 'unit', syntax: 'units mm deg', doc: 'Millimetres length unit.' },
  cm: { badge: 'unit', syntax: 'units cm deg', doc: 'Centimetres length unit.' },
  m: { badge: 'unit', syntax: 'units m deg', doc: 'Metres length unit.' },
  in: { badge: 'unit', syntax: 'units in deg', doc: 'Inches length unit.' },
  deg: { badge: 'unit', syntax: 'units mm deg', doc: 'Degrees angle unit (0–360°).' },
  rad: { badge: 'unit', syntax: 'units mm rad', doc: 'Radians angle unit.' },
  gamut: {
    badge: 'ThemeCAD',
    syntax: 'gamut srgb|p3',
    doc: 'Constrain solved colours to stay inside the target display colour gamut (srgb or p3).',
    snippet: 'gamut ${1|srgb,p3|}',
  },
  srgb: { badge: 'ThemeCAD', syntax: 'gamut srgb', doc: 'Standard sRGB display colour gamut.' },
  p3: { badge: 'ThemeCAD', syntax: 'gamut p3', doc: 'Wide-gamut Display-P3 colour space.' },
  theme: {
    badge: 'ThemeCAD',
    syntax: 'theme <id> { … }',
    doc: 'Alias for a colour theme scenario block (e.g. theme dark { … }).',
    snippet: 'theme ${1:dark} {\n\t$0\n}',
  },
  template: {
    badge: 'ThemeCAD',
    syntax: 'template html|css "<path>"',
    doc: 'Attach an external HTML or CSS preview template file to this theme.',
    snippet: 'template ${1|html,css|} "${2:./preview.html}"',
  },
  output: {
    badge: 'ThemeCAD',
    syntax: 'output css|tokens|guide "<path>"',
    doc: 'Declare a publishing output path for generated CSS, W3C design tokens, or markdown guide.',
    snippet: 'output ${1|css,tokens,guide|} "${2:./tokens.css}"',
  },
};

export const MONARCH_LANGUAGE = {
  defaultToken: '',
  tokenPostfix: '.pcad',
  keywords: [
    'space',
    'units',
    'var',
    'point',
    'def',
    'scenario',
    'path',
    'solver',
    'view',
    'solve',
    'reset',
    'adopt',
    'center',
    'delete',
    'set',
    'move',
    'gamut',
    'theme',
    'template',
    'output',
    'project',
    'prefix',
    'format',
    'scope',
    'switch',
  ],
  modifiers: [
    'at',
    'fixed',
    'free',
    'locked',
    'shared',
    'label',
    'id',
    'weight',
    'note',
    'disabled',
    'enabled',
    'min',
    'max',
    'minimize',
    'maximize',
    'to',
    'scenarios',
    'camera',
    'target',
    'up',
    'perspective',
    'orthographic',
    'fov',
    'grid',
    'show',
    'hide',
    'iterations',
    'tolerance',
    'objective',
    'method',
    'frame',
    'closed',
    'open',
    'auto',
    'none',
  ],
  measures: [
    'distance',
    'dist',
    'angle',
    'expr',
    'contrast',
    'apca',
    'dL',
    'dC',
    'dH',
    'L',
    'C',
    'H',
  ],
  operators: ['->', '>=', '<=', '==', '=', '+', '-', '*', '/'],
  tokenizer: {
    root: [
      [/[ \t\r\n]+/, 'white'],
      // Hex colour literals (3, 4, 6, or 8 hex digits) when preceded by value delimiters
      [
        /(?<=(?:\bat|\bto|[=(,+\-*/<>])\s*)#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9A-Za-z_])/,
        'number.hex',
      ],
      [/#.*$/, 'comment'],
      [/"([^"\\]|\\.)*"/, 'string'],
      [/\b(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?%?/, 'number'],
      [/->|>=|<=|==|[=+\-*/]/, 'operator'],
      [/[(){},]/, 'delimiter'],
      [
        /[A-Za-z_][A-Za-z0-9_]*/,
        {
          cases: {
            '@keywords': 'keyword',
            '@modifiers': 'keyword.control',
            '@measures': 'type.identifier',
            '@default': 'identifier',
          },
        },
      ],
    ],
  },
};

function readStyleText(st) {
  let txt = st.textContent || '';
  if (!txt && st.sheet) {
    try {
      txt = [...st.sheet.cssRules].map((r) => r.cssText).join('\n');
    } catch {
      // cross-origin sheet
    }
  }
  return txt;
}

function ensureShadowStyles(shadowRoot) {
  if (!shadowRoot || mirroredRoots.has(shadowRoot)) return;
  mirroredRoots.add(shadowRoot);

  const cssHref = `${MONACO_CDN_BASE}/editor/editor.main.css`;
  if (!shadowRoot.querySelector(`link[href="${cssHref}"]`)) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = cssHref;
    shadowRoot.append(link);
  }

  const mirror = document.createElement('style');
  mirror.setAttribute('data-monaco-mirror', 'true');
  shadowRoot.append(mirror);

  const sync = () => {
    const chunks = [];
    for (const st of document.head.querySelectorAll('style')) {
      const cls = st.className || '';
      const txt = readStyleText(st);
      if (
        cls.includes('monaco') ||
        txt.includes('.mtk') ||
        txt.includes('.monaco-editor') ||
        txt.includes('codicon')
      ) {
        chunks.push(txt);
      }
    }
    const combined = chunks.join('\n');
    if (mirror.textContent !== combined) {
      mirror.textContent = combined;
    }
  };

  sync();
  const obs = new MutationObserver(sync);
  obs.observe(document.head, { childList: true, subtree: true, characterData: true });
}

/**
 * Lazy-load Monaco Editor from jsDelivr CDN (cached across instances).
 */
export function loadMonaco() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Monaco requires a browser environment'));
  }
  if (window.monaco?.editor) {
    return Promise.resolve(window.monaco);
  }
  if (window.__pcadMonacoPromise) {
    return window.__pcadMonacoPromise;
  }

  window.__pcadMonacoPromise = new Promise((resolve, reject) => {
    window.MonacoEnvironment = {
      getWorkerUrl() {
        const code = `self.MonacoEnvironment={baseUrl:${JSON.stringify(MONACO_CDN_BASE)}};importScripts(${JSON.stringify(`${MONACO_CDN_BASE}/base/worker/workerMain.js`)});`;
        return URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      },
    };

    const boot = () => {
      if (!window.require) {
        reject(new Error('Monaco AMD loader did not expose window.require'));
        return;
      }
      window.require.config({ paths: { vs: MONACO_CDN_BASE } });
      window.require(
        ['vs/editor/editor.main'],
        () => {
          if (window.monaco?.editor) resolve(window.monaco);
          else reject(new Error('Monaco loaded without window.monaco.editor'));
        },
        (err) => reject(err instanceof Error ? err : new Error(String(err)))
      );
    };

    const existing = document.querySelector(`script[src="${MONACO_CDN_BASE}/loader.js"]`);
    if (existing) {
      if (window.require) boot();
      else {
        existing.addEventListener('load', boot, { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Failed to load Monaco loader.js')),
          {
            once: true,
          }
        );
      }
      return;
    }

    const script = document.createElement('script');
    script.src = `${MONACO_CDN_BASE}/loader.js`;
    script.async = true;
    script.onload = boot;
    script.onerror = () => reject(new Error('Failed to load Monaco Editor from CDN'));
    document.head.append(script);
  }).catch((err) => {
    window.__pcadMonacoPromise = null;
    throw err;
  });

  return window.__pcadMonacoPromise;
}

function scanScriptSymbols(text) {
  const points = new Set();
  const vars = new Set();
  const scenarios = new Set();
  const macros = new Map();
  for (const rawLine of String(text ?? '').split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    let m;
    if ((m = /^point\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line))) points.add(m[1]);
    else if ((m = /^var\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line))) vars.add(m[1]);
    else if ((m = /^(?:scenario|theme)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line))) scenarios.add(m[1]);
    else if ((m = /^def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/.exec(line))) {
      macros.set(m[1], m[2].trim());
    }
  }
  return { points, vars, scenarios, macros };
}

/**
 * Resolve structured hover documentation for the token at `position`.
 * Used both by Monaco's native HoverProvider and our Shadow-DOM-safe hover card.
 */
export function resolveHoverDoc(model, position, ctx) {
  if (!model || !position) return null;

  const lineErrors = (modelErrorsMap.get(model) ?? []).filter(
    (e) => Number(e.line) === position.lineNumber
  );

  const wordInfo = model.getWordAtPosition(position);
  if (!wordInfo) {
    if (lineErrors.length > 0) {
      return {
        title: `Line ${position.lineNumber}`,
        badge: 'error',
        syntax: '',
        body: '',
        diagnostics: lineErrors.map((e) => e.message ?? String(e)),
        range: null,
      };
    }
    return null;
  }

  // Also check hyphenated identifiers like `gauss-newton`
  const lineText = model.getLineContent(position.lineNumber);
  let startCol = wordInfo.startColumn;
  let endCol = wordInfo.endColumn;
  while (startCol > 1 && /[A-Za-z0-9_-]/.test(lineText[startCol - 2])) startCol--;
  while (endCol <= lineText.length && /[A-Za-z0-9_-]/.test(lineText[endCol - 1])) endCol++;
  const fullWord = lineText.slice(startCol - 1, endCol - 1);
  const word = wordInfo.word;

  const range = {
    startLineNumber: position.lineNumber,
    endLineNumber: position.lineNumber,
    startColumn: startCol,
    endColumn: endCol,
  };
  const diagnostics = lineErrors.map((e) => e.message ?? String(e));

  // 1. Keyword / statement / modifier documentation
  if (KEYWORD_DOCS[word]) {
    const info = KEYWORD_DOCS[word];
    return {
      title: word,
      badge: info.badge ?? 'keyword',
      syntax: info.syntax ?? '',
      body: info.doc ?? '',
      diagnostics,
      range,
    };
  }

  // 2. Registered constraint kind (plus `dist` alias)
  const reg = ctx?.registry;
  const kindKey = word === 'dist' ? 'distance' : word;
  const kind = reg?.constraintKinds?.get?.(kindKey);
  if (kind) {
    const unitTag = kind.unit ? `unit: ${kind.unit}` : 'constraint';
    return {
      title: kind.id,
      badge: unitTag,
      syntax: kind.syntax ? `${kind.syntax} = <target>` : '',
      body: kind.description ?? '',
      diagnostics,
      range,
    };
  }

  // 3. Registered space or solver (check hyphenated name first, e.g. gauss-newton)
  const space = reg?.spaces?.get?.(fullWord) ?? reg?.spaces?.get?.(word);
  if (space) {
    return {
      title: space.id,
      badge: 'space',
      syntax: `space ${space.id}`,
      body: space.description ?? `${space.dim ?? 3}D coordinate space (${space.name ?? space.id}).`,
      diagnostics,
      range,
    };
  }
  const solver = reg?.solvers?.get?.(fullWord) ?? reg?.solvers?.get?.(word);
  if (solver) {
    return {
      title: solver.id,
      badge: 'solver',
      syntax: `solver ${solver.id} iterations 200 tolerance 1e-6`,
      body: `Numerical constraint solver: ${solver.name ?? solver.id}.`,
      diagnostics,
      range,
    };
  }

  // 4. Sketch entities: point, variable, scenario, macro
  const sk = ctx?.sketch;
  const pt = sk?.points?.find?.((p) => p.id === word);
  if (pt) {
    const seed = (pt.seed ?? []).map((n) => Number(n).toFixed(3)).join(', ');
    const lines = [`Seed: (${seed})`];
    if (pt.solved) {
      lines.push(`Solved: (${pt.solved.map((n) => Number(n).toFixed(3)).join(', ')})`);
    }
    if (pt.label) lines.push(`Label: "${pt.label}"`);
    return {
      title: pt.id,
      badge: pt.fixed ? 'point · fixed' : 'point · free',
      syntax: `point ${pt.id} at (${seed})${pt.fixed ? ' fixed' : ''}`,
      body: lines.join('\n'),
      diagnostics,
      range,
    };
  }

  const v = sk?.variables?.find?.((x) => x.name === word || x.id === word);
  if (v) {
    const vName = v.name ?? v.id;
    const lines = [`Value: ${v.value}`];
    if (v.solved != null) lines.push(`Solved: ${v.solved}`);
    if (v.min != null || v.max != null) {
      lines.push(`Bounds: [${v.min ?? '-∞'}, ${v.max ?? '+∞'}]`);
    }
    return {
      title: vName,
      badge: v.locked ? 'var · locked' : 'var · free',
      syntax: `var ${vName} = ${v.value}${v.locked ? ' locked' : ''}`,
      body: lines.join('\n'),
      diagnostics,
      range,
    };
  }

  const sc = sk?.scenarios?.find?.((x) => x.id === word);
  if (sc) {
    const nPts = Object.keys(sc.points ?? {}).length;
    const nVars = Object.keys(sc.variables ?? {}).length;
    const nOverrides = nPts + nVars;
    return {
      title: sc.id,
      badge: 'scenario',
      syntax: `scenario ${sc.id} { … }`,
      body: `Named configuration with ${nOverrides} override${nOverrides === 1 ? '' : 's'} (${nVars} var, ${nPts} point).`,
      diagnostics,
      range,
    };
  }

  const scanned = scanScriptSymbols(model.getValue());
  if (scanned.macros.has(word)) {
    const params = scanned.macros.get(word);
    return {
      title: word,
      badge: 'macro',
      syntax: `def ${word}(${params})`,
      body: `User-defined hygienic macro invoked as: ${word} ${params.replace(/,/g, '')}`,
      diagnostics,
      range,
    };
  }

  if (diagnostics.length > 0) {
    return {
      title: word,
      badge: 'error',
      syntax: '',
      body: '',
      diagnostics,
      range,
    };
  }

  return null;
}

function registerPcsLanguage(monaco) {
  if (languageRegistered) return;
  languageRegistered = true;

  monaco.languages.register({
    id: LANGUAGE_ID,
    extensions: ['.pcad', '.tcad'],
    aliases: ['Point-CAD', 'PCS', 'ThemeCAD'],
  });

  monaco.languages.setLanguageConfiguration(LANGUAGE_ID, {
    comments: { lineComment: '#' },
    brackets: [
      ['{', '}'],
      ['(', ')'],
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
    ],
  });

  monaco.languages.setMonarchTokensProvider(LANGUAGE_ID, MONARCH_LANGUAGE);

  monaco.languages.registerCompletionItemProvider(LANGUAGE_ID, {
    provideCompletionItems(model, position) {
      const ctx = modelContextMap.get(model);
      const word = model.getWordUntilPosition(position);
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };
      const suggestions = [];
      const seen = new Set();
      const add = (item) => {
        const key = `${item.kind}:${item.label}`;
        if (seen.has(key)) return;
        seen.add(key);
        suggestions.push({ ...item, range });
      };

      // 1. Statements, commands, and modifiers
      for (const [kw, info] of Object.entries(KEYWORD_DOCS)) {
        add({
          label: kw,
          kind: info.snippet
            ? monaco.languages.CompletionItemKind.Keyword
            : monaco.languages.CompletionItemKind.Property,
          detail: info.syntax,
          documentation: { value: info.doc },
          insertText: info.snippet ?? kw,
          insertTextRules: info.snippet
            ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
            : undefined,
        });
      }

      // 2. Registered constraint kinds (distance, angle, contrast, apca, dL, etc.)
      const reg = ctx?.registry;
      if (reg?.constraintKinds) {
        for (const kind of reg.constraintKinds.values()) {
          if (kind.id === 'expr') continue;
          const arity = kind.arity?.points;
          const ptsSnippet =
            arity === 1
              ? '${1:A}'
              : arity === 2
                ? '${1:A} ${2:B}'
                : arity === 3
                  ? '${1:A} ${2:B} ${3:C}'
                  : '${1:A} ${2:B}';
          add({
            label: kind.id,
            kind: monaco.languages.CompletionItemKind.Function,
            detail: `${kind.syntax ?? kind.id}${kind.unit ? ` (${kind.unit})` : ''}`,
            documentation: { value: kind.description ?? '' },
            insertText: `${kind.id} ${ptsSnippet} = \${4:0}`,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          });
        }
      }

      // 3. Registered spaces & solvers
      if (reg?.spaces) {
        for (const sp of reg.spaces.values()) {
          add({
            label: sp.id,
            kind: monaco.languages.CompletionItemKind.Module,
            detail: `space (${sp.name ?? sp.id})`,
            documentation: { value: sp.description ?? `Coordinate space \`${sp.id}\`` },
            insertText: sp.id,
          });
        }
      }
      if (reg?.solvers) {
        for (const sv of reg.solvers.values()) {
          add({
            label: sv.id,
            kind: monaco.languages.CompletionItemKind.Module,
            detail: `solver (${sv.name ?? sv.id})`,
            insertText: sv.id,
          });
        }
      }

      // 4. Symbols from current sketch + live text scan
      const sk = ctx?.sketch;
      const scanned = scanScriptSymbols(model.getValue());

      for (const p of sk?.points ?? []) {
        const coords = (p.solved ?? p.seed ?? []).map((n) => Number(n).toFixed(2)).join(', ');
        add({
          label: p.id,
          kind: monaco.languages.CompletionItemKind.Constant,
          detail: `point (${coords})${p.fixed ? ' fixed' : ''}`,
          documentation: {
            value: p.label ? `Point **${p.id}** ("${p.label}")` : `Point **${p.id}**`,
          },
          insertText: p.id,
        });
      }
      for (const pid of scanned.points) {
        add({
          label: pid,
          kind: monaco.languages.CompletionItemKind.Constant,
          detail: 'point (in script)',
          insertText: pid,
        });
      }

      for (const v of sk?.variables ?? []) {
        const vName = v.name ?? v.id;
        const val = v.solved ?? v.value;
        add({
          label: vName,
          kind: monaco.languages.CompletionItemKind.Variable,
          detail: `var = ${val}${v.locked ? ' locked' : ' free'}`,
          insertText: vName,
        });
      }
      for (const vid of scanned.vars) {
        add({
          label: vid,
          kind: monaco.languages.CompletionItemKind.Variable,
          detail: 'var (in script)',
          insertText: vid,
        });
      }

      for (const s of sk?.scenarios ?? []) {
        add({
          label: s.id,
          kind: monaco.languages.CompletionItemKind.EnumMember,
          detail: 'scenario',
          insertText: s.id,
        });
      }
      for (const sid of scanned.scenarios) {
        add({
          label: sid,
          kind: monaco.languages.CompletionItemKind.EnumMember,
          detail: 'scenario (in script)',
          insertText: sid,
        });
      }

      for (const [mName, paramsStr] of scanned.macros.entries()) {
        const params = paramsStr
          ? paramsStr
              .split(',')
              .map((s, idx) => `\${${idx + 1}:${s.trim()}}`)
              .join(', ')
          : '';
        add({
          label: mName,
          kind: monaco.languages.CompletionItemKind.Method,
          detail: `macro ${mName}(${paramsStr})`,
          insertText: `${mName}(${params})`,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        });
      }

      return { suggestions };
    },
  });

  // Also register native HoverProvider (for Ctrl+K Ctrl+I or non-ShadowDOM usage)
  monaco.languages.registerHoverProvider(LANGUAGE_ID, {
    provideHover(model, position) {
      const ctx = modelContextMap.get(model);
      const doc = resolveHoverDoc(model, position, ctx);
      if (!doc) return null;
      const contents = [{ value: `**\`${doc.title}\`** *(${doc.badge})*` }];
      if (doc.syntax) contents.push({ value: `\`\`\`pointcad\n${doc.syntax}\n\`\`\`` });
      if (doc.body) contents.push({ value: doc.body });
      for (const d of doc.diagnostics ?? []) {
        contents.push({ value: `**Error:** ${d}` });
      }
      return { range: doc.range ?? undefined, contents };
    },
  });
}

export function detectMonacoTheme(host) {
  const attr =
    host?.getAttribute?.('theme') || document.documentElement.getAttribute('data-theme') || '';
  if (
    attr === 'light' ||
    attr.includes('light') ||
    attr.includes('paper') ||
    attr.includes('day')
  ) {
    return 'vs';
  }
  return 'vs-dark';
}

export function updateDiagnostics(monaco, model, ctx) {
  if (!monaco || !model || !ctx?.registry) return;
  try {
    const res = parse(model.getValue(), { registry: ctx.registry });
    modelErrorsMap.set(model, res.errors ?? []);
    const markers = (res.errors ?? []).map((e) => {
      const line = Math.max(1, Number(e.line) || 1);
      const col = Math.max(1, Number(e.col) || 1);
      const lineLen = model.getLineMaxColumn(Math.min(line, model.getLineCount()));
      return {
        severity: monaco.MarkerSeverity.Error,
        message: e.message ?? String(e),
        startLineNumber: Math.min(line, model.getLineCount()),
        startColumn: Math.min(col, lineLen),
        endLineNumber: Math.min(line, model.getLineCount()),
        endColumn: lineLen,
      };
    });
    monaco.editor.setModelMarkers(model, 'pointcad', markers);
  } catch {
    // ignore transient diagnostics errors
  }
}

/**
 * Map viewport (clientX, clientY) coordinates to a Monaco `{ lineNumber, column }`
 * without relying on `document.elementFromPoint` / `caretRangeFromPoint`, which
 * fail inside Shadow DOM due to host retargeting.
 */
export function clientPointToPosition(editor, _monaco, clientX, clientY) {
  const model = editor?.getModel?.();
  const dom = editor?.getDomNode?.();
  if (!model || !dom) return null;

  const rect = dom.getBoundingClientRect();
  const relX = clientX - rect.left;
  const relY = clientY - rect.top;
  const layout = editor.getLayoutInfo();

  if (
    relX < layout.contentLeft ||
    relX > layout.contentLeft + layout.contentWidth ||
    relY < 0 ||
    relY > layout.height
  ) {
    return null;
  }

  let lineNumber = null;
  const ranges = editor.getVisibleRanges?.() ?? [];
  for (const r of ranges) {
    for (let ln = r.startLineNumber; ln <= r.endLineNumber; ln++) {
      const vp = editor.getScrolledVisiblePosition({ lineNumber: ln, column: 1 });
      if (vp && relY >= vp.top && relY < vp.top + vp.height) {
        lineNumber = ln;
        break;
      }
    }
    if (lineNumber != null) break;
  }
  if (lineNumber == null) return null;

  const maxCol = model.getLineMaxColumn(lineNumber);
  if (maxCol <= 1) return null;

  const endPos = editor.getScrolledVisiblePosition({ lineNumber, column: maxCol });
  if (!endPos || relX > endPos.left + 4) {
    return null;
  }

  let cLo = 1;
  let cHi = maxCol;
  while (cLo < cHi) {
    const mid = (cLo + cHi + 1) >> 1;
    const vp = editor.getScrolledVisiblePosition({ lineNumber, column: mid });
    if (vp && vp.left <= relX) cLo = mid;
    else cHi = mid - 1;
  }

  return { lineNumber, column: cLo };
}

/**
 * Shadow-DOM-safe hover card attached to a Monaco editor.
 * Uses native DOM `mousemove` + `clientPointToPosition` so hover works reliably
 * inside Shadow DOM (where Monaco's `document.elementFromPoint` & mouse target
 * resolution return null or cancel hover due to host retargeting).
 */
function attachShadowHoverCard(editor, monaco, container, ctx) {
  const hostRoot = container.getRootNode?.();
  const mountTarget =
    hostRoot instanceof ShadowRoot
      ? (hostRoot.querySelector('.pc-root') ?? hostRoot)
      : document.body;

  const card = document.createElement('div');
  card.className = 'pc-hover-card';
  card.setAttribute('role', 'tooltip');
  card.hidden = true;
  mountTarget.append(card);

  let showTimer = 0;
  let hideTimer = 0;
  let pointerInCard = false;
  let lastKey = '';

  const hideNow = () => {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    card.hidden = true;
    lastKey = '';
  };

  const scheduleHide = () => {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!pointerInCard) {
        card.hidden = true;
        lastKey = '';
      }
    }, 160);
  };

  card.addEventListener('mouseenter', () => {
    pointerInCard = true;
    clearTimeout(hideTimer);
  });
  card.addEventListener('mouseleave', () => {
    pointerInCard = false;
    scheduleHide();
  });

  const renderCard = (doc, clientX, clientY) => {
    card.replaceChildren();
    const head = document.createElement('div');
    head.className = 'pc-hover-head';
    const title = document.createElement('strong');
    title.textContent = doc.title;
    const badge = document.createElement('span');
    badge.className = `pc-hover-badge${doc.badge === 'error' ? ' pc-hover-badge-err' : ''}`;
    badge.textContent = doc.badge;
    head.append(title, badge);
    card.append(head);

    if (doc.syntax) {
      const code = document.createElement('pre');
      code.className = 'pc-hover-syntax';
      code.textContent = doc.syntax;
      card.append(code);
    }
    if (doc.body) {
      const body = document.createElement('div');
      body.className = 'pc-hover-body';
      body.textContent = doc.body;
      card.append(body);
    }
    for (const msg of doc.diagnostics ?? []) {
      const errEl = document.createElement('div');
      errEl.className = 'pc-hover-diag';
      errEl.textContent = `Error: ${msg}`;
      card.append(errEl);
    }

    card.hidden = false;
    const rect = card.getBoundingClientRect();
    const pad = 10;
    let left = Math.min(window.innerWidth - rect.width - pad, Math.max(pad, clientX - 12));
    let top = clientY - rect.height - 14;
    if (top < pad) top = clientY + 18;
    if (top + rect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - rect.height - pad);
    }
    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  };

  const onMouseMove = (ev) => {
    const model = editor.getModel();
    if (!model) {
      scheduleHide();
      return;
    }
    const pos = clientPointToPosition(editor, monaco, ev.clientX, ev.clientY);
    if (!pos) {
      scheduleHide();
      return;
    }
    const doc = resolveHoverDoc(model, pos, ctx);
    if (!doc) {
      scheduleHide();
      return;
    }
    clearTimeout(hideTimer);
    const key = `${pos.lineNumber}:${doc.title}:${doc.diagnostics?.length ?? 0}`;
    if (key === lastKey && !card.hidden) return;
    clearTimeout(showTimer);
    const cx = ev.clientX;
    const cy = ev.clientY;
    showTimer = setTimeout(() => {
      lastKey = key;
      renderCard(doc, cx, cy);
    }, 180);
  };

  const onMouseLeave = () => scheduleHide();

  container.addEventListener('mousemove', onMouseMove);
  container.addEventListener('mouseleave', onMouseLeave);
  const d3 = editor.onDidScrollChange(() => hideNow());
  const d4 = editor.onKeyDown(() => hideNow());

  return () => {
    hideNow();
    container.removeEventListener('mousemove', onMouseMove);
    container.removeEventListener('mouseleave', onMouseLeave);
    d3.dispose();
    d4.dispose();
    card.remove();
  };
}

/**
 * Mount a Monaco Editor instance inside `container` (which may live inside a ShadowRoot).
 */
export async function mountMonacoEditor(
  container,
  { value = '', readonly = false, ctx, onChange, onApply }
) {
  const monaco = await loadMonaco();
  registerPcsLanguage(monaco);

  const root = container.getRootNode?.();
  if (root instanceof ShadowRoot) {
    ensureShadowStyles(root);
  }

  const editor = monaco.editor.create(container, {
    value,
    language: LANGUAGE_ID,
    theme: detectMonacoTheme(ctx?.host),
    readOnly: readonly,
    automaticLayout: false,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    fontSize: 12,
    lineHeight: 18,
    lineNumbersMinChars: 3,
    folding: true,
    wordWrap: 'off',
    tabSize: 2,
    insertSpaces: true,
    renderWhitespace: 'none',
    quickSuggestions: { other: true, comments: false, strings: false },
    suggestOnTriggerCharacters: true,
    // Use our Shadow-DOM-safe hover card instead of Monaco's document-level mouse hover
    hover: { enabled: false },
    fixedOverflowWidgets: true,
    padding: { top: 6, bottom: 6 },
  });

  const model = editor.getModel();
  if (model) {
    modelContextMap.set(model, ctx);
  }

  const disposeHover = attachShadowHoverCard(editor, monaco, container, ctx);

  let diagTimer = 0;
  const scheduleDiag = () => {
    clearTimeout(diagTimer);
    diagTimer = setTimeout(() => updateDiagnostics(monaco, editor.getModel(), ctx), 350);
  };

  editor.onDidChangeModelContent(() => {
    onChange?.(editor.getValue());
    scheduleDiag();
  });

  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
    onApply?.();
  });

  scheduleDiag();

  return {
    monaco,
    editor,
    getValue: () => editor.getValue(),
    setValue: (next) => {
      if (editor.getValue() !== next) {
        editor.setValue(next ?? '');
        scheduleDiag();
      }
    },
    setReadOnly: (ro) => editor.updateOptions({ readOnly: Boolean(ro) }),
    setTheme: () => monaco.editor.setTheme(detectMonacoTheme(ctx?.host)),
    hasFocus: () => editor.hasTextFocus(),
    layout: () => editor.layout(),
    dispose: () => {
      clearTimeout(diagTimer);
      disposeHover();
      editor.dispose();
    },
  };
}

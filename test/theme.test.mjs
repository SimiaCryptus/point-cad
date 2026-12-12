import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { registry } from '../theme-designer/core/index.js';
import { parse } from '../theme-designer/lang/index.js';
import {
  oklab,
  solveThemes,
  emitCSS,
  emitTokensString,
  wcagContrast,
  gamutExcess,
} from '../theme-designer/extensions/theme/index.js';

describe('ThemeCAD OKLab extension', () => {
  it('registers oklab space and solves a two-theme accessible palette', () => {
    assert.equal(registry.hasSpace('oklab'), true);

    const src = `
      space oklab
      units none deg
      gamut srgb

      var stepL = -0.04 locked

      point canvas   at oklch(98% 0.005 90)  anchor
      point brand    at #3b5bdb              anchor
      point surface1 at oklch(94% 0.005 90)  derived
      point text     at oklch(20% 0.01 260)  derived
      point link     at oklch(45% 0.14 260)  derived

      dL canvas surface1 = stepL
      lock H canvas surface1
      contrast text canvas >= 7
      contrast link canvas >= 4.5
      lock H brand link

      theme light {
        canvas at oklch(98% 0.005 90)
        brand  at #3b5bdb
        var stepL = -0.04
      }

      theme dark {
        canvas at oklch(16% 0.01 260)
        brand  at oklch(72% 0.14 262)
        text   at oklch(90% 0.01 260)
        link   at oklch(74% 0.14 262)
        var stepL = 0.04
      }
    `;

    const parsed = parse(src, { registry });
    assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));

    const result = solveThemes(parsed.sketch, { registry, maxIterations: 200, tolerance: 1e-6 });
    assert.equal(result.converged, true);
    assert.ok(result.perScenario.light);
    assert.ok(result.perScenario.dark);

    const byLabel = (scenarioId) => {
      const sol = result.perScenario[scenarioId].points;
      const map = {};
      for (const p of parsed.sketch.points) map[p.label] = sol[p.id];
      return map;
    };

    for (const themeId of ['light', 'dark']) {
      const colors = byLabel(themeId);
      const textContrast = wcagContrast(oklab, colors.text, colors.canvas);
      const linkContrast = wcagContrast(oklab, colors.link, colors.canvas);
      assert.ok(textContrast >= 6.95, `${themeId} text contrast=${textContrast}`);
      assert.ok(linkContrast >= 4.45, `${themeId} link contrast=${linkContrast}`);
      assert.ok(gamutExcess(oklab, colors.link) < 1e-3, `${themeId} link in sRGB gamut`);
    }

    const css = emitCSS(parsed.sketch, result, { prefix: 'color-', format: 'oklch', switch: 'media,attribute' });
    assert.ok(css.includes('--color-canvas:'));
    assert.ok(css.includes('[data-theme="dark"]') || css.includes("[data-theme='dark']"));

    const tokens = JSON.parse(emitTokensString(parsed.sketch, result));
    assert.ok(tokens.light);
    assert.ok(tokens.dark);
  });
});

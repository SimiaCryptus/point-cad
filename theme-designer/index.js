// Public API barrel for theme-designer/ (registers built-ins and <point-cad>).
import { PointCad } from './ui/point-cad.js';
import { Viewport } from './ui/viewport.js';

export * from './core/index.js';
export * from './lang/index.js';
export { PointCad, Viewport };

if (typeof customElements !== 'undefined' && PointCad && !customElements.get('point-cad')) {
  customElements.define('point-cad', PointCad);
}

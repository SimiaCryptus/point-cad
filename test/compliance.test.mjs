import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('standards compliance smoke checks', () => {
  it('entry.json conforms to Cognotik Tools schema without deprecated pitch', () => {
    const raw = fs.readFileSync(path.join(ROOT, 'entry.json'), 'utf8');
    const entry = JSON.parse(raw);

    assert.equal(entry.id, 'pointcad');
    assert.equal('pitch' in entry, false, 'deprecated pitch key must not be present');
    assert.equal(typeof entry.description, 'string');
    assert.ok(entry.description.length >= 100 && entry.description.length <= 240);
    assert.ok(entry.href.startsWith('https://'));
    assert.equal(entry.readme, 'COGNOTIK.md');
    assert.equal(entry.thumbnail, 'logo.svg');
    assert.equal(entry.license, 'Apache-2.0');
    assert.equal(entry.section, 'tools');
    assert.ok(Array.isArray(entry.tags) && entry.tags.length >= 3 && entry.tags.length <= 8);
    assert.ok(fs.existsSync(path.join(ROOT, entry.readme)));
    assert.ok(fs.existsSync(path.join(ROOT, entry.thumbnail)));
    assert.ok(fs.existsSync(path.join(ROOT, 'LICENSE')));
  });

  it('theme-designer/index.html includes Cognotik Tools portal link and About dialog', () => {
    const html = fs.readFileSync(path.join(ROOT, 'theme-designer', 'index.html'), 'utf8');
    assert.ok(html.includes('https://tools.cognotik.com'));
    assert.ok(html.includes('<dialog id="about-dialog"'));
    assert.ok(html.includes('id="diag-log-level"'));
    assert.ok(html.includes('id="copy-diag-btn"'));
    assert.ok(html.includes('./ui/logger.js'));
  });

  it('examples/embed.html mounts multiple independent <point-cad> instances', () => {
    const html = fs.readFileSync(path.join(ROOT, 'examples', 'embed.html'), 'utf8');
    const matches = html.match(/<point-cad\b/g) || [];
    assert.ok(matches.length >= 2, 'embed demo should mount at least two <point-cad> instances');
    assert.ok(html.includes('pointcad:solve'));
    assert.ok(html.includes('toggle-theme'));
  });
});

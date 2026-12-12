import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_HISTORY,
  buildDiagnosticsReport,
  clearLogHistory,
  createLogger,
  detectInitialLevel,
  formatError,
  getLogHistory,
  getLogLevel,
  onLogEntry,
  setLogLevel,
  summarizeValue,
} from '../theme-designer/ui/logger.js';

describe('structured logger (theme-designer/ui/logger.js)', () => {
  beforeEach(() => {
    clearLogHistory();
    setLogLevel('silent', { persist: false });
  });

  it('accepts valid levels and ignores invalid levels', () => {
    assert.equal(setLogLevel('debug', { persist: false }), true);
    assert.equal(getLogLevel(), 'debug');
    assert.equal(setLogLevel('nope', { persist: false }), false);
    assert.equal(getLogLevel(), 'debug');
  });

  it('respects explicit level override in detectInitialLevel', () => {
    assert.equal(detectInitialLevel('warn'), 'warn');
    assert.equal(detectInitialLevel('invalid'), 'info');
  });

  it('records scoped entries in a bounded ring buffer and notifies listeners', () => {
    const received = [];
    const unsub = onLogEntry((e) => received.push(e));
    const log = createLogger('solver');

    log.info('Converged', { iterations: 12 });
    assert.equal(received.length, 1);
    assert.equal(received[0].scope, 'solver');
    assert.equal(received[0].level, 'info');
    assert.equal(received[0].message, 'Converged');
    assert.deepEqual(received[0].data, { iterations: 12 });

    unsub();

    for (let i = 0; i < MAX_HISTORY + 25; i++) {
      log.debug(`tick ${i}`);
    }
    assert.equal(getLogHistory().length, MAX_HISTORY);
    assert.equal(getLogHistory().at(-1).message, `tick ${MAX_HISTORY + 24}`);
  });

  it('summarizes long strings, binary buffers, deep objects, and redacts secrets', () => {
    const longStr = 'a'.repeat(200);
    const summarizedStr = summarizeValue(longStr);
    assert.ok(summarizedStr.includes('(200 chars)'));
    assert.ok(summarizedStr.length < 160);

    assert.equal(summarizeValue(new Uint8Array(64)), 'Uint8Array(64 bytes)');
    assert.equal(summarizeValue(new ArrayBuffer(128)), 'ArrayBuffer(128 bytes)');

    const redacted = summarizeValue({
      user: 'alice',
      apiKey: 'sk-1234567890',
      authToken: 'secret-token',
      nested: { password: 'pw', safe: 42 },
    });
    assert.equal(redacted.user, 'alice');
    assert.equal(redacted.apiKey, '[REDACTED]');
    assert.equal(redacted.authToken, '[REDACTED]');
    assert.equal(redacted.nested.password, '[REDACTED]');
    assert.equal(redacted.nested.safe, 42);
  });

  it('formats errors and builds a valid JSON diagnostics report', () => {
    const err = formatError(new TypeError('bad input'));
    assert.equal(err.name, 'TypeError');
    assert.equal(err.message, 'bad input');

    const log = createLogger('test');
    log.warn('Minor warning', { count: 2 });

    const reportStr = buildDiagnosticsReport({ space: 'oklab', token: 'hidden' });
    const report = JSON.parse(reportStr);
    assert.equal(report.app, 'Point CAD / Theme CAD');
    assert.equal(report.logLevel, 'silent');
    assert.equal(report.context.space, 'oklab');
    assert.equal(report.context.token, '[REDACTED]');
    assert.equal(report.recentLogs.length, 1);
    assert.equal(report.recentLogs[0].scope, 'test');
  });
});

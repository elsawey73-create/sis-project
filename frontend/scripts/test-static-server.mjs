import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, isSensitivePath } from '../server.mjs';

test('dotfiles, dumps, and keys are refused before the single-page fallback', () => {
  assert.equal(isSensitivePath('/.env'), true);
  assert.equal(isSensitivePath('/.git/HEAD'), true);
  assert.equal(isSensitivePath('/.git/config'), true);
  assert.equal(isSensitivePath('/backup.sql'), true);
  assert.equal(isSensitivePath('/db.dump'), true);
  assert.equal(isSensitivePath('/secrets/private.key'), true);
  assert.equal(isSensitivePath('/login'), false);
  assert.equal(isSensitivePath('/assets/index.js'), false);
});

test('the static server sends security headers and does not serve sensitive paths', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'unidex-static-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>ok</title><script src="/theme-init.js"></script>');
  writeFileSync(join(dir, 'theme-init.js'), 'document.documentElement.dataset.theme="light";');
  writeFileSync(join(dir, 'assets', 'app.js'), 'console.log("app");');
  const previousRoot = process.env.STATIC_ROOT;
  const previousEnv = process.env.NODE_ENV;
  process.env.STATIC_ROOT = dir;
  process.env.NODE_ENV = 'production';
  const server = await start(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const home = await fetch(base + '/');
    const homeHeaders = Object.fromEntries(home.headers);
    assert.equal(home.status, 200);
    assert.match(homeHeaders['content-security-policy'], /script-src 'self'/);
    assert.match(homeHeaders['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(homeHeaders['x-frame-options'], 'DENY');
    assert.equal(homeHeaders['x-content-type-options'], 'nosniff');
    assert.equal(homeHeaders['referrer-policy'], 'no-referrer');
    assert.match(homeHeaders['permissions-policy'], /camera=\(self\)/);
    assert.match(homeHeaders['permissions-policy'], /microphone=\(self\)/);
    assert.equal(homeHeaders['permissions-policy'].includes('bluetooth'), false);
    assert.match(homeHeaders['strict-transport-security'], /max-age=31536000/);
    assert.equal(homeHeaders['x-powered-by'], undefined);

    const login = await fetch(base + '/login');
    assert.equal(login.status, 200);
    assert.match(await login.text(), /<!doctype html>/i);

    for (const path of ['/.env', '/.git/HEAD', '/.git/config', '/backup.sql', '/db.dump', '/id_rsa']) {
      const response = await fetch(base + path);
      assert.equal(response.status, 404, path);
      const text = await response.text();
      assert.equal(text.includes('DB_PASSWORD'), false);
      assert.equal(text.includes('<!doctype html>'), false);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousRoot === undefined) delete process.env.STATIC_ROOT;
    else process.env.STATIC_ROOT = previousRoot;
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
    rmSync(dir, { recursive: true, force: true });
  }
});

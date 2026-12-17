// Run with: npx tsx scripts/test-allowlist.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const data = JSON.parse(readFileSync(new URL('../public/data.json', import.meta.url)));
process.env.ALLOWED_EXTRA_SERVERS =
  ' HTTPS://EXTRA.EXAMPLE:443/ , http://extra.example:11434, http://127.0.0.1:11434 ';
const { isAllowedServer, normalizeOrigin } = await import('../src/lib/allowed-servers.ts');

test('a listed server is checked by its normalized origin', () => {
  const origin = new URL(data[0].server).origin;
  assert.deepEqual(isAllowedServer(`  ${origin}/api/tags?test=1#fragment  `), { ok: true, origin });
});

test('unknown origins and unlisted ports are rejected', () => {
  for (const input of ['https://example.com', 'https://extra.example:11434', 'http://extra.example:11435']) {
    assert.deepEqual(isAllowedServer(input), { ok: false, reason: 'not_allowed' });
  }
});

test('configured origins normalize host case, default ports and custom ports', () => {
  assert.deepEqual(isAllowedServer('https://EXTRA.example:443'), {
    ok: true, origin: 'https://extra.example'
  });
  assert.deepEqual(isAllowedServer('http://EXTRA.EXAMPLE:11434'), {
    ok: true, origin: 'http://extra.example:11434'
  });
  assert.equal(normalizeOrigin('http://EXTRA.example:80'), 'http://extra.example');
});

test('unsafe destinations, invalid URLs and oversized values fail validation', () => {
  for (const input of [
    'http://localhost:11434', 'http://localhost.', 'http://a.local', 'http://a.internal',
    'http://127.0.0.1:11434', 'http://10.0.0.1', 'http://192.168.1.1',
    'http://172.16.0.1', 'http://172.31.0.1', 'http://169.254.169.254', 'http://0.0.0.0',
    'http://168.63.129.16',
    'http://[::1]', 'http://[fc00::1]', 'http://[fd00::1]', 'http://[fe80::1]',
    'file:///tmp/data', 'https://user:password@extra.example', 'https://extra.example:65536',
    'http://extra.example:0', '', null, `https://extra.example/${'a'.repeat(2048)}`,
  ]) {
    assert.deepEqual(isAllowedServer(input), { ok: false, reason: 'invalid' }, String(input).slice(0, 100));
  }
});

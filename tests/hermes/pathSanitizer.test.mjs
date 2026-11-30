import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(
  new URL('../../src/hermes/downloads/pathSanitizer.js', import.meta.url),
  'utf8'
);
const { MAX_PATH_LENGTH, sanitizeSegment, composeFilename, buildDownloadPath } =
  await import(
    `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
  );

test('removes traversal, invisible chars, and Windows reserved names', () => {
  assert.equal(sanitizeSegment('../Águia\\convés:*?'), 'Águia convés');
  assert.equal(sanitizeSegment('..../secret'), 'secret');
  assert.equal(sanitizeSegment('.hidden'), 'hidden');
  assert.equal(sanitizeSegment('CON.txt'), '_CON.txt');
  assert.equal(sanitizeSegment('CON .txt'), '_CON .txt');
  assert.equal(sanitizeSegment('COM0.pdf'), '_COM0.pdf');
  assert.equal(sanitizeSegment('LPT9'), '_LPT9');
  assert.equal(sanitizeSegment(' .. '), 'sem-nome');
  assert.equal(sanitizeSegment('a\u202eb.pdf'), 'ab.pdf');
});

test('preserves intentional prefix separators cleanly', () => {
  assert.equal(composeFilename('', 'cert.pdf'), 'cert.pdf');
  assert.equal(composeFilename('2026-11 ', 'cert.pdf'), '2026-11 cert.pdf');
  assert.equal(composeFilename('CERT-', 'cert.pdf'), 'CERT-cert.pdf');
  assert.equal(composeFilename('DOC_', 'cert.pdf'), 'DOC_cert.pdf');
  assert.equal(composeFilename('UNISEA', 'cert.pdf'), 'UNISEA_cert.pdf');
});

test('builds Windows-safe relative path and never overflows on edge budgets', () => {
  assert.ok(MAX_PATH_LENGTH <= 160);
  assert.equal(
    buildDownloadPath('UNISEA', '../Barco/A', 'certificado.pdf'),
    'HERMES/UNISEA/Barco A/certificado.pdf'
  );

  const longFile = buildDownloadPath('UNISEA', 'Teste', `${'a'.repeat(300)}.pdf`);
  assert.ok(longFile.length <= MAX_PATH_LENGTH);
  assert.ok(longFile.endsWith('.pdf'));

  // Regression test: budget === 16 with a 17-char extension must not trigger negative slice.
  const folderSys = 'a'.repeat(68);
  const folderGrp = 'b'.repeat(67);
  // 'HERMES/' (7) + 68 + '/' (1) + 67 + '/' (1) = 144 -> budget = 160 - 144 = 16
  const edgePath = buildDownloadPath(
    folderSys,
    folderGrp,
    `${'c'.repeat(50)}.1234567890123456`
  );
  assert.ok(edgePath.length <= MAX_PATH_LENGTH);

  // Truncated stem must not end with dot/space or break UTF-16 surrogate pairs.
  const emojiPath = buildDownloadPath('SYS', 'GRP', `${'🚢'.repeat(120)}.pdf`);
  assert.ok(emojiPath.length <= MAX_PATH_LENGTH);
  assert.ok(!/[\uD800-\uDFFF]/.test(emojiPath.replace(/🚢/g, '')));

  assert.throws(() => buildDownloadPath('x'.repeat(240), 'a', 'b.pdf'), /too long/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../../src/hermes/downloads/pathSanitizer.js', import.meta.url), 'utf8');
const { sanitizeSegment, buildDownloadPath } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('removes traversal and forbidden characters, preserving accents', () => {
  assert.equal(sanitizeSegment('../Águia\\convés:*?'), 'Águia convés');
  assert.equal(sanitizeSegment('CON.txt'), '_CON.txt');
  assert.equal(sanitizeSegment(' .. '), 'sem-nome');
});

test('builds a relative route and limits length while preserving extension', () => {
  assert.equal(buildDownloadPath('UNISEA', '../Barco/A', 'certificado.pdf'), 'HERMES/UNISEA/Barco A/certificado.pdf');
  const result = buildDownloadPath('UNISEA', 'Teste', `${'a'.repeat(300)}.pdf`);
  assert.ok(result.length <= 240);
  assert.ok(result.endsWith('.pdf'));
  assert.throws(() => buildDownloadPath('x'.repeat(240), 'a', 'b.pdf'), /too long/);
});

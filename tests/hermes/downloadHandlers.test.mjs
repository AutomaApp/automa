import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const root = new URL('../../src/hermes/', import.meta.url);
const uri = (s) => `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const sanitizer = uri(await readFile(new URL('downloads/pathSanitizer.js', root), 'utf8'));
const upstream = uri('export default function(block) { return block; }');
const source = (await readFile(new URL('blocks/downloadHandlers.js', root), 'utf8'))
  .replace("'@/workflowEngine/blocksHandler/handlerSaveAssets'", `'${upstream}'`)
  .replace("'../downloads/pathSanitizer'", `'${sanitizer}'`);
const { downloadContext, saveAssets } = await import(uri(source));

test('context directs save-assets for one execution and clears independently', async () => {
  const worker = { engine: {}, getBlockConnections: () => ['next'] };
  const other = { engine: {}, getBlockConnections: () => ['next'] };
  downloadContext.call(worker, { id: '1', data: { action: 'set', baseFolder: 'UNISEA', groupFolder: 'Barco A', filenamePrefix: '', conflictAction: 'uniquify' } });
  const original = { id: '2', data: { type: 'url', url: 'https://example.org/cert.pdf', onConflict: 'prompt' } };
  const routed = await saveAssets.call(worker, original, {});
  assert.equal(decodeURIComponent(routed.data.filename), 'HERMES/UNISEA/Barco A/cert.pdf');
  assert.equal(routed.data.onConflict, 'uniquify');
  assert.deepEqual(await saveAssets.call(other, original, {}), original);
  downloadContext.call(worker, { id: '3', data: { action: 'clear' } });
  assert.deepEqual(await saveAssets.call(worker, original, {}), original);
  assert.equal(original.data.filename, undefined);
});

test('requires an explicit name for element downloads with routing', async () => {
  const worker = { engine: { hermesDownloadContext: { baseFolder: 'S', groupFolder: 'G', conflictAction: 'overwrite' } } };
  await assert.rejects(saveAssets.call(worker, { data: { type: 'element' } }, {}), /nome de arquivo/);
});

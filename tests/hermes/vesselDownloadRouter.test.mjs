import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../src/hermes/downloads/', import.meta.url);
const pathSource = await readFile(new URL('pathSanitizer.js', root), 'utf8');
const pathUri = `data:text/javascript;base64,${Buffer.from(pathSource).toString('base64')}`;
const routerSource = (await readFile(new URL('vesselDownloadRouter.js', root), 'utf8')).replace("'./pathSanitizer'", `'${pathUri}'`);
const { default: Router } = await import(`data:text/javascript;base64,${Buffer.from(routerSource).toString('base64')}`);

test('routes only explicitly bound download IDs and isolates executions', () => {
  const router = new Router();
  router.setContext('exec-a', { baseFolder: 'UNISEA', groupFolder: 'A', filenamePrefix: '', conflictAction: 'uniquify' });
  router.setContext('exec-b', { baseFolder: 'UNISEA', groupFolder: 'B', filenamePrefix: '', conflictAction: 'overwrite' });
  router.bindDownload('exec-a', 1);
  router.bindDownload('exec-b', 2);
  assert.equal(router.getSuggestion({id: 3, filename: 'normal.pdf'}), null);
  assert.equal(router.getSuggestion({id: 1, filename: '/tmp/teste.pdf'}).filename, 'HERMES/UNISEA/A/teste.pdf');
  assert.deepEqual(router.getSuggestion({id: 2, filename: 'teste.pdf'}), {filename: 'HERMES/UNISEA/B/teste.pdf', conflictAction: 'overwrite'});
  assert.throws(() => router.bindDownload('exec-b', 1), /already bound/);
  router.clearContext('exec-a');
  assert.throws(() => router.bindDownload('exec-a', 4), /not found/);
});

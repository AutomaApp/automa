import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../src/hermes/', import.meta.url);
const uri = (s) =>
  `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;
const sanitizer = uri(
  await readFile(new URL('downloads/pathSanitizer.js', root), 'utf8')
);
const sentMessages = [];
const mockMessage = uri(`
  export const MessageListener = {
    sendMessage(channel, payload, target) {
      globalThis.__hermesTestMessages.push({ channel, payload, target });
      return Promise.resolve(true);
    },
  };
`);
globalThis.__hermesTestMessages = sentMessages;

const upstream = uri(
  'export default function(block) { return { ...block, data: { ...block.data, downloadIds: [77] } }; }'
);
const source = (
  await readFile(new URL('blocks/downloadHandlers.js', root), 'utf8')
)
  .replace("'@/workflowEngine/blocksHandler/handlerSaveAssets'", `'${upstream}'`)
  .replace("'@/utils/message'", `'${mockMessage}'`)
  .replace("'../downloads/pathSanitizer'", `'${sanitizer}'`);
const { downloadContext, saveAssets } = await import(uri(source));

test('isolates parallel workers on the same engine and preserves prefix separator', async () => {
  sentMessages.length = 0;
  const sharedEngine = { id: 'eng-1', workflow: { id: 'wf-1' } };
  const workerA = {
    id: 'w-a',
    engine: sharedEngine,
    getBlockConnections: () => ['next'],
  };
  const workerB = {
    id: 'w-b',
    engine: sharedEngine,
    getBlockConnections: () => ['next'],
  };

  await downloadContext.call(workerA, {
    id: '1',
    data: {
      action: 'set',
      baseFolder: 'UNISEA',
      groupFolder: 'Barco A',
      filenamePrefix: '2026-11 ',
      conflictAction: 'uniquify',
    },
  });

  const original = {
    id: '2',
    data: {
      type: 'url',
      url: 'https://example.org/cert%20100%25.pdf',
      onConflict: 'prompt',
    },
  };
  const routed = await saveAssets.call(workerA, original, {});
  assert.equal(
    decodeURIComponent(routed.data.filename),
    'HERMES/UNISEA/Barco A/2026-11 cert 100%.pdf'
  );
  assert.equal(routed.data.onConflict, 'uniquify');
  assert.equal(original.data.filename, undefined);

  // Worker B on the SAME engine must remain unaffected by worker A's context.
  const untouched = await saveAssets.call(workerB, original, {});
  assert.equal(untouched.data.filename, undefined);

  // Explicit download ID 77 was bound to background router.
  assert.ok(
    sentMessages.some(
      (m) =>
        m.channel === 'hermes:download:bind' &&
        m.payload.downloadId === 77 &&
        m.payload.executionId === 'eng-1:w-a'
    )
  );

  await downloadContext.call(workerA, { id: '3', data: { action: 'clear' } });
  const afterClear = await saveAssets.call(workerA, original, {});
  assert.equal(afterClear.data.filename, undefined);
});

test('rejects empty folders, extensionless URLs without filename, data URLs, and element overwrite', async () => {
  const worker = {
    id: 'w-1',
    engine: { id: 'eng-2' },
    getBlockConnections: () => ['next'],
  };

  await assert.rejects(
    downloadContext.call(worker, {
      id: '1',
      data: { action: 'set', baseFolder: '', groupFolder: '  ' },
    }),
    /sistema ou a embarcação/
  );

  await downloadContext.call(worker, {
    id: '2',
    data: {
      action: 'set',
      baseFolder: 'S',
      groupFolder: 'G',
      conflictAction: 'overwrite',
    },
  });

  // URL without extension must require explicit filename (avoid breaking Content-Disposition).
  await assert.rejects(
    saveAssets.call(
      worker,
      { data: { type: 'url', url: 'https://portal.example/download?id=42' } },
      {}
    ),
    /nome de arquivo/
  );

  // data: URL must never turn base64 payload into filename.
  await assert.rejects(
    saveAssets.call(
      worker,
      { data: { type: 'url', url: 'data:application/pdf;base64,JVBERi0xLjQ=' } },
      {}
    ),
    /nome de arquivo/
  );

  // Element download with overwrite is rejected cleanly.
  await assert.rejects(
    saveAssets.call(
      worker,
      { data: { type: 'element', filename: 'foto.png' } },
      {}
    ),
    /criar nome único/
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../src/hermes/downloads/', import.meta.url);
const uri = (s) =>
  `data:text/javascript;base64,${Buffer.from(s).toString('base64')}`;

const pathUri = uri(await readFile(new URL('pathSanitizer.js', root), 'utf8'));
const routerUri = uri(
  (await readFile(new URL('vesselDownloadRouter.js', root), 'utf8')).replace(
    "'./pathSanitizer'",
    `'${pathUri}'`
  )
);
const auditUri = uri(await readFile(new URL('auditLog.js', root), 'utf8'));
const mockPolyfillUri = uri('export default { storage: {} };');

const runtimeSource = (
  await readFile(new URL('runtimeRouter.js', root), 'utf8')
)
  .replace("'webextension-polyfill'", `'${mockPolyfillUri}'`)
  .replace("'./vesselDownloadRouter'", `'${routerUri}'`)
  .replace("'./auditLog'", `'${auditUri}'`);

const { default: Router } = await import(routerUri);
const { default: DownloadAuditLog } = await import(auditUri);
const {
  createSafeSuggest,
  createDownloadFilenameResolver,
  acquireOriginLock,
} = await import(uri(runtimeSource));

function createMemoryStorage() {
  const store = new Map();
  return {
    async get(key) {
      return { [key]: store.get(key) };
    },
    async set(obj) {
      Object.entries(obj).forEach(([k, v]) => store.set(k, v));
    },
  };
}

test('createSafeSuggest guarantees single call and falls back when suggest(payload) throws', () => {
  const calls = [];
  const flakySuggest = (arg) => {
    calls.push(arg);
    if (arg) throw new Error('Chrome rejected filename');
  };

  const safe = createSafeSuggest(flakySuggest);
  safe({ filename: 'bad', conflictAction: 'uniquify' });
  safe({ filename: 'ignored-second-call', conflictAction: 'uniquify' });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { filename: 'bad', conflictAction: 'uniquify' });
  assert.equal(calls[1], undefined);
});

test('resolver routes HERMES downloads, audits them, and fixes upstream .undefined bug', async () => {
  const router = new Router();
  const auditLog = new DownloadAuditLog(createMemoryStorage(), 10);
  const consumedIntents = [];

  router.setContext('exec-1', {
    baseFolder: 'UNISEA',
    groupFolder: 'Navio Z',
    filenamePrefix: 'DOC_',
    conflictAction: 'uniquify',
    workflowId: 'wf-9',
  });
  const intentId = router.armClickIntent('exec-1', {
    tabId: 5,
    pageUrl: 'https://portal.example/docs',
  });

  const resolver = createDownloadFilenameResolver({
    router,
    auditLog,
    onIntentConsumed: (id) => consumedIntents.push(id),
    getUpstreamSuggestion: async (item) =>
      item.id === 50 ? { filename: 'sem-extensao', onConflict: 'overwrite' } : null,
  });

  // 1. HERMES click-intent match
  let suggestion1 = null;
  await resolver(
    {
      id: 10,
      filename: 'manual.pdf',
      url: 'https://portal.example/download/10',
      referrer: 'https://portal.example/docs',
      mime: 'application/pdf',
    },
    (arg) => {
      suggestion1 = arg;
    }
  );
  assert.deepEqual(suggestion1, {
    filename: 'HERMES/UNISEA/Navio Z/DOC_manual.pdf',
    conflictAction: 'uniquify',
  });
  assert.deepEqual(consumedIntents, [intentId]);

  await auditLog.recordUpdate(10, {
    finalPath: 'C:\\Users\\demo\\Downloads\\HERMES\\UNISEA\\Navio Z\\DOC_manual.pdf',
    state: 'complete',
    endedAt: '2026-11-30T00:00:00.000Z',
  });
  const entries = await auditLog.getEntries();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].state, 'complete');
  assert.equal(entries[0].matchMode, 'click-intent');
  assert.equal(entries[0].workflowId, 'wf-9');

  // 2. Normal browser download gets empty suggest()
  let calledNormal = false;
  let normalArg = 'sentinel';
  await resolver(
    { id: 11, filename: 'normal.zip', url: 'https://other.example/normal.zip' },
    (arg) => {
      calledNormal = true;
      normalArg = arg;
    }
  );
  assert.equal(calledNormal, true);
  assert.equal(normalArg, undefined);

  // 3. Upstream fallback without item extension must NOT append ".undefined"
  let upstreamArg = null;
  await resolver(
    { id: 50, filename: 'arquivo-sem-ext', url: 'https://other.example/raw' },
    (arg) => {
      upstreamArg = arg;
    }
  );
  assert.deepEqual(upstreamArg, {
    filename: 'sem-extensao',
    conflictAction: 'overwrite',
  });
});

test('acquireOriginLock serializes same origin while keeping distinct origins parallel', async () => {
  const order = [];
  const releaseA1 = await acquireOriginLock('https://same.example', 5000);
  order.push('a1-acquired');

  const a2Promise = acquireOriginLock('https://same.example', 5000).then(
    (release) => {
      order.push('a2-acquired');
      return release;
    }
  );

  // Different origin acquires immediately while same.example is held.
  const releaseB = await acquireOriginLock('https://other.example', 5000);
  order.push('b-acquired');
  releaseB();

  assert.deepEqual(order, ['a1-acquired', 'b-acquired']);
  releaseA1();
  const releaseA2 = await a2Promise;
  releaseA2();
  assert.deepEqual(order, ['a1-acquired', 'b-acquired', 'a2-acquired']);
});

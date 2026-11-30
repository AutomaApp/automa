import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../src/hermes/downloads/', import.meta.url);
const pathSource = await readFile(new URL('pathSanitizer.js', root), 'utf8');
const pathUri = `data:text/javascript;base64,${Buffer.from(pathSource).toString('base64')}`;
const routerSource = (
  await readFile(new URL('vesselDownloadRouter.js', root), 'utf8')
).replace("'./pathSanitizer'", `'${pathUri}'`);
const { default: Router } = await import(
  `data:text/javascript;base64,${Buffer.from(routerSource).toString('base64')}`
);

test('routes explicitly bound download IDs and isolates executions', () => {
  const router = new Router();
  router.setContext('exec-a', {
    baseFolder: 'UNISEA',
    groupFolder: 'A',
    filenamePrefix: '',
    conflictAction: 'uniquify',
  });
  router.setContext('exec-b', {
    baseFolder: 'UNISEA',
    groupFolder: 'B',
    filenamePrefix: '',
    conflictAction: 'overwrite',
  });
  router.bindDownload('exec-a', 1);
  router.bindDownload('exec-b', 2);

  assert.equal(router.getSuggestion({ id: 3, filename: 'normal.pdf' }), null);
  assert.equal(
    router.getSuggestion({ id: 1, filename: '/tmp/teste.pdf' }).filename,
    'HERMES/UNISEA/A/teste.pdf'
  );
  assert.deepEqual(router.getSuggestion({ id: 2, filename: 'teste.pdf' }), {
    filename: 'HERMES/UNISEA/B/teste.pdf',
    conflictAction: 'overwrite',
  });

  router.setContext('exec-c', {
    baseFolder: 'UNISEA',
    groupFolder: 'C',
    filenamePrefix: 'CERT-',
    conflictAction: 'uniquify',
  });
  router.bindDownload('exec-c', 5, {
    suggestedPath: 'HERMES/UNISEA/C/CERT-certificado.pdf',
  });
  assert.deepEqual(
    router.getSuggestion({
      id: 5,
      filename: 'HERMES/UNISEA/C/CERT-certificado.pdf',
    }),
    {
      filename: 'HERMES/UNISEA/C/CERT-certificado.pdf',
      conflictAction: 'uniquify',
    }
  );

  assert.throws(() => router.bindDownload('exec-b', 1), /already bound/);
  assert.equal(router.releaseDownload(1), true);
  assert.equal(router.getSuggestion({ id: 1, filename: 'teste.pdf' }), null);

  router.clearContext('exec-a');
  assert.throws(() => router.bindDownload('exec-a', 4), /not found/);
});

test('routes click-initiated downloads by origin + TTL and fails closed on ambiguity', () => {
  const router = new Router();
  const baseNow = 1_700_000_000_000;

  router.setContext('exec-a', {
    baseFolder: 'PORTAL',
    groupFolder: 'Navio A',
    filenamePrefix: 'CERT-',
    conflictAction: 'uniquify',
  });
  router.setContext('exec-b', {
    baseFolder: 'PORTAL',
    groupFolder: 'Navio B',
    filenamePrefix: '',
    conflictAction: 'uniquify',
  });

  const intentA = router.armClickIntent('exec-a', {
    tabId: 10,
    pageUrl: 'https://portal-a.example/vessels/1',
    ttlMs: 10000,
    now: baseNow,
  });

  // Unrelated browser download on another origin must NOT be routed.
  const unrelated = router.resolveForDownload(
    {
      id: 100,
      filename: 'pessoal.pdf',
      url: 'https://other.example/pessoal.pdf',
      referrer: 'https://other.example/home',
      startTime: baseNow + 500,
    },
    { now: baseNow + 500 }
  );
  assert.equal(unrelated.suggestion, null);
  assert.equal(unrelated.matchMode, 'unmatched');

  // Download from another extension must NOT match click-intent.
  const otherExt = router.resolveForDownload(
    {
      id: 101,
      byExtensionId: 'other-extension-id',
      filename: 'ext.pdf',
      url: 'https://portal-a.example/ext.pdf',
      referrer: 'https://portal-a.example/vessels/1',
      startTime: baseNow + 500,
    },
    { now: baseNow + 500 }
  );
  assert.equal(otherExt.suggestion, null);

  // Matching click download routes cleanly and consumes intent.
  const matched = router.resolveForDownload(
    {
      id: 102,
      filename: 'certificado.pdf',
      url: 'https://cdn.example/download?id=9',
      referrer: 'https://portal-a.example/vessels/1',
      startTime: baseNow + 1000,
    },
    { now: baseNow + 1000 }
  );
  assert.equal(matched.matchMode, 'click-intent');
  assert.equal(matched.matchedIntentId, intentA);
  assert.equal(
    matched.suggestion.filename,
    'HERMES/PORTAL/Navio A/CERT-certificado.pdf'
  );

  // Ambiguous concurrent intents on same origin fail closed (never misroute).
  router.armClickIntent('exec-a', {
    tabId: 10,
    pageUrl: 'https://shared.example/a',
    now: baseNow + 2000,
  });
  router.armClickIntent('exec-b', {
    tabId: 11,
    pageUrl: 'https://shared.example/b',
    now: baseNow + 2000,
  });

  const ambiguous = router.resolveForDownload(
    {
      id: 103,
      filename: 'doc.pdf',
      url: 'https://shared.example/files/doc.pdf',
      referrer: 'https://shared.example/a',
      startTime: baseNow + 2500,
    },
    { now: baseNow + 2500 }
  );
  assert.equal(ambiguous.suggestion, null);
  assert.equal(ambiguous.matchMode, 'ambiguous-skipped');
  assert.equal(ambiguous.candidateExecutionIds.length, 2);
});

test('matches blob downloads via activeTabOrigins and survives MV3 serialize/hydrate', () => {
  const router = new Router();
  const baseNow = Date.now();
  router.setContext('exec-sw', {
    baseFolder: 'SISTEMA',
    groupFolder: 'Grupo 1',
    filenamePrefix: '',
    conflictAction: 'uniquify',
  });
  router.armClickIntent('exec-sw', {
    tabId: 42,
    pageUrl: 'https://app.example/docs',
    now: baseNow,
  });

  // Simulate MV3 service worker restart via serialize + hydrate.
  const restored = new Router();
  restored.hydrate(router.serialize());

  const resolved = restored.resolveForDownload(
    {
      id: 200,
      filename: 'relatorio.xlsx',
      url: 'blob:https://app.example/1234',
      referrer: '',
      startTime: baseNow + 200,
    },
    {
      now: baseNow + 200,
      activeTabOrigins: { 42: 'https://app.example/docs' },
    }
  );
  assert.equal(resolved.matchMode, 'click-intent');
  assert.equal(
    resolved.suggestion.filename,
    'HERMES/SISTEMA/Grupo 1/relatorio.xlsx'
  );
});

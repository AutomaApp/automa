import browser from 'webextension-polyfill';
import VesselDownloadRouter from './vesselDownloadRouter';
import DownloadAuditLog from './auditLog';

export const ROUTER_SESSION_STORAGE_KEY = 'hermes-download-router-state';

const originLockQueues = new Map();

/**
 * Wraps Chrome's `suggest` callback so it is guaranteed to be called at most once,
 * and falls back to `suggest()` without arguments if applying a payload throws.
 */
export function createSafeSuggest(suggest) {
  let called = false;

  return function safeSuggest(payload) {
    if (called || typeof suggest !== 'function') return false;
    called = true;

    if (!payload) {
      try {
        suggest();
      } catch (error) {
        console.error('[HERMES] Fallback suggest() failed:', error);
      }
      return true;
    }

    try {
      suggest(payload);
      return true;
    } catch (error) {
      console.error('[HERMES] suggest(payload) failed, using fallback:', error);
      try {
        suggest();
      } catch (fallbackError) {
        console.error('[HERMES] Fallback suggest() failed:', fallbackError);
      }
      return false;
    }
  };
}

function getFileExtension(str) {
  if (typeof str !== 'string') return '';
  return /(?:\.([^./\\]+))?$/.exec(str)?.[1] || '';
}

/**
 * Pure, unit-testable download filename resolver unifying HERMES routing and
 * upstream Automa `handle-download` suggestions with guaranteed `suggest()`.
 */
export function createDownloadFilenameResolver({
  router,
  auditLog,
  persistState = async () => {},
  hydrateState = async () => {},
  getActiveTabOrigins = async () => ({}),
  getUpstreamSuggestion = async () => null,
  clearUpstreamSuggestion = async () => {},
  onIntentConsumed = () => {},
}) {
  return async function resolveDownloadFilename(item, suggest) {
    const safeSuggest = createSafeSuggest(suggest);

    try {
      await hydrateState();

      const tabOrigins = await getActiveTabOrigins(router);
      const resolution = router.resolveForDownload(item, {
        activeTabOrigins: tabOrigins,
      });

      if (resolution.matchMode === 'ambiguous-skipped') {
        await auditLog?.recordStart({
          downloadId: item.id,
          executionId: (resolution.candidateExecutionIds || []).join(','),
          matchMode: 'ambiguous-skipped',
          sourceUrl: item.finalUrl || item.url || '',
          referrer: item.referrer || '',
          mime: item.mime || '',
          state: 'skipped',
          startedAt: item.startTime || new Date().toISOString(),
          endedAt: new Date().toISOString(),
          error: 'ambiguous-concurrent-download-intent',
        });
        safeSuggest();
        return;
      }

      if (resolution.suggestion) {
        if (resolution.matchedIntentId) {
          onIntentConsumed(resolution.matchedIntentId);
        }
        await persistState();
        await auditLog?.recordStart({
          downloadId: item.id,
          executionId: resolution.executionId,
          workflowId: resolution.workflowId,
          matchMode: resolution.matchMode,
          sourceUrl: item.finalUrl || item.url || '',
          referrer: item.referrer || '',
          mime: item.mime || '',
          suggestedPath: resolution.suggestion.filename,
          conflictAction: resolution.suggestion.conflictAction,
          state: 'in_progress',
          startedAt: item.startTime || new Date().toISOString(),
        });
        safeSuggest(resolution.suggestion);
        return;
      }

      // Fallback to upstream Automa suggestion (if any).
      const upstream = await getUpstreamSuggestion(item);
      if (!upstream || !upstream.filename || !upstream.filename.trim()) {
        safeSuggest();
        return;
      }

      let finalFilename = upstream.filename.trim();
      const hasExt = getFileExtension(finalFilename);
      if (!hasExt) {
        const itemExt = getFileExtension(item.filename);
        if (itemExt) finalFilename += `.${itemExt}`;
      }

      const validActions = ['uniquify', 'overwrite', 'prompt'];
      const conflictAction = validActions.includes(upstream.onConflict)
        ? upstream.onConflict
        : 'uniquify';

      if (!upstream.waitForDownload) {
        await clearUpstreamSuggestion(item.id);
      }

      safeSuggest({
        filename: finalFilename,
        conflictAction,
      });
    } catch (error) {
      console.error('[HERMES] Failed to determine download filename:', error);
      safeSuggest();
    }
  };
}

/**
 * Acquires a per-origin lock to serialize concurrent click-download intents on
 * the same domain without blocking workflows on different domains.
 */
export function acquireOriginLock(origin, timeoutMs = 15000) {
  const key = String(origin || '').toLowerCase();
  if (!key) return Promise.resolve(() => {});

  const prev = originLockQueues.get(key) || Promise.resolve();
  let releaseFn = () => {};
  let chained = null;
  let timer = null;

  const next = new Promise((resolve) => {
    let released = false;
    releaseFn = () => {
      if (released) return;
      released = true;
      if (timer) clearTimeout(timer);
      resolve();
      if (originLockQueues.get(key) === chained) {
        originLockQueues.delete(key);
      }
    };
  });

  chained = prev.then(() => next);
  originLockQueues.set(key, chained);

  return prev.then(() => {
    timer = setTimeout(releaseFn, timeoutMs);
    return releaseFn;
  });
}

const singletonRouter = new VesselDownloadRouter();
const singletonAuditLog = new DownloadAuditLog(browser.storage?.local);
let hydratedOnce = false;
let stateWriteChain = Promise.resolve();

export function getHermesDownloadRouter() {
  return singletonRouter;
}

export function getHermesDownloadAuditLog() {
  return singletonAuditLog;
}

export async function hydrateHermesDownloadRouter(force = false) {
  if (hydratedOnce && !force) return singletonRouter;
  if (!browser.storage?.session?.get) {
    hydratedOnce = true;
    return singletonRouter;
  }

  try {
    const data = await browser.storage.session.get(ROUTER_SESSION_STORAGE_KEY);
    if (data?.[ROUTER_SESSION_STORAGE_KEY]) {
      singletonRouter.hydrate(data[ROUTER_SESSION_STORAGE_KEY]);
    }
  } catch (error) {
    console.error('[HERMES] Failed to hydrate download router state:', error);
  }

  hydratedOnce = true;
  return singletonRouter;
}

export function persistHermesDownloadRouter() {
  if (!browser.storage?.session?.set) return Promise.resolve();

  const snapshot = singletonRouter.serialize();
  stateWriteChain = stateWriteChain
    .then(() =>
      browser.storage.session.set({
        [ROUTER_SESSION_STORAGE_KEY]: snapshot,
      })
    )
    .catch((error) => {
      console.error('[HERMES] Failed to persist download router state:', error);
    });

  return stateWriteChain;
}

export async function getActiveTabOriginsForIntents(router) {
  const tabIds = new Set();
  for (const intent of router.intents.values()) {
    if (Number.isInteger(intent.tabId)) tabIds.add(intent.tabId);
  }
  if (tabIds.size === 0 || !browser.tabs?.get) return {};

  const origins = {};
  await Promise.all(
    Array.from(tabIds).map(async (tabId) => {
      try {
        const tab = await browser.tabs.get(tabId);
        if (tab?.url) origins[tabId] = tab.url;
      } catch (error) {
        // Tab may have closed; leave absent.
      }
    })
  );
  return origins;
}

export async function handleHermesDownloadChanged(downloadDelta) {
  const { id, state, filename, error } = downloadDelta || {};
  if (!Number.isInteger(id)) return;

  await hydrateHermesDownloadRouter();

  const patch = {};
  if (filename?.current) patch.finalPath = filename.current;
  if (state?.current) patch.state = state.current;
  if (error?.current) patch.error = error.current;

  const isTerminal =
    state?.current && ['complete', 'interrupted'].includes(state.current);
  if (isTerminal) {
    patch.endedAt = new Date().toISOString();
    if (!patch.finalPath && browser.downloads?.search) {
      try {
        const [item] = await browser.downloads.search({ id });
        if (item?.filename) patch.finalPath = item.filename;
      } catch (searchError) {
        console.error('[HERMES] downloads.search failed:', searchError);
      }
    }
  }

  if (Object.keys(patch).length > 0) {
    await singletonAuditLog.recordUpdate(id, patch);
  }

  if (isTerminal) {
    const released = singletonRouter.releaseDownload(id);
    if (released) {
      await persistHermesDownloadRouter();
    }
  }
}

const activeOriginReleasers = new Map();

export function releaseOriginLockForIntent(intentId) {
  if (!intentId) return;
  const release = activeOriginReleasers.get(intentId);
  if (release) {
    activeOriginReleasers.delete(intentId);
    release();
  }
}

export function registerHermesDownloadMessages(message) {
  if (!message?.on) return;

  message.on(
    'hermes:download-context:set',
    async ({ executionId, context } = {}) => {
      await hydrateHermesDownloadRouter();
      singletonRouter.setContext(executionId, context);
      await persistHermesDownloadRouter();
      return true;
    }
  );

  message.on('hermes:download-context:clear', async ({ executionId } = {}) => {
    await hydrateHermesDownloadRouter();
    singletonRouter.clearContext(executionId);
    await persistHermesDownloadRouter();
    return true;
  });

  message.on(
    'hermes:download:bind',
    async ({ executionId, downloadId, meta } = {}) => {
      await hydrateHermesDownloadRouter();
      singletonRouter.bindDownload(executionId, downloadId, meta);
      await persistHermesDownloadRouter();
      const context = singletonRouter.contexts.get(executionId);
      if (meta?.suggestedPath) {
        await singletonAuditLog.recordStart({
          downloadId,
          executionId,
          workflowId: context?.workflowId || null,
          matchMode: meta.matchMode || 'explicit-id',
          sourceUrl: meta.sourceUrl || '',
          suggestedPath: meta.suggestedPath,
          conflictAction: context?.conflictAction || null,
          state: 'in_progress',
        });
      }
      return true;
    }
  );

  message.on(
    'hermes:download:arm-click',
    async ({ executionId, tabId, pageUrl, urlPattern, ttlMs } = {}) => {
      await hydrateHermesDownloadRouter();
      let origin = '';
      try {
        origin = new URL(pageUrl).origin;
      } catch (error) {
        origin = '';
      }
      const release = await acquireOriginLock(origin, ttlMs || 15000);
      try {
        const intentId = singletonRouter.armClickIntent(executionId, {
          tabId,
          pageUrl,
          urlPattern,
          ttlMs,
        });
        activeOriginReleasers.set(intentId, release);
        await persistHermesDownloadRouter();
        return { intentId };
      } catch (error) {
        release();
        throw error;
      }
    }
  );

  message.on('hermes:download:cancel-click', async ({ intentId } = {}) => {
    await hydrateHermesDownloadRouter();
    singletonRouter.cancelClickIntent(intentId);
    releaseOriginLockForIntent(intentId);
    await persistHermesDownloadRouter();
    return true;
  });

  message.on('hermes:download:audit-list', async () =>
    singletonAuditLog.getEntries()
  );
}

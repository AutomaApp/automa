import { buildDownloadPath, composeFilename } from './pathSanitizer';

export const DEFAULT_CLICK_INTENT_TTL_MS = 15000;
const START_TIME_SKEW_MS = 1000;

function extractOrigin(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch (error) {
    return null;
  }
}

function parseStartTimeMs(startTime, fallbackNow) {
  if (typeof startTime === 'number' && Number.isFinite(startTime)) {
    return startTime;
  }
  if (typeof startTime === 'string' && startTime.trim()) {
    const parsed = Date.parse(startTime);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return fallbackNow;
}

function extractFilenameFromItem(item) {
  const raw = String(item?.filename || '');
  const leaf = raw.split(/[\\/]/).pop();
  return leaf || 'download';
}

function buildSuggestionFromContext(context, item) {
  const baseFilename = extractFilenameFromItem(item);
  const composed = composeFilename(
    context.filenamePrefix,
    baseFilename,
    'download'
  );
  return {
    filename: buildDownloadPath(
      context.baseFolder,
      context.groupFolder,
      composed
    ),
    conflictAction: context.conflictAction,
  };
}

/**
 * Routes HERMES workflow downloads deterministically:
 * 1. Explicit download IDs bound by `save-assets` / `downloads.download`.
 * 2. Armed click-download intents scoped by origin + short TTL with fail-closed
 *    anti-ambiguity (never routes normal browser downloads or ambiguous matches).
 * Serializable for MV3 `storage.session` persistence across service worker restarts.
 */
export default class VesselDownloadRouter {
  constructor() {
    this.contexts = new Map();
    this.downloads = new Map();
    this.intents = new Map();
    this.intentSeq = 0;
  }

  setContext(executionId, context) {
    if (!executionId) throw new Error('Execution ID is required');
    if (
      !context ||
      !['uniquify', 'overwrite'].includes(context.conflictAction)
    ) {
      throw new Error('Invalid download context');
    }
    this.contexts.set(executionId, {
      baseFolder: context.baseFolder || '',
      groupFolder: context.groupFolder || '',
      filenamePrefix: context.filenamePrefix || '',
      conflictAction: context.conflictAction,
      workflowId: context.workflowId || null,
      updatedAt: Date.now(),
    });
  }

  clearContext(executionId) {
    this.contexts.delete(executionId);
    for (const [intentId, intent] of this.intents.entries()) {
      if (intent.executionId === executionId) {
        this.intents.delete(intentId);
      }
    }
  }

  bindDownload(executionId, downloadId, meta = {}) {
    const context = this.contexts.get(executionId);
    if (!context) throw new Error('Download context not found');
    if (!Number.isInteger(downloadId) || downloadId < 0) {
      throw new Error('Invalid download ID');
    }
    if (this.downloads.has(downloadId)) {
      throw new Error('Download already bound');
    }
    this.downloads.set(downloadId, {
      executionId,
      context: { ...context },
      matchMode: meta.matchMode || 'explicit-id',
      suggestedPath: meta.suggestedPath || null,
      boundAt: Date.now(),
    });
  }

  releaseDownload(downloadId) {
    return this.downloads.delete(downloadId);
  }

  armClickIntent(
    executionId,
    {
      tabId = null,
      pageUrl,
      urlPattern = '',
      ttlMs = DEFAULT_CLICK_INTENT_TTL_MS,
      now = Date.now(),
    } = {}
  ) {
    const context = this.contexts.get(executionId);
    if (!context) throw new Error('Download context not found');

    const expectedOrigin = extractOrigin(pageUrl);
    if (!expectedOrigin) {
      throw new Error('Valid HTTP(S) pageUrl is required to arm click intent');
    }

    this.purgeExpiredIntents(now);

    this.intentSeq += 1;
    const intentId = `intent-${now}-${this.intentSeq}`;
    const safeTtl =
      Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : DEFAULT_CLICK_INTENT_TTL_MS;

    this.intents.set(intentId, {
      intentId,
      executionId,
      tabId,
      expectedOrigin,
      expectedPageUrl: pageUrl,
      expectedUrlPattern: String(urlPattern || '').trim(),
      createdAt: now,
      expiresAt: now + safeTtl,
      context: { ...context },
    });

    return intentId;
  }

  cancelClickIntent(intentId) {
    return this.intents.delete(intentId);
  }

  purgeExpiredIntents(now = Date.now()) {
    let removed = 0;
    for (const [intentId, intent] of this.intents.entries()) {
      if (intent.expiresAt < now) {
        this.intents.delete(intentId);
        removed += 1;
      }
    }
    return removed;
  }

  resolveForDownload(item, { now = Date.now(), activeTabOrigins = {} } = {}) {
    if (!item || !Number.isInteger(item.id)) {
      return { suggestion: null, matchMode: 'unmatched' };
    }

    const explicitEntry = this.downloads.get(item.id);
    if (explicitEntry) {
      const suggestion = explicitEntry.suggestedPath
        ? {
            filename: explicitEntry.suggestedPath,
            conflictAction: explicitEntry.context.conflictAction,
          }
        : buildSuggestionFromContext(explicitEntry.context, item);
      return {
        suggestion,
        executionId: explicitEntry.executionId,
        workflowId: explicitEntry.context.workflowId || null,
        matchMode: explicitEntry.matchMode || 'explicit-id',
        context: explicitEntry.context,
      };
    }

    // Never route downloads started by another extension via click-intent matching.
    if (item.byExtensionId) {
      return { suggestion: null, matchMode: 'unmatched' };
    }

    const itemStartMs = parseStartTimeMs(item.startTime, now);
    this.purgeExpiredIntents(now);

    if (this.intents.size === 0) {
      return { suggestion: null, matchMode: 'unmatched' };
    }

    const referrerOrigin = extractOrigin(item.referrer);
    const targetUrl = String(item.finalUrl || item.url || '');
    const targetOrigin = extractOrigin(targetUrl);
    const isBlobOrData = /^(blob|data):/i.test(targetUrl);

    const matchingIntents = [];
    for (const intent of this.intents.values()) {
      const withinWindow =
        itemStartMs >= intent.createdAt - START_TIME_SKEW_MS &&
        itemStartMs <= intent.expiresAt;
      if (!withinWindow) {
        // eslint-disable-next-line no-continue
        continue;
      }

      let originMatches = false;
      if (referrerOrigin) {
        originMatches = intent.expectedOrigin === referrerOrigin;
      } else if (targetOrigin) {
        originMatches = intent.expectedOrigin === targetOrigin;
      } else if (isBlobOrData && intent.tabId !== null) {
        const currentTabOrigin = extractOrigin(activeTabOrigins[intent.tabId]);
        originMatches = currentTabOrigin === intent.expectedOrigin;
      }

      if (!originMatches) {
        // eslint-disable-next-line no-continue
        continue;
      }

      if (
        intent.expectedUrlPattern &&
        !targetUrl.includes(intent.expectedUrlPattern)
      ) {
        // eslint-disable-next-line no-continue
        continue;
      }

      matchingIntents.push(intent);
    }

    if (matchingIntents.length === 0) {
      return { suggestion: null, matchMode: 'unmatched' };
    }

    // Fail-closed: if multiple executions match ambiguously, do not route.
    if (matchingIntents.length > 1) {
      return {
        suggestion: null,
        matchMode: 'ambiguous-skipped',
        candidateExecutionIds: matchingIntents.map((i) => i.executionId),
      };
    }

    const matched = matchingIntents[0];
    this.intents.delete(matched.intentId);
    this.downloads.set(item.id, {
      executionId: matched.executionId,
      context: { ...matched.context },
      matchMode: 'click-intent',
      boundAt: now,
    });

    return {
      suggestion: buildSuggestionFromContext(matched.context, item),
      executionId: matched.executionId,
      workflowId: matched.context.workflowId || null,
      matchMode: 'click-intent',
      matchedIntentId: matched.intentId,
      context: matched.context,
    };
  }

  getSuggestion(item, options) {
    const resolved = this.resolveForDownload(item, options);
    return resolved.suggestion;
  }

  serialize() {
    return {
      contexts: Array.from(this.contexts.entries()),
      downloads: Array.from(this.downloads.entries()),
      intents: Array.from(this.intents.entries()),
      intentSeq: this.intentSeq,
    };
  }

  hydrate(snapshot) {
    this.contexts.clear();
    this.downloads.clear();
    this.intents.clear();

    if (!snapshot || typeof snapshot !== 'object') return;

    if (Array.isArray(snapshot.contexts)) {
      snapshot.contexts.forEach(([key, value]) => {
        if (key && value) this.contexts.set(key, value);
      });
    }
    if (Array.isArray(snapshot.downloads)) {
      snapshot.downloads.forEach(([key, value]) => {
        if (Number.isInteger(key) && value) this.downloads.set(key, value);
      });
    }
    if (Array.isArray(snapshot.intents)) {
      snapshot.intents.forEach(([key, value]) => {
        if (key && value) this.intents.set(key, value);
      });
    }
    if (Number.isInteger(snapshot.intentSeq)) {
      this.intentSeq = snapshot.intentSeq;
    }

    this.purgeExpiredIntents();
  }
}

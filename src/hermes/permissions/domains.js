import browser from 'webextension-polyfill';
import { parseJSON } from '@/utils/helper';

export const CONTENT_SCRIPT_ID = 'hermes-authorized-content-script';

const NON_MANUAL_TRIGGERS = new Set([
  'interval',
  'date',
  'specific-day',
  'cron-job',
  'visit-web',
  'on-startup',
  'keyboard-shortcut',
]);

const URL_BLOCK_LABELS = new Set([
  'new-tab',
  'link',
  'open-url',
  'webhook',
  'http-request',
]);

/**
 * Normalizes a URL, hostname, or origin pattern into a strict MV3 host match pattern
 * (`https://example.com/*` or `http://localhost/*`). Rejects wildcards and non-HTTP(S) schemes.
 */
export function toOriginPattern(input) {
  if (typeof input !== 'string') return null;

  let raw = input.trim();
  if (!raw) return null;
  if (raw === '<all_urls>' || raw.startsWith('*://')) return null;

  const withoutTrailingWildcard = raw.endsWith('/*') ? raw.slice(0, -2) : raw;
  if (
    withoutTrailingWildcard.includes('{{') ||
    withoutTrailingWildcard.includes('}}')
  ) {
    const schemeMatch = /^(https?:\/\/)([^/?#]+)/i.exec(
      withoutTrailingWildcard
    );
    if (!schemeMatch || schemeMatch[2].includes('{')) return null;
    raw = `${schemeMatch[1]}${schemeMatch[2]}`;
  } else {
    raw = withoutTrailingWildcard;
  }

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    raw = `https://${raw}`;
  }

  try {
    const parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    if (!parsed.hostname || parsed.hostname.includes('*')) return null;

    return `${parsed.protocol}//${parsed.hostname}/*`;
  } catch (error) {
    return null;
  }
}

function collectTriggerUrls(triggerData, urls) {
  if (!triggerData || typeof triggerData !== 'object') return;

  if (Array.isArray(triggerData.triggers)) {
    triggerData.triggers.forEach((item) => {
      collectTriggerUrls(item?.data || item, urls);
    });
    return;
  }

  if (
    triggerData.type === 'visit-web' &&
    !triggerData.isUrlRegex &&
    triggerData.url
  ) {
    urls.push(triggerData.url);
  }
}

/**
 * Extracts normalized HTTP(S) origin patterns statically referenced by a workflow.
 */
export function extractWorkflowOrigins(workflowOrDrawflow) {
  if (!workflowOrDrawflow) return [];

  const candidateUrls = [];

  if (Array.isArray(workflowOrDrawflow.hermesAllowedDomains)) {
    candidateUrls.push(...workflowOrDrawflow.hermesAllowedDomains);
  }
  if (Array.isArray(workflowOrDrawflow.settings?.allowedDomains)) {
    candidateUrls.push(...workflowOrDrawflow.settings.allowedDomains);
  }
  if (workflowOrDrawflow.trigger) {
    collectTriggerUrls(workflowOrDrawflow.trigger, candidateUrls);
  }

  const rawDrawflow = workflowOrDrawflow.drawflow ?? workflowOrDrawflow;
  const drawflow =
    typeof rawDrawflow === 'string' ? parseJSON(rawDrawflow, {}) : rawDrawflow;

  let blocks = [];
  if (Array.isArray(drawflow?.nodes)) {
    blocks = drawflow.nodes;
  } else if (drawflow?.drawflow?.Home?.data) {
    blocks = Object.values(drawflow.drawflow.Home.data);
  }

  blocks.forEach((block) => {
    const label = block?.label || block?.name;
    const data = block?.data || {};

    if (label === 'trigger') {
      collectTriggerUrls(data, candidateUrls);
    } else if (URL_BLOCK_LABELS.has(label) && data.url) {
      candidateUrls.push(data.url);
    }
  });

  const uniqueOrigins = new Set();
  candidateUrls.forEach((url) => {
    const pattern = toOriginPattern(url);
    if (pattern) uniqueOrigins.add(pattern);
  });

  return Array.from(uniqueOrigins).sort();
}

export function hasNonManualTrigger(triggerData) {
  if (!triggerData || typeof triggerData !== 'object') return false;

  if (Array.isArray(triggerData.triggers)) {
    return triggerData.triggers.some((item) =>
      NON_MANUAL_TRIGGERS.has(item?.type || item?.data?.type)
    );
  }

  return NON_MANUAL_TRIGGERS.has(triggerData.type);
}

export async function getAuthorizedOrigins() {
  if (!browser.permissions?.getAll) return [];

  const { origins = [] } = await browser.permissions.getAll();
  const normalized = new Set();

  origins.forEach((origin) => {
    const pattern = toOriginPattern(origin);
    if (pattern) normalized.add(pattern);
  });

  return Array.from(normalized).sort();
}

export async function getMissingOrigins(origins = []) {
  if (!browser.permissions?.contains) return [];

  const uniqueOrigins = Array.from(
    new Set(origins.map(toOriginPattern).filter(Boolean))
  );
  if (uniqueOrigins.length === 0) return [];

  const checks = await Promise.all(
    uniqueOrigins.map(async (origin) => {
      const granted = await browser.permissions.contains({ origins: [origin] });
      return granted ? null : origin;
    })
  );

  return checks.filter(Boolean);
}

export async function syncAuthorizedContentScripts() {
  if (!browser.scripting?.registerContentScripts) return [];

  const authorizedOrigins = await getAuthorizedOrigins();
  const existing = await browser.scripting.getRegisteredContentScripts({
    ids: [CONTENT_SCRIPT_ID],
  });

  if (authorizedOrigins.length === 0) {
    if (existing.length > 0) {
      await browser.scripting.unregisterContentScripts({
        ids: [CONTENT_SCRIPT_ID],
      });
    }
    return [];
  }

  const scriptConfig = {
    id: CONTENT_SCRIPT_ID,
    js: ['contentScript.bundle.js'],
    matches: authorizedOrigins,
    runAt: 'document_start',
    allFrames: true,
    persistAcrossSessions: true,
  };

  if (existing.length > 0) {
    await browser.scripting.updateContentScripts([scriptConfig]);
  } else {
    await browser.scripting.registerContentScripts([scriptConfig]);
  }

  return authorizedOrigins;
}

export async function requestOrigins(origins = []) {
  const missing = await getMissingOrigins(origins);
  if (missing.length === 0) return true;

  if (!browser.permissions?.request) return false;

  const granted = await browser.permissions.request({ origins: missing });
  if (granted) {
    try {
      await syncAuthorizedContentScripts();
    } catch (error) {
      console.error('Failed to sync content scripts:', error);
    }
  }

  return granted;
}

export async function removeOrigins(origins = []) {
  const normalized = Array.from(
    new Set(origins.map(toOriginPattern).filter(Boolean))
  );
  if (normalized.length === 0 || !browser.permissions?.remove) return false;

  const removed = await browser.permissions.remove({ origins: normalized });
  if (removed) {
    try {
      await syncAuthorizedContentScripts();
    } catch (error) {
      console.error('Failed to sync content scripts after removal:', error);
    }
  }

  return removed;
}

export async function isUrlAuthorized(url) {
  const origin = toOriginPattern(url);
  if (!origin) return false;
  if (!browser.permissions?.contains) return false;

  return browser.permissions.contains({ origins: [origin] });
}

/**
 * Ensures all statically referenced workflow origins are authorized.
 * When `requestIfMissing` is true, MUST be called from a UI user gesture.
 */
export async function ensureWorkflowOriginsAuthorized(
  workflow,
  { requestIfMissing = true } = {}
) {
  const origins = extractWorkflowOrigins(workflow);
  if (origins.length === 0) {
    return { granted: true, missing: [], origins: [] };
  }

  const missing = await getMissingOrigins(origins);
  if (missing.length === 0) {
    return { granted: true, missing: [], origins };
  }

  if (!requestIfMissing) {
    return { granted: false, missing, origins };
  }

  const granted = await requestOrigins(missing);
  return {
    granted,
    missing: granted ? [] : missing,
    origins,
  };
}

/**
 * Enforces origin authorization and active workflow execution before servicing
 * privileged background `fetch` / `fetch:text` requests.
 */
export async function assertAuthorizedFetchRequest(url, sender) {
  const targetOrigin = toOriginPattern(url);
  if (!targetOrigin) {
    throw new Error('Blocked fetch: invalid or non-HTTP(S) target URL');
  }

  const targetAllowed = await browser.permissions.contains({
    origins: [targetOrigin],
  });
  if (!targetAllowed) {
    throw new Error(`Blocked fetch: unauthorized domain (${targetOrigin})`);
  }

  if (sender?.tab) {
    const senderOrigin = toOriginPattern(sender.tab.url);
    const senderAllowed = senderOrigin
      ? await browser.permissions.contains({ origins: [senderOrigin] })
      : false;
    if (!senderAllowed) {
      throw new Error('Blocked fetch: sender tab domain is not authorized');
    }

    const { workflowStates } = await browser.storage.local.get(
      'workflowStates'
    );
    const statesList = Array.isArray(workflowStates)
      ? workflowStates
      : Object.values(workflowStates || {});
    const hasActiveWorkflowOnTab = statesList.some(
      (item) =>
        !item?.isDestroyed &&
        Array.isArray(item?.state?.tabIds) &&
        item.state.tabIds.includes(sender.tab.id)
    );

    if (!hasActiveWorkflowOnTab) {
      throw new Error('Blocked fetch: no active workflow on sender tab');
    }
  }
}

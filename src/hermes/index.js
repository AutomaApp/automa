import browser from 'webextension-polyfill';
import { syncAuthorizedContentScripts } from './permissions/domains';
import {
  hydrateHermesDownloadRouter,
  registerHermesDownloadMessages,
} from './downloads/runtimeRouter';

let permissionsListenersRegistered = false;

function registerPermissionSyncListeners() {
  if (permissionsListenersRegistered) return;
  permissionsListenersRegistered = true;

  const resync = () => {
    syncAuthorizedContentScripts().catch((error) => {
      console.error(
        '[HERMES] Failed to sync authorized content scripts:',
        error
      );
    });
  };

  if (browser.permissions?.onAdded) {
    browser.permissions.onAdded.addListener(resync);
  }
  if (browser.permissions?.onRemoved) {
    browser.permissions.onRemoved.addListener(resync);
  }
}

/**
 * HERMES runtime lifecycle hook.
 * Invoked by extension entrypoints with `(context, message)` where
 * `context` is `'app'`, `'background'`, or `'content'`.
 */
export default function initHermes(context, message) {
  if (context === 'background') {
    registerPermissionSyncListeners();
    syncAuthorizedContentScripts().catch((error) => {
      console.error('[HERMES] Initial content script sync failed:', error);
    });
    hydrateHermesDownloadRouter().catch((error) => {
      console.error('[HERMES] Download router hydration failed:', error);
    });
    registerHermesDownloadMessages(message);

    if (message?.on) {
      message.on('hermes:sync-content-scripts', () =>
        syncAuthorizedContentScripts()
      );
    }
  }
}

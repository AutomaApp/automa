import browser from 'webextension-polyfill';
import { nanoid } from 'nanoid';
import WorkflowLogger from '@/workflowEngine/WorkflowLogger';
import { ensureWorkflowOriginsAuthorized } from './domains';

const logger = new WorkflowLogger();

/**
 * Validates host permissions before background-initiated runs (scheduled alarms,
 * visit-web, or on-startup) where Chrome prohibits `permissions.request()`.
 * When origins are missing, logs a local error and notifies the user.
 */
export async function preflightBackgroundWorkflow(workflow) {
  if (!workflow) return true;

  const { granted, missing } = await ensureWorkflowOriginsAuthorized(workflow, {
    requestIfMissing: false,
  });
  if (granted) return true;

  const now = Date.now();
  const logId = nanoid();
  const message = `missing-host-permission: authorize ${missing.join(
    ', '
  )} in Settings -> Authorized Domains`;

  try {
    await logger.add({
      detail: {
        id: logId,
        name: workflow.name || 'Workflow',
        workflowId: workflow.id,
        teamId: workflow.teamId,
        status: 'error',
        message,
        saveLog: true,
        startedAt: now,
        endedAt: now,
      },
      history: {
        logId,
        data: [],
      },
      ctxData: {
        logId,
        data: { ctxData: {}, dataSnapshot: {} },
      },
      data: {
        logId,
        data: { table: [], variables: {} },
      },
    });
  } catch (error) {
    console.error('[HERMES] Failed to write permission preflight log:', error);
  }

  try {
    const actionApi = browser.action || browser.browserAction;
    if (actionApi?.setBadgeBackgroundColor && actionApi?.setBadgeText) {
      await actionApi.setBadgeBackgroundColor({ color: '#ef4444' });
      await actionApi.setBadgeText({ text: '!' });
    }
  } catch (error) {
    console.error('[HERMES] Failed to update action badge:', error);
  }

  try {
    const hasNotificationPerm = await browser.permissions?.contains?.({
      permissions: ['notifications'],
    });
    if (hasNotificationPerm && browser.notifications?.create) {
      await browser.notifications.create(`logs:${logId}`, {
        type: 'basic',
        iconUrl: browser.runtime.getURL('icon-128.png'),
        title: 'Domain permission required',
        message: `Authorize ${missing.join(', ')} to run "${
          workflow.name || 'Workflow'
        }".`,
      });
    }
  } catch (error) {
    console.error('[HERMES] Failed to create permission notification:', error);
  }

  return false;
}

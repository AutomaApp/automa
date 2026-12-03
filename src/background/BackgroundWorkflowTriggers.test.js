import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = {};

vi.mock('webextension-polyfill', () => {
  const pick = (keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.map((key) => [key, storage[key]]));
  };

  return {
    default: {
      storage: {
        local: {
          get: async (keys) => structuredClone(pick(keys)),
          set: async (items) => {
            Object.assign(storage, structuredClone(items));
          },
        },
      },
      alarms: {
        getAll: async () => [],
        clear: async () => true,
      },
      contextMenus: {
        create: (_options, callback) => callback?.(),
        remove: async () => {},
      },
      runtime: {
        getURL: (url) => url,
        lastError: null,
      },
    },
  };
});

const { default: BackgroundWorkflowTriggers } = await import(
  './BackgroundWorkflowTriggers'
);
const { default: BackgroundWorkflowUtils } = await import(
  './BackgroundWorkflowUtils'
);

const hostedWorkflow = {
  hostId: 'abc123',
  name: 'Hosted workflow',
  drawflow: {
    nodes: [
      {
        label: 'trigger',
        data: {
          triggers: [
            {
              id: 'trigger-1',
              type: 'visit-web',
              data: { url: 'https://example.com/*', isUrlRegex: false },
            },
          ],
        },
      },
    ],
  },
};

describe('BackgroundWorkflowTriggers.reRegisterTriggers', () => {
  beforeEach(() => {
    Object.keys(storage).forEach((key) => delete storage[key]);
    vi.restoreAllMocks();
  });

  const visitWebEntry = (id) => ({
    id,
    url: 'https://example.com/*',
    isRegex: false,
    supportSPA: false,
  });

  async function restartAndVisitMatchingUrl() {
    const executeWorkflow = vi
      .spyOn(BackgroundWorkflowUtils.instance, 'executeWorkflow')
      .mockImplementation(() => {});

    // Runs on browser startup and on extension update
    await BackgroundWorkflowTriggers.reRegisterTriggers(true);
    await BackgroundWorkflowTriggers.visitWebTriggers(
      1,
      'https://example.com/page'
    );

    return executeWorkflow;
  }

  it('keeps visit-web triggers of hosted workflows working', async () => {
    Object.assign(storage, {
      workflows: {},
      workflowHosts: { abc123: hostedWorkflow },
      // What syncing a hosted workflow registers
      visitWebTriggers: [visitWebEntry('trigger:abc123:trigger-1')],
    });

    const executeWorkflow = await restartAndVisitMatchingUrl();

    expect(executeWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ hostId: 'abc123' }),
      { tabId: 1 }
    );
  });

  it('is not blocked by entries left over from registering with an undefined id', async () => {
    Object.assign(storage, {
      workflows: {},
      workflowHosts: { abc123: hostedWorkflow },
      visitWebTriggers: [
        visitWebEntry('trigger:undefined:trigger-1'),
        visitWebEntry('trigger:abc123:trigger-1'),
      ],
    });

    const executeWorkflow = await restartAndVisitMatchingUrl();

    expect(executeWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ hostId: 'abc123' }),
      { tabId: 1 }
    );
  });
});

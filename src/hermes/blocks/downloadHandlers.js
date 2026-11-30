import upstreamSaveAssets from '@/workflowEngine/blocksHandler/handlerSaveAssets';
import { MessageListener } from '@/utils/message';
import { buildDownloadPath, composeFilename } from '../downloads/pathSanitizer';

function getExecutionKey(worker) {
  const engineId = worker?.engine?.id || 'default';
  const workerId = worker?.id || 'main';
  return `${engineId}:${workerId}`;
}

function trySafeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch (error) {
    return value;
  }
}

function extractFilenameFromUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return '';
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    const leaf = parsed.pathname.split('/').pop() || '';
    const decoded = trySafeDecode(leaf).trim();
    // Only trust URL path leaf when it clearly carries a file extension;
    // otherwise let Chrome resolve Content-Disposition or require an explicit name.
    return /\.[0-9a-z]{1,16}$/i.test(decoded) ? decoded : '';
  } catch (error) {
    return '';
  }
}

async function notifyBackground(channel, payload) {
  try {
    if (typeof MessageListener?.sendMessage === 'function') {
      await MessageListener.sendMessage(channel, payload, 'background');
    }
  } catch (error) {
    // Allow isolated unit tests without an active extension runtime.
  }
}

export async function downloadContext({ id, data }) {
  const executionId = getExecutionKey(this);

  if (data.action === 'clear') {
    delete this.hermesDownloadContext;
    if (this.engine?.hermesDownloadContext) {
      delete this.engine.hermesDownloadContext;
    }
    await notifyBackground('hermes:download-context:clear', { executionId });
  } else {
    const baseFolder = String(data.baseFolder ?? '').trim();
    const groupFolder = String(data.groupFolder ?? '').trim();
    if (!baseFolder && !groupFolder) {
      throw new Error(
        'Informe ao menos o sistema ou a embarcação/grupo para a pasta de downloads HERMES.'
      );
    }

    const context = {
      baseFolder,
      groupFolder,
      filenamePrefix: String(data.filenamePrefix ?? ''),
      conflictAction:
        data.conflictAction === 'overwrite' ? 'overwrite' : 'uniquify',
      workflowId: this.engine?.workflow?.id || null,
    };

    this.hermesDownloadContext = context;
    await notifyBackground('hermes:download-context:set', {
      executionId,
      context,
    });
  }

  return { data: '', nextBlockId: this.getBlockConnections(id) };
}

export async function saveAssets(block, options) {
  const context =
    this.hermesDownloadContext || this.engine?.hermesDownloadContext;
  if (!context) return upstreamSaveAssets.call(this, block, options);

  const executionId = getExecutionKey(this);
  let filename = String(block.data?.filename ?? '').trim();

  if (!filename && block.data?.type === 'url') {
    filename = extractFilenameFromUrl(block.data.url);
  }

  if (!filename) {
    throw new Error('Informe um nome de arquivo para o download HERMES.');
  }

  if (
    block.data?.type === 'element' &&
    context.conflictAction === 'overwrite'
  ) {
    throw new Error('Para downloads de elementos, selecione criar nome único.');
  }

  const composedName = composeFilename(
    context.filenamePrefix,
    filename,
    'download'
  );
  const filenamePath = buildDownloadPath(
    context.baseFolder,
    context.groupFolder,
    composedName
  );

  const result = await upstreamSaveAssets.call(
    this,
    {
      ...block,
      data: {
        ...block.data,
        filename: encodeURIComponent(filenamePath),
        onConflict: context.conflictAction,
      },
    },
    options
  );

  const downloadIds = result?.data?.downloadIds;
  const sources = Array.isArray(result?.data?.sources)
    ? result.data.sources
    : [];
  if (Array.isArray(downloadIds)) {
    await Promise.all(
      downloadIds.map((downloadId, idx) => {
        if (!Number.isInteger(downloadId)) return Promise.resolve();
        return notifyBackground('hermes:download:bind', {
          executionId,
          downloadId,
          meta: {
            matchMode: 'explicit-id',
            suggestedPath: filenamePath,
            sourceUrl: sources[idx] || block.data?.url || '',
          },
        });
      })
    );
  }

  return result;
}

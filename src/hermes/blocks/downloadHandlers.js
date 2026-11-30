import upstreamSaveAssets from '@/workflowEngine/blocksHandler/handlerSaveAssets';
import { buildDownloadPath, sanitizeSegment } from '../downloads/pathSanitizer';

export function downloadContext({ id, data }) {
  if (data.action === 'clear') {
    delete this.engine.hermesDownloadContext;
  } else {
    this.engine.hermesDownloadContext = {
      baseFolder: data.baseFolder,
      groupFolder: data.groupFolder,
      filenamePrefix: data.filenamePrefix,
      conflictAction:
        data.conflictAction === 'overwrite' ? 'overwrite' : 'uniquify',
    };
  }
  return { data: '', nextBlockId: this.getBlockConnections(id) };
}

export async function saveAssets(block, options) {
  const context = this.engine.hermesDownloadContext;
  if (!context) return upstreamSaveAssets.call(this, block, options);

  let { filename } = block.data;
  if (!filename && block.data.type === 'url') {
    try {
      filename = decodeURIComponent(
        new URL(block.data.url).pathname.split('/').pop()
      );
    } catch (error) {
      throw new Error('Informe um nome de arquivo para o download HERMES.');
    }
  }
  if (!filename)
    throw new Error('Informe um nome de arquivo para o download HERMES.');
  if (block.data.type === 'element' && context.conflictAction === 'overwrite') {
    throw new Error('Para downloads de elementos, selecione criar nome único.');
  }
  const prefix = context.filenamePrefix
    ? sanitizeSegment(context.filenamePrefix)
    : '';
  const filenamePath = buildDownloadPath(
    context.baseFolder,
    context.groupFolder,
    `${prefix}${filename}`
  );
  return upstreamSaveAssets.call(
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
}

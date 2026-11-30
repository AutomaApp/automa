import { buildDownloadPath, sanitizeSegment } from './pathSanitizer';

/** Contexts are bound to explicit download IDs to avoid routing unrelated downloads. */
export default class VesselDownloadRouter {
  constructor() {
    this.contexts = new Map();
    this.downloads = new Map();
  }

  setContext(executionId, context) {
    if (!executionId) throw new Error('Execution ID is required');
    if (
      !context ||
      !['uniquify', 'overwrite'].includes(context.conflictAction)
    ) {
      throw new Error('Invalid download context');
    }
    this.contexts.set(executionId, { ...context });
  }

  clearContext(executionId) {
    this.contexts.delete(executionId);
  }

  bindDownload(executionId, downloadId) {
    const context = this.contexts.get(executionId);
    if (!context) throw new Error('Download context not found');
    if (!Number.isInteger(downloadId) || downloadId < 0) {
      throw new Error('Invalid download ID');
    }
    if (this.downloads.has(downloadId))
      throw new Error('Download already bound');
    this.downloads.set(downloadId, { executionId, context: { ...context } });
  }

  getSuggestion(item) {
    const entry = this.downloads.get(item.id);
    if (!entry) return null;
    const { context } = entry;
    const filename = String(item.filename || '')
      .split(/[\\/]/)
      .pop();
    const prefix = context.filenamePrefix
      ? sanitizeSegment(context.filenamePrefix)
      : '';
    return {
      filename: buildDownloadPath(
        context.baseFolder,
        context.groupFolder,
        `${prefix}${filename}`
      ),
      conflictAction: context.conflictAction,
    };
  }
}

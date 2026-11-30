export const DOWNLOAD_AUDIT_STORAGE_KEY = 'hermes-download-audit';
const DEFAULT_MAX_ENTRIES = 500;

export default class DownloadAuditLog {
  constructor(storageArea, maxEntries = DEFAULT_MAX_ENTRIES) {
    this.storageArea = storageArea;
    this.maxEntries = maxEntries;
  }

  async getEntries() {
    if (!this.storageArea?.get) return [];
    const data = await this.storageArea.get(DOWNLOAD_AUDIT_STORAGE_KEY);
    const list = data?.[DOWNLOAD_AUDIT_STORAGE_KEY];
    return Array.isArray(list) ? list : [];
  }

  async saveEntries(entries) {
    if (!this.storageArea?.set) return;
    const trimmed = entries.slice(-this.maxEntries);
    await this.storageArea.set({ [DOWNLOAD_AUDIT_STORAGE_KEY]: trimmed });
  }

  async recordStart(entry) {
    const entries = await this.getEntries();
    const record = {
      downloadId: entry.downloadId ?? null,
      executionId: entry.executionId || null,
      workflowId: entry.workflowId || null,
      matchMode: entry.matchMode || 'explicit-id',
      sourceUrl: entry.sourceUrl || '',
      referrer: entry.referrer || '',
      mime: entry.mime || '',
      suggestedPath: entry.suggestedPath || null,
      finalPath: entry.finalPath || null,
      conflictAction: entry.conflictAction || null,
      state: entry.state || 'in_progress',
      error: entry.error || null,
      startedAt: entry.startedAt || new Date().toISOString(),
      endedAt: entry.endedAt || null,
    };

    const existingIndex =
      record.downloadId !== null
        ? entries.findIndex((item) => item.downloadId === record.downloadId)
        : -1;
    if (existingIndex >= 0) {
      const prev = entries[existingIndex];
      const isTerminal =
        prev.state === 'complete' || prev.state === 'interrupted';
      entries[existingIndex] = {
        ...prev,
        ...record,
        sourceUrl: record.sourceUrl || prev.sourceUrl,
        referrer: record.referrer || prev.referrer,
        mime: record.mime || prev.mime,
        suggestedPath: record.suggestedPath || prev.suggestedPath,
        finalPath: prev.finalPath || record.finalPath,
        state: isTerminal ? prev.state : record.state,
        endedAt: prev.endedAt || record.endedAt,
      };
    } else {
      entries.push(record);
    }

    await this.saveEntries(entries);
    return entries[existingIndex >= 0 ? existingIndex : entries.length - 1];
  }

  async recordUpdate(downloadId, patch = {}) {
    if (!Number.isInteger(downloadId)) return null;
    const entries = await this.getEntries();
    const index = entries.findIndex((item) => item.downloadId === downloadId);
    if (index === -1) return null;

    const updated = {
      ...entries[index],
      ...patch,
    };
    entries[index] = updated;
    await this.saveEntries(entries);
    return updated;
  }

  async clearEntries() {
    await this.saveEntries([]);
  }
}

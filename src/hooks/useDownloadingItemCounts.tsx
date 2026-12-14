import { useDownloadStore } from '../stores/download';

export function useDownloadingItemCounts() {
  return useDownloadStore(
    (s) =>
      s.downloadTasks.filter((t) =>
        ['active', 'waiting', 'paused', 'converting'].includes(t.status),
      ).length + s.creationTasks.length,
  );
}

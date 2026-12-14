import { useEffect } from 'react';
import { useResolvedProxyUrl } from '../useResolvedProxyUrl';
import { aria2 } from '../../utils/aria2';
import { useDownloadStore } from '../../stores/download';

/**
 * Aria 和 Store 双向绑定
 */
export function useAriaBinding() {
  /**
   * 代理地址同步
   */
  const proxyUrl = useResolvedProxyUrl();
  useEffect(() => {
    void aria2.updateProxy(proxyUrl).catch(() => {
      log.warn('无法同步下载引擎的代理设置');
    });
  }, [proxyUrl]);

  /**
   * 任务状态事件同步
   */
  const { syncDownloadTaskStatus } = useDownloadStore((state) => ({
    syncDownloadTaskStatus: state.syncDownloadTaskStatus,
  }));
  useEffect(() => {
    async function onAria2StatusChanged(gid: string) {
      try {
        await syncDownloadTaskStatus(gid);
      } catch (error) {
        log.warn('无法同步下载状态', gid, error);
      }
    }

    const unsubscribe = [
      aria2.onDownloadComplete,
      aria2.onDownloadError,
      aria2.onDownloadPause,
      aria2.onDownloadStart,
      aria2.onDownloadStop,
    ].map((event) => event.listen(onAria2StatusChanged));
    return () => unsubscribe.forEach((removeListener) => removeListener());
  }, [syncDownloadTaskStatus]);
}

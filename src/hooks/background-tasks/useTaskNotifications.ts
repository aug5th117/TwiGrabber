import * as notification from '@tauri-apps/plugin-notification';
import { useUpdateEffect } from 'ahooks';
import { notification as antNotification } from 'antd';
import { translateNow } from '../../i18n';
import { useDownloadingItemCounts } from '../useDownloadingItemCounts';

export function useTaskNotifications() {
  const inQueueTasksCount = useDownloadingItemCounts();
  useUpdateEffect(() => {
    if (inQueueTasksCount === 0) {
      const msg = translateNow('任务下载完成');
      antNotification.success({
        message: msg,
      });
      notification.sendNotification({
        title: msg,
      });
    }
  }, [inQueueTasksCount]);
}

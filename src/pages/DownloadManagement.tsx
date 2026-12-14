import { useTranslation } from '../i18n';
/* eslint-disable react/prop-types */
import React, { useCallback } from 'react';
import { Tabs } from '../components/download-management/Tabs';
import { DownloadTask } from '../interfaces/DownloadTask';
import { useDownloadStore } from '../stores/download';
import { AriaStatus } from '../utils/aria2';

const activeStatuses: readonly DownloadTask['status'][] = [
  AriaStatus.Active,
  AriaStatus.Paused,
  AriaStatus.Waiting,
  'converting',
];

export const DownloadManagement: React.FC = () => {
  const t = useTranslation();

  const setAutoSyncIds = useDownloadStore((state) => state.setAutoSyncTaskIds);
  const syncVisibleDownloads = useCallback(
    (tasks: DownloadTask[]) => setAutoSyncIds(tasks.map((task) => task.gid)),
    [setAutoSyncIds],
  );

  return (
    <Tabs
      tabs={[
        {
          id: 'downloading',
          name: t('下载中'),
          list: {
            filter: (task) => activeStatuses.includes(task.status),
            sort: (left, right) =>
              activeStatuses.indexOf(left.status) -
              activeStatuses.indexOf(right.status),
            batchActions: ['pauseAll', 'unpauseAll', 'deleteAll'],
            onInScreenTasksChanged: syncVisibleDownloads,
            emptyText: t('暂无下载任务'),
          },
        },
        {
          id: 'errors',
          name: t('错误'),
          list: {
            filter: (task) => task.status === AriaStatus.Error,
            batchActions: ['redownloadAll', 'deleteAll'],
            emptyText: t('暂无失败任务'),
          },
        },
      ]}
    />
  );
};

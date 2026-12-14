import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import * as dialog from '@tauri-apps/plugin-dialog';
import { InboxOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import * as R from 'ramda';
import React, { useCallback, useMemo, useRef } from 'react';
import { FixedSizeList } from 'react-window';
import { DownloadTask } from '../../interfaces/DownloadTask';
import { useDownloadStore } from '../../stores/download';
import { CreationTasks } from './CreationTasks';
import { DownloadListItem } from './DownloadListItem';
import { useSize } from 'ahooks';

export interface DownloadListProps {
  statusPicker: React.ReactNode;
  filter: (task: DownloadTask) => boolean;
  sort?: (taskA: DownloadTask, taskB: DownloadTask) => number;
  onInScreenTasksChanged?: (tasks: DownloadTask[]) => void;
  batchActions?: ('pauseAll' | 'unpauseAll' | 'deleteAll' | 'redownloadAll')[];
  emptyText: string;
}
const ITEM_CLIENT_HEIGHT = 144;
const ITEM_GAP = 12;

export const DownloadList: React.FC<DownloadListProps> = ({
  statusPicker,
  filter,
  sort,
  onInScreenTasksChanged,
  batchActions,
  emptyText,
}) => {
  const t = useTranslation();

  const {
    downloadTasks,
    pauseAllDownloadTask,
    unpauseAllDownloadTask,
    batchRemoveDownloadTasks,
    batchRedownloadTask,
  } = useDownloadStore((s) => ({
    downloadTasks: s.downloadTasks,
    pauseAllDownloadTask: s.pauseAllDownloadTask,
    unpauseAllDownloadTask: s.unpauseAllDownloadTask,
    batchRemoveDownloadTasks: s.batchRemoveDownloadTasks,
    batchRedownloadTask: s.batchRedownloadTask,
  }));
  const listRef = useRef<HTMLDivElement>(null);
  const listSize = useSize(listRef);

  const filterTasks = useCallback(
    R.pipe<[DownloadTask[]], DownloadTask[], DownloadTask[]>(
      R.filter(filter),
      sort ? R.sort(sort) : R.identity,
    ),
    [sort, filter],
  );

  const tasks = useMemo(() => {
    return filterTasks(downloadTasks);
  }, [downloadTasks, filterTasks]);

  const pauseAll = async () => {
    await pauseAllDownloadTask();
  };

  const unpauseAll = async () => {
    await unpauseAllDownloadTask();
  };

  const deleteAll = async () => {
    if (
      await dialog.confirm(
        t('确认要删除所有任务？\n已下载的文件不会被删除。'),
        {
          okLabel: t('确认'),
          cancelLabel: t('取消'),
          title: t('警告'),
        },
      )
    ) {
      const tasks = filterTasks(useDownloadStore.getState().downloadTasks);
      await batchRemoveDownloadTasks(tasks.map((t) => t.gid));
    }
  };

  const redownloadAll = async () => {
    if (
      await dialog.confirm(t('确认要重新下载全部任务？'), {
        okLabel: t('确认'),
        cancelLabel: t('取消'),
        title: t('警告'),
      })
    ) {
      const tasks = filterTasks(useDownloadStore.getState().downloadTasks);
      await batchRedownloadTask(tasks.map((t) => t.gid));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
        {statusPicker}
        <ul aria-label={t('批量操作')} className="flex flex-wrap gap-2">
          {batchActions?.includes('unpauseAll') && (
            <li>
              <Button onClick={unpauseAll} disabled={tasks.length === 0}>
                {t('全部开始')}
              </Button>
            </li>
          )}
          {batchActions?.includes('pauseAll') && (
            <li>
              <Button onClick={pauseAll} disabled={tasks.length === 0}>
                {t('全部暂停')}
              </Button>
            </li>
          )}
          {batchActions?.includes('redownloadAll') && (
            <li>
              <Button onClick={redownloadAll} disabled={tasks.length === 0}>
                {t('全部重下')}
              </Button>
            </li>
          )}
          {batchActions?.includes('deleteAll') && (
            <li>
              <Button onClick={deleteAll} disabled={tasks.length === 0} danger>
                {t('全部删除')}
              </Button>
            </li>
          )}
        </ul>
      </div>
      <CreationTasks />
      {tasks.length > 0 ? (
        <div
          role="list"
          className="min-h-0 flex-1 overflow-hidden"
          ref={listRef}
        >
          <FixedSizeList
            key={emptyText}
            height={listSize?.height ?? 0}
            itemCount={tasks.length}
            itemSize={ITEM_CLIENT_HEIGHT + ITEM_GAP}
            width="100%"
            itemData={tasks}
            itemKey={(index, data) => data[index].gid}
            onItemsRendered={({ visibleStartIndex, visibleStopIndex }) => {
              onInScreenTasksChanged?.(
                tasks.slice(visibleStartIndex, visibleStopIndex + 1),
              );
            }}
          >
            {({ index, style, data }) => (
              <div className="px-4 pt-3" style={style}>
                <DownloadListItem
                  itemClientHeight={ITEM_CLIENT_HEIGHT}
                  task={data[index]}
                />
              </div>
            )}
          </FixedSizeList>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center px-4 pb-10">
          <p
            role="status"
            className="flex flex-col items-center gap-3 text-sm text-neutral-600"
          >
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-neutral-100 text-lg text-neutral-700">
              <InboxOutlined aria-hidden />
            </span>
            {emptyText}
          </p>
        </div>
      )}
    </div>
  );
};

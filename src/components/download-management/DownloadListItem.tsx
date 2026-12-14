import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import {
  CaretRightFilled,
  DeleteFilled,
  DownloadOutlined,
  PauseOutlined,
} from '@ant-design/icons';
import * as dialog from '@tauri-apps/plugin-dialog';
import { App, Avatar, Progress } from 'antd';
import * as R from 'ramda';
import React from 'react';
import { DownloadTask } from '../../interfaces/DownloadTask';
import { useDownloadStore } from '../../stores/download';
import { buildPostUrl, buildUserUrl } from '../../twitter/url';
import { StatusText } from './StatusText';
import { TaskAction, TaskActions } from './TaskActions';

export interface DownloadListItemProps {
  task: DownloadTask;
  itemClientHeight: number;
}

export const DownloadListItem: React.FC<DownloadListItemProps> = ({
  task,
  itemClientHeight,
}) => {
  const t = useTranslation();

  const { message } = App.useApp();
  const {
    removeDownloadTask,
    pauseDownloadTask,
    unpauseDownloadTask,
    redownloadTask,
  } = useDownloadStore((s) => ({
    removeDownloadTask: s.removeDownloadTask,
    pauseDownloadTask: s.pauseDownloadTask,
    unpauseDownloadTask: s.unpauseDownloadTask,
    redownloadTask: s.redownloadTask,
  }));
  const actionRedownload: TaskAction = {
    name: t('重新下载'),
    onClick: async () => {
      try {
        await redownloadTask(task.gid);
        message.success(t('已开始重新下载该任务'));
      } catch (err) {
        log.error(err);
        dialog.message(t('无法重新下载文件'), {
          kind: 'error',
        });
      }
    },
    icon: <DownloadOutlined />,
    primary: false,
  };

  const actionPause: TaskAction = {
    name: t('暂停'),
    onClick: async () => {
      await pauseDownloadTask(task.gid);
    },
    icon: <PauseOutlined />,
    primary: true,
  };

  const actionUnpause: TaskAction = {
    name: t('继续'),
    onClick: async () => {
      await unpauseDownloadTask(task.gid);
    },
    icon: <CaretRightFilled />,
    primary: true,
  };

  const actionDelete: TaskAction = {
    name: t('删除'),
    onClick: async () => {
      if (
        await dialog.confirm(t('确认删除该任务？\n已下载的文件不会被删除。'), {
          okLabel: t('删除'),
          cancelLabel: t('取消'),
          kind: 'warning',
          title: t('删除任务'),
        })
      ) {
        await removeDownloadTask(task.gid);
      }
    },
    icon: <DeleteFilled />,
    danger: true,
  };

  return (
    <div
      role="listitem"
      className="flex overflow-hidden rounded-lg border border-neutral-200 bg-white"
    >
      <a
        href={
          task.post.user?.screenName && task.post.id
            ? buildPostUrl(task.post.user.screenName, task.post.id)
            : 'javascript:void(0);'
        }
        target="_blank"
        rel="noreferrer"
        className="shrink-0 overflow-hidden"
        style={{
          width: itemClientHeight,
          height: itemClientHeight,
        }}
        title={t('打开推文页')}
      >
        <img
          src={`${task.media.url}?format=jpg&name=thumb`}
          alt=""
          loading="lazy"
          className="w-full h-full object-cover transition-transform transform hover:scale-105"
        />
      </a>
      <div className="min-w-0 flex-1 overflow-hidden px-4 py-2">
        <p
          title={task.fileName}
          className="mb-1 truncate text-sm font-semibold"
        >
          {task.fileName}
        </p>
        <a
          href={
            task.post.user?.screenName
              ? buildUserUrl(task.post.user?.screenName)
              : 'javascript:void(0);'
          }
          title={t(
            '跳转到 {1} 的主页',
            task.post.user?.name || task.post.user?.screenName || t('未知用户'),
          )}
          target="_blank"
          rel="noreferrer"
          className="text-xs flex items-center space-x-1 w-fit text-ant-color-text-secondary bg-gray-100 p-1 rounded-full pr-2 overflow-hidden"
        >
          <Avatar src={task.post.user?.avatar} size={20} />
          <span>{task.post.user?.name || t('未知用户')}</span>
          {task.post.user?.screenName && (
            <span>@{task.post.user.screenName}</span>
          )}
        </a>
        <div className="mt-2">
          <TaskActions
            actions={R.cond([
              [R.equals('active'), R.always([actionPause, actionDelete])],
              [R.equals('paused'), R.always([actionUnpause, actionDelete])],
              [R.equals('error'), R.always([actionRedownload, actionDelete])],
              [R.T, R.always([])],
            ])(task.status)}
          />
        </div>
        <div className="mt-0">
          <Progress
            percent={Math.round((task.completeSize / task.totalSize) * 100)}
            className="mb-0 mr-0"
          />
        </div>
        <div>
          <StatusText task={task} />
        </div>
      </div>
    </div>
  );
};

import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import React from 'react';
import { useDownloadStore } from '../../stores/download';
import { Avatar, Button, Tooltip } from 'antd';
import { buildUserUrl } from '../../twitter/url';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { scanSourceLabels } from '../../constants/scan-sources';

export const CreationTasks: React.FC = () => {
  const t = useTranslation();

  const { creationTasks, removeCreationTask } = useDownloadStore((s) => ({
    creationTasks: s.creationTasks,
    removeCreationTask: s.removeCreationTask,
  }));

  if (creationTasks.length === 0) return null;

  return (
    <section className="mx-4 mb-3 shrink-0 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
      <h2 className="text-sm font-medium">
        {t('共 {1} 个任务创建中', creationTasks.length)}
      </h2>
      <ul className="mt-2 max-h-28 space-y-3 overflow-y-auto text-sm">
        {creationTasks.map((task) => (
          <li className="flex items-center justify-between" key={task.id}>
            {task.origin.source === 'author' ? (
              <a
                href={
                  task.origin.user.screenName
                    ? buildUserUrl(task.origin.user.screenName)
                    : undefined
                }
                target="_blank"
                rel="noreferrer"
                className="flex items-center space-x-1 overflow-hidden pr-4"
              >
                <Avatar
                  size={20}
                  src={task.origin.user.avatar}
                  className="shrink-0"
                />
                <span className="whitespace-nowrap overflow-hidden text-ellipsis">
                  {`${task.origin.user.name || t('未知用户')} ${task.origin.user.screenName ? `@${task.origin.user.screenName}` : ''}`}
                </span>
              </a>
            ) : (
              <span className="font-medium">
                {t(
                  '{1} · {2} 个',
                  scanSourceLabels[task.origin.source],
                  task.items.length,
                )}
              </span>
            )}
            <div className="flex items-center space-x-2 shrink-0">
              <span className="space-x-2">
                <span>{t('已发送：{1}', task.completeCount)}</span>
                {task.skipCount > 0 && (
                  <span>
                    {t('已跳过')}
                    <Tooltip
                      title={t(
                        '启用跳过相同文件时，已有同名文件的项目会跳过。',
                      )}
                    >
                      <QuestionCircleOutlined className="ml-1 text-ant-color-primary" />
                    </Tooltip>
                    ：{task.skipCount}
                  </span>
                )}
              </span>
              <Button
                onClick={async () => {
                  removeCreationTask(task.id);
                }}
                size="small"
                danger
              >
                {t('取消')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

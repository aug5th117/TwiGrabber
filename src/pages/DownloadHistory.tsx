import { localizeDiagnostic, Translate, useTranslation } from '../i18n';
import {
  DeleteOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useRequest } from 'ahooks';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Empty,
  Modal,
  Spin,
  Tag,
} from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { scanSourceLabels } from '../constants/scan-sources';
import MediaType from '../enums/MediaType';
import {
  HistoryFileResult,
  HistoryTaskSummary,
  deleteDownloadHistory,
  listDownloadHistory,
  listDownloadHistoryFiles,
} from '../ipc/download-history';
import { showInFolder } from '../utils/shell';

const taskPageSize = 20;
const filePageSize = 30;
const mediaLabels = {
  [MediaType.Photo]: '图片',
  [MediaType.Video]: '视频',
  [MediaType.Gif]: '动图',
};
const taskStatuses = {
  running: { label: '进行中', color: 'processing' },
  completed: { label: '已完成', color: 'success' },
  partial: { label: '部分完成', color: 'warning' },
  failed: { label: '失败', color: 'error' },
  cancelled: { label: '已取消', color: 'default' },
  interrupted: { label: '已中断', color: 'warning' },
};
const fileStatuses = {
  pending: { label: '等待结果', color: 'processing' },
  saved: { label: '已保存', color: 'success' },
  failed: taskStatuses.failed,
  skipped: { label: '已跳过', color: 'default' },
  cancelled: taskStatuses.cancelled,
  interrupted: taskStatuses.interrupted,
};

const sizeUnits = ['B', 'KB', 'MB', 'GB', 'TB'];
const sizeFormatter = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 2,
});

function FileSize({ bytes }: { bytes: number }) {
  const t = useTranslation();

  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < sizeUnits.length - 1) {
    value /= 1000;
    unit++;
  }
  return (
    <span title={t('{1} 字节', bytes)}>
      {sizeFormatter.format(value)} {sizeUnits[unit]}
    </span>
  );
}

function HistoryTime({ value }: { value: number }) {
  const date = dayjs(value);
  return (
    <time dateTime={date.toISOString()}>
      {date.format('YYYY-MM-DD HH:mm:ss')}
    </time>
  );
}

function taskTitle(t: Translate, task: HistoryTaskSummary) {
  return task.source === 'author'
    ? task.authorName || task.screenName || t('未知作者')
    : scanSourceLabels[task.source];
}

function taskLabel(t: Translate, task: HistoryTaskSummary) {
  return task.source === 'author' && task.screenName
    ? `@${task.screenName}`
    : taskTitle(t, task);
}

function SavedPostDays({ task }: { task: HistoryTaskSummary }) {
  const t = useTranslation();

  const { firstSavedPostDay: first, lastSavedPostDay: last } = task;
  return (
    <p className="mt-1 text-xs text-gray-600">
      {t('已保存媒体的发帖日期')}{' '}
      {first ? (
        <>
          <time dateTime={first}>{first}</time>
          {last && last !== first && (
            <>
              {' '}
              {t('至')} <time dateTime={last}>{last}</time>
            </>
          )}
          {task.savedWithoutPostDay > 0 &&
            t('（{1} 个日期未知）', task.savedWithoutPostDay)}
        </>
      ) : task.savedCount > 0 ? (
        t('未知')
      ) : (
        t('暂无')
      )}
    </p>
  );
}

function useHistoryPage<T>(
  fetchPage: (limit: number, offset: number) => Promise<T[]>,
  pageSize: number,
) {
  const [page, setPage] = useState(0);
  const request = useRequest(() => fetchPage(pageSize + 1, page * pageSize), {
    refreshDeps: [page],
  });
  return {
    ...request,
    page,
    setPage,
    rows: request.data?.slice(0, pageSize) ?? [],
    hasNext: (request.data?.length ?? 0) > pageSize,
  };
}

function HistoryPaging({
  label,
  page,
  loading,
  hasNext,
  onPageChange,
}: {
  label: string;
  page: number;
  loading: boolean;
  hasNext: boolean;
  onPageChange: (page: number) => void;
}) {
  const t = useTranslation();

  if (page === 0 && !hasNext) return null;
  return (
    <nav
      aria-label={label}
      className="flex items-center justify-end gap-3 py-4"
    >
      <Button
        disabled={loading || page === 0}
        onClick={() => onPageChange(page - 1)}
      >
        {t('上一页')}
      </Button>
      <span role="status" className="text-sm text-gray-600">
        {t('第 {1} 页', page + 1)}
      </span>
      <Button
        disabled={loading || !hasNext}
        onClick={() => onPageChange(page + 1)}
      >
        {t('下一页')}
      </Button>
    </nav>
  );
}

function TaskResult({ task }: { task: HistoryTaskSummary }) {
  const t = useTranslation();

  const status =
    task.status === 'completed' && task.savedCount === 0
      ? { label: '全部跳过', color: 'default' }
      : taskStatuses[task.status];
  const counts = [
    { count: task.failedCount, label: t('失败') },
    { count: task.skippedCount, label: t('跳过') },
    { count: task.cancelledCount, label: t('取消') },
    { count: task.interruptedCount, label: t('中断') },
    { count: task.fallbackCount, label: t('动图回退') },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, label }) => `${label} ${count}`);
  return (
    <div className="min-w-0">
      <Tag color={status.color}>{t(status.label)}</Tag>
      {counts.length > 0 && (
        <p className="mt-1 text-xs text-gray-600">{counts.join(' · ')}</p>
      )}
    </div>
  );
}

function SavedMedia({ task }: { task: HistoryTaskSummary }) {
  const t = useTranslation();

  const { photo, video, gif } = task.savedByType;
  const types = [
    { count: photo, name: t('图片') },
    { count: video, name: t('视频') },
    { count: gif, name: 'GIF' },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, name }) => `${name} ${count}`);
  return (
    <div>
      <p className="font-medium">
        {t('保存 {1} / {2} 个', task.savedCount, task.selectedCount)} ·{' '}
        <FileSize bytes={task.savedBytes} />
      </p>
      <p className="mt-1 text-xs text-gray-600">
        {types.length
          ? types.join(' · ')
          : t(
              '所选类型 {1}',
              task.mediaTypes.map((type) => t(mediaLabels[type])).join(', '),
            )}
      </p>
    </div>
  );
}

function LocationButton({
  path,
  isFile = false,
}: {
  path: string;
  isFile?: boolean;
}) {
  const t = useTranslation();

  const { message } = App.useApp();
  return (
    <Button
      size="small"
      icon={<FolderOpenOutlined />}
      onClick={async () => {
        try {
          if (!(await showInFolder(path, isFile))) {
            message.warning(
              isFile ? t('文件已移动或删除') : t('保存目录已移动或删除'),
            );
          }
        } catch {
          message.error(isFile ? t('无法定位文件') : t('无法打开保存目录'));
        }
      }}
    >
      {isFile ? t('定位文件') : t('打开保存目录')}
    </Button>
  );
}

function FileResult({ file }: { file: HistoryFileResult }) {
  const t = useTranslation();

  const status = fileStatuses[file.status];
  const name =
    file.path?.split(/[\\/]/).pop() ||
    t('{1} · 帖子 {2}', t(mediaLabels[file.mediaType]), file.postId);
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p title={file.path || undefined} className="break-all font-medium">
          {name}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-y-1 text-xs text-gray-600">
          <Tag color={status.color}>{t(status.label)}</Tag>
          <span>{t(mediaLabels[file.mediaType])}</span>
          {file.format && (
            <span>
              &nbsp; · {file.format.toUpperCase()} ·{' '}
              <FileSize bytes={file.size} />
            </span>
          )}
        </div>
        {file.reason && (
          <p className="mt-1 break-words text-sm text-gray-700">
            {localizeDiagnostic(t, file.reason)}
          </p>
        )}
      </div>
      {file.status === 'saved' && file.path && (
        <LocationButton path={file.path} isFile />
      )}
    </li>
  );
}

function HistoryDetails({ task }: { task: HistoryTaskSummary }) {
  const t = useTranslation();

  const results = useHistoryPage(
    (limit, offset) => listDownloadHistoryFiles(task.id, limit, offset),
    filePageSize,
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-sm text-gray-600">
            {t('下载时间')} <HistoryTime value={task.startedAt} />
          </p>
          {task.finishedAt !== null && (
            <p className="text-sm text-gray-600">
              {t('结束')} <HistoryTime value={task.finishedAt} />
            </p>
          )}
          <SavedMedia task={task} />
          <SavedPostDays task={task} />
        </div>
        <TaskResult task={task} />
      </div>
      <div className="mb-6 rounded-md border bg-gray-50 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">{t('保存目录')}</h3>
          {task.saveDir && <LocationButton path={task.saveDir} />}
        </div>
        <p className="mt-2 select-text break-all text-sm text-gray-700">
          {task.saveDir || t('未选择保存目录')}
        </p>
      </div>
      <h3 className="mb-2 font-medium">{t('逐文件结果')}</h3>
      {results.loading ? (
        <p role="status" className="py-4 text-sm text-gray-600">
          <Spin size="small" />
          {t('正在读取文件结果…')}
        </p>
      ) : results.error ? (
        <Alert
          type="error"
          showIcon
          message={t('无法读取文件结果')}
          description={localizeDiagnostic(t, String(results.error))}
          action={
            <Button size="small" onClick={results.refresh}>
              {t('重试')}
            </Button>
          }
        />
      ) : results.rows.length ? (
        <ul aria-label={t('逐文件结果')} className="divide-y rounded-md border">
          {results.rows.map((file) => (
            <FileResult key={file.position} file={file} />
          ))}
        </ul>
      ) : (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t('暂无文件结果')}
        />
      )}
      <HistoryPaging
        label={t('文件结果分页')}
        page={results.page}
        loading={results.loading}
        hasNext={!results.error && results.hasNext}
        onPageChange={results.setPage}
      />
    </>
  );
}

export function DownloadHistory() {
  const t = useTranslation();

  const { message } = App.useApp();
  const history = useHistoryPage(listDownloadHistory, taskPageSize);
  const [selected, setSelected] = useState<HistoryTaskSummary>();
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const pageIds =
    history.loading || history.error
      ? []
      : history.rows
          .filter((task) => task.status !== 'running')
          .map((task) => task.id);
  const checkedOnPage = pageIds.filter((id) => checkedIds.has(id)).length;

  function setChecked(ids: string[], checked: boolean) {
    setCheckedIds((previous) => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function removeChecked() {
    if (deleting || checkedIds.size === 0) return;
    setDeleting(true);
    try {
      const count = await deleteDownloadHistory([...checkedIds]);
      setCheckedIds(new Set());
      setConfirming(false);
      if (history.page === 0) history.refresh();
      else history.setPage(0);
      message.success(
        count > 0 ? t('已删除 {1} 条历史记录', count) : t('所选记录已移除'),
      );
    } catch (error) {
      message.error(
        t('无法删除下载历史：{1}', localizeDiagnostic(t, String(error))),
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section aria-label={t('下载历史列表')}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3">
        <div className="flex items-center gap-3">
          <Checkbox
            checked={pageIds.length > 0 && checkedOnPage === pageIds.length}
            indeterminate={checkedOnPage > 0 && checkedOnPage < pageIds.length}
            disabled={pageIds.length === 0 || deleting}
            onChange={(event) => setChecked(pageIds, event.target.checked)}
          >
            {t('全选当前页')}
          </Checkbox>
          {checkedIds.size > 0 && (
            <span role="status" className="text-sm text-gray-600">
              {t('已选 {1} 条', checkedIds.size)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            danger
            icon={<DeleteOutlined />}
            disabled={checkedIds.size === 0 || history.loading || deleting}
            onClick={() => setConfirming(true)}
          >
            {t('删除所选')}
          </Button>
          <Button
            icon={<ReloadOutlined />}
            loading={history.loading}
            disabled={deleting}
            onClick={history.refresh}
          >
            {t('刷新')}
          </Button>
        </div>
      </div>
      {history.loading ? (
        <p role="status" className="px-4 py-5 text-sm text-neutral-600">
          <Spin size="small" />
          {t('正在读取下载历史…')}
        </p>
      ) : history.error ? (
        <Alert
          className="m-4"
          type="error"
          showIcon
          message={t('无法读取下载历史')}
          description={localizeDiagnostic(t, String(history.error))}
        />
      ) : history.rows.length ? (
        <ul aria-label={t('下载任务')} className="divide-y divide-neutral-200">
          {history.rows.map((task) => (
            <li
              key={task.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 px-4 py-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(8rem,1fr)_minmax(5.5rem,0.7fr)_auto] lg:items-center"
            >
              <div className="flex min-w-0 items-start gap-3">
                <Checkbox
                  aria-label={t('选择 {1} 的下载记录', taskLabel(t, task))}
                  title={
                    task.status === 'running'
                      ? t('任务进行中，结束后可删除')
                      : undefined
                  }
                  checked={checkedIds.has(task.id)}
                  disabled={task.status === 'running' || deleting}
                  onChange={(event) =>
                    setChecked([task.id], event.target.checked)
                  }
                />
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-black">
                    {taskTitle(t, task)}
                  </p>
                  {task.source === 'author' && task.screenName && (
                    <p className="mt-1 break-all text-xs text-neutral-600">
                      @{task.screenName}
                    </p>
                  )}
                  <p className="mt-1 text-xs tabular-nums text-neutral-600">
                    {t('下载时间')}{' '}
                    <span className="whitespace-nowrap">
                      <HistoryTime value={task.startedAt} />
                    </span>
                  </p>
                  <SavedPostDays task={task} />
                </div>
              </div>
              <div className="col-start-1 lg:col-start-2">
                <SavedMedia task={task} />
              </div>
              <div className="col-start-2 row-start-2 lg:col-start-3 lg:row-start-1">
                <TaskResult task={task} />
              </div>
              <Button
                size="small"
                className="col-start-2 row-start-1 justify-self-end lg:col-start-4"
                aria-label={t('查看 {1} 的下载详情', taskLabel(t, task))}
                onClick={() => setSelected(task)}
              >
                {t('详情')}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          className="py-12"
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={t('暂无下载历史')}
        />
      )}
      <div className="px-4">
        <HistoryPaging
          label={t('下载历史分页')}
          page={history.page}
          loading={history.loading || deleting}
          hasNext={!history.error && history.hasNext}
          onPageChange={history.setPage}
        />
      </div>
      <Drawer
        title={
          selected &&
          (selected.source === 'author' && selected.screenName
            ? `${taskTitle(t, selected)} · @${selected.screenName}`
            : taskTitle(t, selected))
        }
        width="min(720px, 100vw)"
        open={!!selected}
        onClose={() => setSelected(undefined)}
      >
        {selected && <HistoryDetails key={selected.id} task={selected} />}
      </Drawer>
      <Modal
        title={t('删除选中的 {1} 条历史记录？', checkedIds.size)}
        open={confirming}
        okText={t('删除')}
        okButtonProps={{ danger: true }}
        cancelButtonProps={{ disabled: deleting }}
        confirmLoading={deleting}
        closable={!deleting}
        maskClosable={!deleting}
        keyboard={!deleting}
        onOk={removeChecked}
        onCancel={() => setConfirming(false)}
      >
        <p>{t('删除后无法恢复这些记录。已下载的文件会保留。')}</p>
      </Modal>
    </section>
  );
}

import * as path from '@tauri-apps/api/path';
import { invoke } from '@tauri-apps/api/core';
import * as notification from '@tauri-apps/plugin-notification';
import { nanoid } from 'nanoid';
import * as R from 'ramda';
import { create } from 'zustand';
import { localizeDiagnostic, translateNow } from '../i18n';
import { CollectionSource } from '../constants/scan-sources';
import {
  CreateDownloadTaskParams,
  CreationTask,
  DownloadOrigin,
} from '../interfaces/CreationTask';
import { DownloadTask } from '../interfaces/DownloadTask';
import { AriaStatus, AriaTask, aria2 } from '../utils/aria2';
import { useSettingsStore } from './settings';
import { getDownloadUrls } from '../twitter/utils';
import { orderByPostDate } from '../twitter/media-filter';
import {
  renderDownloadFileName,
  renderDownloadFolder,
} from '../utils/file-name-template';
import { Settings } from '../interfaces/Settings';
import { notification as antNotification } from 'antd';
import MediaType from '../enums/MediaType';
import {
  DownloadHistoryKey,
  DownloadOutcome,
  recordDownloadOutcomes,
  startDownloadHistory,
} from '../ipc/download-history';

let _log: ICategoriedLogger;

function log() {
  if (_log) return _log;
  _log = window.log.category('DL');
  return _log;
}

function newGid() {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
}

function fileArgs({ base, folder, fileName, gid }: DownloadTask) {
  return { base, folder, fileName, gid };
}

async function prepareDownloadTask(
  item: CreateDownloadTaskParams,
  settings: Settings['download'],
  skipExisting: boolean,
  historyKey: DownloadHistoryKey,
  collectionSource?: CollectionSource,
): Promise<DownloadTask | undefined> {
  try {
    const { post, media } = item;
    const base = settings.saveDirBase;
    const folder = renderDownloadFolder(settings.dirTemplate, item);
    const convert = settings.convertAnimatedGif && media.type === MediaType.Gif;
    const fileName = renderDownloadFileName(
      settings.fileNameTemplate,
      item,
      convert,
    );
    const fallbackFileName = convert
      ? renderDownloadFileName(settings.fileNameTemplate, item)
      : undefined;
    const downloadUrls = getDownloadUrls(media);
    const skipped = await invoke<boolean>('prepare_download', {
      base,
      folder,
      fileName,
      skipExisting,
    });
    const dir = await path.join(base, folder);
    if (skipped) {
      await recordDownloadOutcomes([
        {
          ...historyKey,
          status: 'skipped',
          path: await path.join(dir, fileName),
          reason: '同名文件已存在',
        },
      ]);
      return;
    }

    return {
      gid: newGid(),
      historyKey,
      collectionSource,
      status: AriaStatus.Waiting,
      completeSize: 0,
      totalSize: Infinity,
      fileName,
      fallbackFileName,
      media,
      post,
      dir,
      folder,
      base,
      updatedAt: Date.now(),
      downloadUrls,
    };
  } catch (error) {
    await recordDownloadOutcomes([
      { ...historyKey, status: 'failed', reason: errorMessage(error) },
    ]);
    throw error;
  }
}

function ariaDownloadParams(task: DownloadTask) {
  return [
    [task.downloadUrls[0]],
    {
      gid: task.gid,
      dir: task.dir,
      out: `.twigrabber-${task.gid}.part`,
      'auto-file-renaming': 'false',
      'allow-overwrite': 'false',
      'max-tries': '5',
    },
  ];
}

const creationTaskAbortControllerMap = new Map<string, AbortController>();
const finishing = new Map<string, Promise<void>>();
const removing = new Set<string>();

export interface DownloadStore {
  currentTab: string;
  setCurrentTab: (tab: string) => void;

  downloadTasks: DownloadTask[];
  autoSyncTaskIds: string[];
  setAutoSyncTaskIds: (ids: string[]) => void;
  createDownloadTask: (
    params: CreateDownloadTaskParams,
    collectionSource?: CollectionSource,
  ) => Promise<boolean>;
  pauseDownloadTask: (gid: string) => Promise<void>;
  pauseAllDownloadTask: () => Promise<void>;
  unpauseDownloadTask: (gid: string) => Promise<void>;
  unpauseAllDownloadTask: () => Promise<void>;
  removeDownloadTask: (gid: string) => Promise<void>;
  batchRemoveDownloadTasks: (gids: string[]) => Promise<void>;
  syncDownloadTaskStatus: (gid: string) => Promise<void>;
  updateDownloadTask: (task: DownloadTask, now?: number) => void;
  redownloadTask: (gid: string) => Promise<void>;
  batchRedownloadTask: (gid: string[]) => Promise<void>;

  creationTasks: CreationTask[];
  createCreationTask: (
    origin: DownloadOrigin,
    items: CreateDownloadTaskParams[],
  ) => Promise<void>;
  removeCreationTask: (id: string) => void;
  updateCreationTask: (task: CreationTask) => void;
}

export const useDownloadStore = create<DownloadStore>((set, get) => ({
  currentTab: '',
  setCurrentTab: (tab) => set({ currentTab: tab }),

  autoSyncTaskIds: [],
  setAutoSyncTaskIds: (ids) => set({ autoSyncTaskIds: ids }),

  downloadTasks: [],
  createDownloadTask: async (params, collectionSource) => {
    const settings = useSettingsStore.getState().download;
    const taskId = nanoid();
    const origin: DownloadOrigin = collectionSource
      ? { source: collectionSource }
      : { source: 'author', user: params.post.user };
    await startDownloadHistory(taskId, origin, [params]);
    const task = await prepareDownloadTask(
      params,
      settings,
      settings.sameFileSkip,
      { taskId, position: 0 },
      collectionSource,
    );
    if (!task) return false;
    await submitDownloadTasks([task]);
    return true;
  },
  updateDownloadTask: (task, now = Date.now()) => {
    const oldTasks = get().downloadTasks;
    const oldTaskIndex = get().downloadTasks.findIndex(
      (t) => t.gid === task.gid,
    );
    if (oldTaskIndex === -1) return;
    const oldTask = oldTasks[oldTaskIndex];
    if (oldTask.updatedAt > now) return;
    const newTasks = R.adjust(oldTaskIndex, R.always(task))(oldTasks);
    set({
      downloadTasks: newTasks,
    });
  },
  pauseDownloadTask: async (gid) => {
    await aria2.invoke('aria2.pause', gid);
  },
  pauseAllDownloadTask: async () => {
    await aria2.invoke('aria2.pauseAll');
  },
  unpauseDownloadTask: async (gid) => {
    await aria2.invoke('aria2.unpause', gid);
  },
  unpauseAllDownloadTask: async () => {
    await aria2.invoke('aria2.unpauseAll');
  },
  removeDownloadTask: async (gid) => {
    if (removing.has(gid)) return;
    removing.add(gid);
    try {
      await finishing.get(gid);
      const task = get().downloadTasks.find((item) => item.gid === gid);
      if (!task) return;
      if (!isTerminal(task.status)) {
        await aria2.invoke('aria2.forceRemove', gid);
        await recordDownloadOutcomes([
          { ...task.historyKey, status: 'cancelled', reason: '用户取消下载' },
        ]);
      }
      if (task.status !== AriaStatus.Complete) await discardTempFile(task);
      set((state) => ({
        downloadTasks: state.downloadTasks.filter((item) => item.gid !== gid),
        autoSyncTaskIds: state.autoSyncTaskIds.filter((id) => id !== gid),
      }));
    } finally {
      removing.delete(gid);
    }
  },
  batchRemoveDownloadTasks: async (gids) => {
    await Promise.all(gids.map(get().removeDownloadTask));
  },
  redownloadTask: async (gid) => {
    const store = get();
    const oldTask = store.downloadTasks.find((t) => t.gid === gid);
    if (!oldTask) {
      throw new Error('找不到旧的下载任务');
    }
    await store.batchRedownloadTask([gid]);
  },
  batchRedownloadTask: async (gids) => {
    const store = get();
    const oldTasks = store.downloadTasks.filter((t) => gids.includes(t.gid));
    if (oldTasks.length === 0) {
      throw new Error('找不到旧的下载任务');
    }

    const settings = useSettingsStore.getState().download;
    const groups = R.groupBy(
      (task) => task.collectionSource ?? `author:${task.post.user.id}`,
      oldTasks,
    );
    for (const group of Object.values(groups)) {
      if (!group?.length) continue;
      const collectionSource = group[0].collectionSource;
      const origin: DownloadOrigin = collectionSource
        ? { source: collectionSource }
        : { source: 'author', user: group[0].post.user };
      const items = collectionSource ? orderByPostDate(group) : group;
      const taskId = nanoid();
      await startDownloadHistory(taskId, origin, items);
      const pending = new Set(items.map((_, position) => position));
      try {
        const replacements: DownloadTask[] = [];
        for (const [position, item] of items.entries()) {
          const replacement = await prepareDownloadTask(
            item,
            settings,
            false,
            { taskId, position },
            collectionSource,
          );
          if (replacement) replacements.push(replacement);
        }
        await store.batchRemoveDownloadTasks(items.map((task) => task.gid));
        await submitDownloadTasks(replacements);
        pending.clear();
      } finally {
        await settleUnsubmitted(taskId, pending, false);
      }
    }
  },
  syncDownloadTaskStatus: async (gid) => {
    if (
      removing.has(gid) ||
      !get().downloadTasks.some(
        (task) =>
          task.gid === gid &&
          task.status !== 'converting' &&
          !isTerminal(task.status),
      )
    )
      return;
    const now = Date.now();
    const status = await aria2.tellStatus(gid);
    await applyAriaStatus(status, now);
  },

  creationTasks: [],
  createCreationTask: async (origin, items) => {
    const id = nanoid();
    const settings = useSettingsStore.getState().download;
    await startDownloadHistory(id, origin, items);
    const abortController = new AbortController();
    creationTaskAbortControllerMap.set(id, abortController);
    set({
      creationTasks: [
        ...get().creationTasks,
        {
          id,
          origin,
          items,
          settings,
          status: 'waiting',
          completeCount: 0,
          skipCount: 0,
        },
      ],
    });
  },
  removeCreationTask: (id) => {
    const abortController = creationTaskAbortControllerMap.get(id);
    if (!abortController) {
      return;
    }
    abortController.abort();
    creationTaskAbortControllerMap.delete(id);
    const task = get().creationTasks.find((task) => task.id === id);
    if (task?.status === 'waiting') {
      void settleUnsubmitted(
        id,
        task.items.map((_, position) => position),
        true,
      );
    }
    set({
      creationTasks: get().creationTasks.filter((v) => v.id !== id),
    });
  },
  updateCreationTask: (task) => {
    set({
      creationTasks: get().creationTasks.map((oldTask) => {
        if (oldTask.id === task.id) return task;
        return oldTask;
      }),
    });
  },
}));

function isTerminal(status: DownloadTask['status']) {
  return (
    status === AriaStatus.Complete ||
    status === AriaStatus.Error ||
    status === AriaStatus.Removed
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function discardTempFile(task: DownloadTask) {
  await invoke('discard_download', fileArgs(task)).catch((error) => {
    log().warn('无法清理临时下载文件', task.gid, error);
  });
}

function settleUnsubmitted(
  taskId: string,
  positions: Iterable<number>,
  cancelled: boolean,
) {
  return recordDownloadOutcomes(
    Array.from(positions, (position) => ({
      taskId,
      position,
      status: cancelled ? 'cancelled' : 'failed',
      reason: cancelled ? '用户取消创建下载队列' : '创建队列时中断，文件未入队',
    })),
  );
}

async function submitDownloadTasks(
  tasks: DownloadTask[],
  throwOnSingleRejection = true,
) {
  if (!tasks.length) return;
  const results = await aria2
    .batchInvoke(
      tasks.map((task) => ({
        methodName: 'aria2.addUri',
        params: ariaDownloadParams(task),
      })),
    )
    .catch(async (error) => {
      await recordDownloadOutcomes(
        tasks.map(({ historyKey }) => ({
          ...historyKey,
          status: 'failed',
          reason: '无法将任务提交到下载引擎',
        })),
      );
      throw error;
    });
  const rejected: DownloadOutcome[] = [];
  const submitted = tasks.map((task, index) => {
    const result = results[index];
    if (Array.isArray(result) && result[0] === task.gid) return task;
    rejected.push({
      ...task.historyKey,
      status: 'failed',
      reason: '下载引擎拒绝入队',
    });
    return {
      ...task,
      status: AriaStatus.Error,
      error: result?.message || '下载任务未能入队',
    };
  });
  useDownloadStore.setState((state) => ({
    downloadTasks: state.downloadTasks.concat(submitted),
  }));
  await recordDownloadOutcomes(rejected);
  if (
    throwOnSingleRejection &&
    submitted.length === 1 &&
    submitted[0].status === AriaStatus.Error
  ) {
    throw new Error(submitted[0].error);
  }
  for (const task of submitted) {
    if (task.status === AriaStatus.Waiting) syncTask(task.gid);
  }
}

function syncTask(gid: string) {
  void useDownloadStore
    .getState()
    .syncDownloadTaskStatus(gid)
    .catch((error) => {
      log().warn('无法同步下载状态', gid, error);
    });
}

async function applyAriaStatus(status: AriaTask, now: number) {
  const gid = status.gid;
  if (removing.has(gid)) return;
  if (finishing.has(gid)) return finishing.get(gid);
  const { downloadTasks, updateDownloadTask } = useDownloadStore.getState();
  const task = downloadTasks.find((item) => item.gid === gid);
  if (!task || isTerminal(task.status)) return;

  const updated = {
    ...task,
    status: status.status,
    completeSize: Number(status.completedLength),
    totalSize: Number(status.totalLength),
    error: status.errorMessage,
    updatedAt: now,
  };
  if (!isTerminal(status.status)) {
    updateDownloadTask(updated, now);
    return;
  }

  const work = finishDownload(updated, String(status.errorCode ?? ''));
  finishing.set(gid, work);
  try {
    await work;
  } finally {
    finishing.delete(gid);
  }
}

async function finishDownload(task: DownloadTask, errorCode: string) {
  const { updateDownloadTask } = useDownloadStore.getState();
  if (task.status === AriaStatus.Removed) {
    await recordDownloadOutcomes([
      { ...task.historyKey, status: 'cancelled', reason: '下载引擎已移除任务' },
    ]);
    updateDownloadTask(task);
    return;
  }
  let reason = errorCode
    ? `下载引擎错误（代码 ${errorCode}）`
    : '下载引擎报告任务失败';
  if (errorCode === '3') reason = '所有可用媒体地址均无法下载（错误代码 3）';
  try {
    if (task.status === AriaStatus.Complete) {
      if (task.fallbackFileName) {
        updateDownloadTask({
          ...task,
          status: 'converting',
          updatedAt: Date.now(),
        });
      }
      const saved = await invoke<{
        fileName: string;
        size: number;
        warning?: string;
        historyError?: string;
      }>('publish_download', {
        ...fileArgs(task),
        fallbackFileName: task.fallbackFileName,
        historyKey: task.historyKey,
      });
      updateDownloadTask({
        ...task,
        fileName: saved.fileName,
        completeSize: saved.size,
        totalSize: saved.size,
        warning: saved.warning,
        updatedAt: Date.now(),
      });
      if (saved.warning && !removing.has(task.gid)) {
        antNotification.warning({
          message: localizeDiagnostic(translateNow, saved.warning),
          description: saved.fileName,
        });
      }
      if (saved.historyError) {
        antNotification.error({
          key: 'download-history-write-error',
          message: translateNow('文件已保存，下载历史待恢复'),
          description: localizeDiagnostic(translateNow, saved.historyError),
        });
      }
      return;
    }

    await discardTempFile(task);
    if (
      errorCode === '3' &&
      task.downloadUrls.length > 1 &&
      !removing.has(task.gid)
    ) {
      const retry = {
        ...task,
        gid: newGid(),
        downloadUrls: task.downloadUrls.slice(1),
        status: AriaStatus.Waiting,
        completeSize: 0,
        totalSize: Infinity,
        error: undefined,
        updatedAt: Date.now(),
      };
      await aria2.invoke('aria2.addUri', ...ariaDownloadParams(retry));
      useDownloadStore.setState((state) => ({
        downloadTasks: state.downloadTasks.map((item) =>
          item.gid === task.gid ? retry : item,
        ),
      }));
      if (removing.has(task.gid)) {
        await useDownloadStore.getState().removeDownloadTask(retry.gid);
      } else {
        syncTask(retry.gid);
      }
      return;
    }
  } catch (error) {
    reason =
      task.status === AriaStatus.Complete
        ? errorMessage(error)
        : '下载引擎未能提交备用媒体地址';
    task = { ...task, error: errorMessage(error) };
  }

  await recordDownloadOutcomes([
    { ...task.historyKey, status: 'failed', reason },
  ]);
  updateDownloadTask({
    ...task,
    status: AriaStatus.Error,
    updatedAt: Date.now(),
  });
  if (!removing.has(task.gid)) {
    const title = translateNow('任务下载失败');
    const detail = localizeDiagnostic(translateNow, task.error || '未知原因');
    const body = `${task.fileName}\n${detail}`;
    antNotification.error({ message: title, description: body });
    notification.sendNotification({ title, body });
  }
}

async function runCreationTask(task: CreationTask, abortSignal: AbortSignal) {
  const { updateCreationTask } = useDownloadStore.getState();
  const { settings, origin } = task;
  const collectionSource =
    origin.source === 'author' ? undefined : origin.source;
  const ready: DownloadTask[] = [];
  const unsubmitted = new Set(task.items.map((_, position) => position));
  let completeCount = 0;
  let skipCount = 0;
  let preparationFailures = 0;

  const submitReady = async () => {
    if (abortSignal.aborted || !ready.length) return;
    const batch = ready.splice(0);
    await submitDownloadTasks(batch, false);
    for (const download of batch)
      unsubmitted.delete(download.historyKey.position);
    completeCount += batch.length;
    updateCreationTask({ ...task, completeCount, skipCount });
  };

  try {
    for (const [position, item] of task.items.entries()) {
      if (abortSignal.aborted) return;
      let download: DownloadTask | undefined;
      try {
        download = await prepareDownloadTask(
          item,
          settings,
          settings.sameFileSkip,
          { taskId: task.id, position },
          collectionSource,
        );
      } catch {
        preparationFailures++;
        continue;
      }
      if (download) ready.push(download);
      else {
        unsubmitted.delete(position);
        skipCount++;
      }
      if (ready.length === 20) await submitReady();
    }

    await submitReady();
    if (skipCount)
      antNotification.info({
        message: translateNow('已跳过 {1} 个同名文件', skipCount),
      });
    if (preparationFailures)
      antNotification.warning({
        message: translateNow(
          '{1} 个文件无法准备下载，请查看下载历史',
          preparationFailures,
        ),
      });
  } finally {
    await settleUnsubmitted(task.id, unsubmitted, abortSignal.aborted);
  }
}

// Schedules creation tasks
async function scheduleCreationTasks() {
  const { creationTasks, removeCreationTask, updateCreationTask } =
    useDownloadStore.getState();

  if (R.isEmpty(creationTasks)) {
    requestIdleCallback(scheduleCreationTasks);
    return;
  }

  // Check if there was a creation task running
  if (creationTasks.find((task) => task.status === 'active')) {
    requestIdleCallback(scheduleCreationTasks);
    return;
  }

  // Pick one waiting task from head
  const task = R.head(creationTasks) as CreationTask;
  const abortController = creationTaskAbortControllerMap.get(
    task.id,
  ) as AbortController;

  if (abortController.signal.aborted) {
    log().info('Aborted creation task, remove it', task);
    removeCreationTask(task.id);
    requestIdleCallback(scheduleCreationTasks);
    return;
  }

  task.status = 'active';
  updateCreationTask(task);

  try {
    await runCreationTask(task, abortController.signal);
    log().info('Completed creation task', task.id);
    removeCreationTask(task.id);
  } catch (err: any) {
    log().error('runCreationTaskError', err);
    removeCreationTask(task.id);
    const reason = localizeDiagnostic(
      translateNow,
      typeof err === 'string' ? err : err?.message || '未知原因',
    );
    notification.sendNotification({
      title: translateNow('创建下载任务失败'),
      body: reason,
    });
    antNotification.error({
      message: translateNow('创建下载任务失败：{1}', reason),
    });
  }

  requestIdleCallback(scheduleCreationTasks);
}

scheduleCreationTasks();

const INTERVAL = 500;
// Auto sync tasks
async function scheduleAutoSyncTasks() {
  try {
    const { downloadTasks, autoSyncTaskIds } = useDownloadStore.getState();
    const active = downloadTasks.filter(
      (task) => task.status !== 'converting' && !isTerminal(task.status),
    );
    const ids = new Set([
      ...autoSyncTaskIds,
      ...active.slice(0, 20).map((task) => task.gid),
    ]);
    const pending = active
      .filter((task) => ids.has(task.gid))
      .map((task) => task.gid);
    if (pending.length) {
      const now = Date.now();
      const statuses = await aria2.tellStatus(pending);
      for (const status of Object.values(statuses)) {
        void applyAriaStatus(status, now).catch((error) => {
          log().warn('无法完成下载任务', status.gid, error);
        });
      }
    }
  } catch (error) {
    log().warn('无法刷新下载进度', error);
  } finally {
    setTimeout(scheduleAutoSyncTasks, INTERVAL);
  }
}

scheduleAutoSyncTasks();

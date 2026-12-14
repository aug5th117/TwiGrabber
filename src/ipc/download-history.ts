import { invoke } from '@tauri-apps/api/core';
import { notification } from 'antd';
import MediaType from '../enums/MediaType';
import { localizeDiagnostic, translateNow } from '../i18n';
import {
  DownloadOrigin,
  CreateDownloadTaskParams,
} from '../interfaces/CreationTask';

export interface DownloadHistoryKey {
  taskId: string;
  position: number;
}

export interface DownloadOutcome extends DownloadHistoryKey {
  status: 'failed' | 'skipped' | 'cancelled';
  path?: string;
  reason: string;
}

export interface HistoryTaskSummary {
  id: string;
  authorName: string;
  screenName: string;
  source: DownloadOrigin['source'];
  saveDir: string;
  startedAt: number;
  finishedAt: number | null;
  firstSavedPostDay: string | null;
  lastSavedPostDay: string | null;
  savedWithoutPostDay: number;
  status:
    | 'running'
    | 'completed'
    | 'partial'
    | 'failed'
    | 'cancelled'
    | 'interrupted';
  selectedCount: number;
  savedCount: number;
  savedBytes: number;
  skippedCount: number;
  failedCount: number;
  cancelledCount: number;
  interruptedCount: number;
  pendingCount: number;
  fallbackCount: number;
  mediaTypes: MediaType[];
  savedByType: { photo: number; video: number; gif: number };
}

export interface HistoryFileResult {
  position: number;
  postId: string;
  mediaType: MediaType;
  status:
    | 'pending'
    | 'saved'
    | 'failed'
    | 'skipped'
    | 'cancelled'
    | 'interrupted';
  path: string | null;
  format: string | null;
  size: number;
  reason: string | null;
}

export function listDownloadHistory(limit: number, offset: number) {
  return invoke<HistoryTaskSummary[]>('list_download_history', {
    limit,
    offset,
  });
}

export function listDownloadHistoryFiles(
  taskId: string,
  limit: number,
  offset: number,
) {
  return invoke<HistoryFileResult[]>('list_download_history_files', {
    taskId,
    limit,
    offset,
  });
}

export function deleteDownloadHistory(taskIds: string[]) {
  return invoke<number>('delete_download_history', { taskIds });
}

export function startDownloadHistory(
  id: string,
  origin: DownloadOrigin,
  items: CreateDownloadTaskParams[],
) {
  return invoke<void>('start_download_history', {
    task: {
      id,
      source: origin.source,
      authorId: origin.source === 'author' ? origin.user.id : '',
      authorName: origin.source === 'author' ? origin.user.name : '',
      screenName: origin.source === 'author' ? origin.user.screenName : '',
      files: items.map(({ post, media }) => ({
        postId: post.id,
        mediaId: media.id,
        mediaType: media.type,
        postedDay: post.createdAt?.isValid()
          ? post.createdAt.format('YYYY-MM-DD')
          : null,
      })),
    },
  });
}

export async function recordDownloadOutcomes(outcomes: DownloadOutcome[]) {
  if (outcomes.length === 0) return;
  try {
    await invoke<void>('record_download_outcomes', { outcomes });
  } catch (error) {
    notification.error({
      key: 'download-history-write-error',
      message: translateNow('下载历史写入失败'),
      description: localizeDiagnostic(translateNow, String(error)),
    });
  }
}

import { AriaStatus } from '../utils/aria2';
import { DownloadHistoryKey } from '../ipc/download-history';
import { TwitterMedia } from './TwitterMedia';
import { TwitterPost } from './TwitterPost';
import { CollectionSource } from '../constants/scan-sources';

export interface DownloadTask {
  gid: string;
  historyKey: DownloadHistoryKey;
  collectionSource?: CollectionSource;
  post: TwitterPost;
  media: TwitterMedia;
  fileName: string;
  fallbackFileName?: string;
  dir: string;
  base: string;
  folder: string;
  totalSize: number;
  completeSize: number;
  status: AriaStatus | 'converting';
  error?: string;
  warning?: string;
  updatedAt: number;
  downloadUrls: string[];
}

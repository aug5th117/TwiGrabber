import { TwitterMedia } from './TwitterMedia';
import { TwitterPost } from './TwitterPost';
import { TwitterUser } from './TwitterUser';
import { Settings } from './Settings';
import { CollectionSource } from '../constants/scan-sources';

export interface CreateDownloadTaskParams {
  post: TwitterPost;
  media: TwitterMedia;
}

export type DownloadOrigin =
  | { source: 'author'; user: TwitterUser }
  | { source: CollectionSource };

export interface CreationTask {
  id: string;
  origin: DownloadOrigin;
  items: CreateDownloadTaskParams[];
  settings: Settings['download'];
  status: 'waiting' | 'active';
  completeCount: number;
  skipCount: number;
}

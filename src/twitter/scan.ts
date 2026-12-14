import { Dayjs } from 'dayjs';
import { ScanSource } from '../constants/scan-sources';
import { TwitterPost } from '../interfaces/TwitterPost';
import { TwitterUser } from '../interfaces/TwitterUser';
import {
  getCollectionPage,
  getUserMedias,
  getUserTweets,
  TimelinePage,
} from './api';
import { XRequestError } from './session';

export function needsScanAuthor(
  source: ScanSource,
): source is 'medias' | 'tweets' {
  return source === 'medias' || source === 'tweets';
}

export interface ScanResult {
  source: ScanSource;
  posts: TwitterPost[];
  mediaCount: number;
  oldest?: Dayjs;
  newest?: Dayjs;
  status: 'scanning' | 'complete' | 'partial' | 'failed' | 'stopped';
  message?: string;
}

export function emptyScan(source: ScanSource): ScanResult {
  return { source, posts: [], mediaCount: 0, status: 'scanning' };
}

export async function scanMedia(
  author: TwitterUser | undefined,
  source: ScanSource,
  signal: AbortSignal,
  onProgress: (result: ScanResult) => void,
): Promise<ScanResult> {
  const result = emptyScan(source);
  const maxPagesWithoutProgress = source === 'medias' ? 3 : 10;
  const fetchPage = (cursor?: string) => {
    if (!needsScanAuthor(source)) return getCollectionPage(source, cursor);
    if (!author) throw new Error('缺少待扫描作者');
    const getPage = source === 'medias' ? getUserMedias : getUserTweets;
    return getPage(author.id, cursor);
  };
  const posts = new Map<string, TwitterPost>();
  const mediaIds = new Set<string>();
  const seenPostIds = new Set<string>();
  const seenCursors = new Set<string>();
  const snapshot = () => ({ ...result, posts: Array.from(posts.values()) });
  let cursor: string | undefined;
  let receivedPage = false;
  let pagesWithoutProgress = 0;

  while (!signal.aborted) {
    let page: TimelinePage;
    try {
      page = await fetchPage(cursor);
    } catch (error) {
      if (signal.aborted) break;
      result.status = receivedPage ? 'partial' : 'failed';
      result.message =
        error instanceof XRequestError
          ? error.message
          : '扫描请求失败，请稍后重试。';
      return snapshot();
    }
    if (signal.aborted) break;

    receivedPage = true;
    const previousMediaCount = result.mediaCount;
    const previousPostCount = seenPostIds.size;
    for (const post of page.twitterPosts) {
      seenPostIds.add(post.id);
      const date = post.createdAt;
      if (date?.isValid()) {
        if (!result.oldest || date.isBefore(result.oldest))
          result.oldest = date;
        if (!result.newest || date.isAfter(result.newest)) result.newest = date;
      }

      const newMedias = (post.medias ?? []).filter((media) => {
        if (!media.id || mediaIds.has(media.id)) return false;
        mediaIds.add(media.id);
        return true;
      });
      if (newMedias.length === 0) continue;

      const existing = posts.get(post.id);
      posts.set(post.id, {
        ...post,
        user: needsScanAuthor(source) && author ? author : post.user,
        createdAt: existing?.createdAt ?? post.createdAt,
        medias: [...(existing?.medias ?? []), ...newMedias],
      });
      result.mediaCount += newMedias.length;
    }

    if (!page.cursor || seenCursors.has(page.cursor)) {
      result.status = 'complete';
      return snapshot();
    }

    const madeProgress =
      result.mediaCount > previousMediaCount ||
      (!needsScanAuthor(source) && seenPostIds.size > previousPostCount);
    if (madeProgress) {
      pagesWithoutProgress = 0;
    } else {
      pagesWithoutProgress++;
      if (pagesWithoutProgress >= maxPagesWithoutProgress) {
        if (needsScanAuthor(source)) {
          result.status = 'complete';
        } else {
          result.status = 'partial';
          result.message = `连续 ${maxPagesWithoutProgress} 页没有新结果，后续页面可能还有结果。`;
        }
        return snapshot();
      }
    }

    seenCursors.add(page.cursor);
    cursor = page.cursor;
    onProgress(snapshot());
  }

  result.status = 'stopped';
  return snapshot();
}

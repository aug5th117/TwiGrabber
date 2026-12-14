import MediaType from '../enums/MediaType';
import { CreateDownloadTaskParams } from '../interfaces/CreationTask';
import { DownloadFilter } from '../interfaces/DownloadFilter';
import { TwitterPost } from '../interfaces/TwitterPost';
import { getDownloadUrl } from './utils';

export const undatedMonth = 'undated';
export const allMediaTypes = [MediaType.Photo, MediaType.Video, MediaType.Gif];

export function orderByPostDate<T extends CreateDownloadTaskParams>(
  items: T[],
) {
  const time = ({ post }: T) =>
    post.createdAt?.isValid()
      ? post.createdAt.valueOf()
      : Number.MAX_SAFE_INTEGER;
  return [...items].sort((left, right) => time(left) - time(right));
}

export function listPostMedia(
  posts: TwitterPost[],
): CreateDownloadTaskParams[] {
  return posts.flatMap((post) =>
    (post.medias ?? []).map((media) => ({ post, media })),
  );
}

export function prepareMediaFilter(posts: TwitterPost[]) {
  const months = new Set<string>();
  const years = new Map<string, Set<string>>();
  const items: (CreateDownloadTaskParams & { month: string })[] = [];
  let unavailableCount = 0;

  for (const item of listPostMedia(posts)) {
    try {
      new URL(getDownloadUrl(item.media));
    } catch {
      unavailableCount++;
      continue;
    }

    const date = item.post.createdAt;
    const month = date?.isValid() ? date.format('YYYY-MM') : undatedMonth;
    items.push({ ...item, month });
    if (months.has(month)) continue;

    months.add(month);
    if (month === undatedMonth) continue;

    const year = month.slice(0, 4);
    const yearMonths = years.get(year) ?? new Set<string>();
    yearMonths.add(month);
    years.set(year, yearMonths);
  }

  return {
    items,
    months: [...months],
    years: Array.from(years, ([year, months]) => ({
      year,
      months: [...months].sort(),
    })).sort((a, b) => b.year.localeCompare(a.year)),
    hasUndated: months.has(undatedMonth),
    unavailableCount,
  };
}

export function filterDownloadMedia(
  items: ReturnType<typeof prepareMediaFilter>['items'],
  { months, mediaTypes }: DownloadFilter,
) {
  const selectedMonths = new Set(months);
  const selectedTypes = new Set(mediaTypes);
  const counts: Record<MediaType, number> = {
    [MediaType.Photo]: 0,
    [MediaType.Video]: 0,
    [MediaType.Gif]: 0,
  };
  const selected: CreateDownloadTaskParams[] = [];

  for (const { month, post, media } of items) {
    if (!selectedMonths.has(month)) continue;
    counts[media.type]++;
    if (selectedTypes.has(media.type)) selected.push({ post, media });
  }

  return { counts, selected };
}

import MediaType from '../enums/MediaType';
import { TwitterMedia } from '../interfaces/TwitterMedia';

function getHttpUrl(value?: string) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

export function getDownloadUrls(media: TwitterMedia): string[] {
  if (media.type === MediaType.Photo) {
    const url = getHttpUrl(media.url);
    if (!url) throw new Error('图片没有下载链接');
    return ['orig', 'large', 'medium', 'small'].map((size) => {
      url.searchParams.set('name', size);
      return url.href;
    });
  }

  if (media.type === MediaType.Video) {
    const variants = (media.videoInfo?.variants ?? [])
      .flatMap(({ contentType, url, bitrate }) => {
        const source = getHttpUrl(url);
        const isMp4 = contentType
          ? contentType.toLowerCase() === 'video/mp4'
          : /\.mp4$/i.test(source?.pathname ?? '');
        return source && isMp4
          ? [{ url: source.href, bitrate: bitrate ?? 0 }]
          : [];
      })
      .sort((a, b) => b.bitrate - a.bitrate);
    if (!variants.length) throw new Error('视频没有可直接下载的 MP4 版本');
    return [...new Set(variants.map(({ url }) => url))];
  }

  if (media.type === MediaType.Gif) {
    const url = getHttpUrl(media.videoInfo?.url);
    if (!url) throw new Error('GIF 没有下载链接');
    return [url.href];
  }

  throw new Error(`无法获取该媒体类型的下载链接 ${media}`);
}

export function getDownloadUrl(media: TwitterMedia): string {
  return getDownloadUrls(media)[0];
}

export function getMediaExtension(media: TwitterMedia, downloadUrl: string) {
  if (media.type !== MediaType.Photo) return '.mp4';
  const url = new URL(downloadUrl);
  const format =
    url.searchParams.get('format') ?? url.pathname.match(/\.([^./]+)$/)?.[1];
  const extension = format?.toLowerCase();
  return extension && /^(jpe?g|png|webp|gif|avif)$/.test(extension)
    ? `.${extension}`
    : '.jpg';
}

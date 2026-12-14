import { localizeDiagnostic, useTranslation } from '../../i18n';
import { App, Pagination } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { CollectionSource } from '../../constants/scan-sources';
import MediaType from '../../enums/MediaType';
import { CreateDownloadTaskParams } from '../../interfaces/CreationTask';
import { useDownloadStore } from '../../stores/download';
import { buildPostUrl } from '../../twitter/url';
import { GridViewItemActions } from './GridViewItemActions';

const pageSize = 48;
const downloadLabels = {
  [MediaType.Photo]: '下载图片',
  [MediaType.Video]: '下载视频',
  [MediaType.Gif]: '下载 GIF（视频）',
};

export function PostListGridView({
  items,
  collectionSource,
}: {
  items: CreateDownloadTaskParams[];
  collectionSource?: CollectionSource;
}) {
  const t = useTranslation();

  const { message } = App.useApp();
  const [page, setPage] = useState(1);
  const createDownloadTask = useDownloadStore(
    (state) => state.createDownloadTask,
  );
  const visiblePage = Math.min(
    page,
    Math.max(1, Math.ceil(items.length / pageSize)),
  );
  const first = (visiblePage - 1) * pageSize;

  return (
    <>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
        {items.slice(first, first + pageSize).map(({ media, post }) => (
          <li
            key={media.id}
            className="group relative h-48 overflow-hidden rounded-lg bg-neutral-100"
          >
            {media.url && (
              <img
                alt={t('媒体缩略图')}
                src={`${media.url}?format=jpg&name=small`}
                loading="lazy"
                className="object-cover w-full h-full"
              />
            )}
            {media.type !== MediaType.Photo && (
              <span className="absolute right-2 bottom-2 text-white bg-black/60 rounded-sm px-1 text-sm">
                {media.type === MediaType.Gif
                  ? 'GIF'
                  : media.videoInfo?.duration
                    ? dayjs.duration(media.videoInfo.duration).format('mm:ss')
                    : t('视频')}
              </span>
            )}
            <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
              <GridViewItemActions
                actions={[
                  {
                    name: t('打开帖子'),
                    href: buildPostUrl(post.user.screenName, post.id),
                  },
                  {
                    name: t(downloadLabels[media.type]),
                    onClick: async () => {
                      try {
                        const queued = await createDownloadTask(
                          { post, media },
                          collectionSource,
                        );
                        if (queued) message.success(t('已添加到下载队列'));
                        else message.info(t('已跳过同名文件'));
                      } catch (error) {
                        message.error(
                          t(
                            '创建下载任务失败：{1}',
                            localizeDiagnostic(
                              t,
                              error instanceof Error
                                ? error.message
                                : String(error),
                            ),
                          ),
                        );
                      }
                    },
                  },
                ]}
              />
            </div>
          </li>
        ))}
      </ul>
      {items.length > pageSize && (
        <Pagination
          className="mt-4"
          current={visiblePage}
          pageSize={pageSize}
          total={items.length}
          showSizeChanger={false}
          onChange={setPage}
        />
      )}
    </>
  );
}

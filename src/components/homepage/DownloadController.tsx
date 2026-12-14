import { localizeDiagnostic, useTranslation } from '../../i18n';
import { CaretDownOutlined, CaretRightOutlined } from '@ant-design/icons';
import { App, Button, Checkbox } from 'antd';
import { useId, useMemo, useState } from 'react';
import MediaType from '../../enums/MediaType';
import { CollectionSource } from '../../constants/scan-sources';
import { TwitterPost } from '../../interfaces/TwitterPost';
import { useDownloadStore } from '../../stores/download';
import { useHomepageStore } from '../../stores/homepage';
import { useSettingsStore } from '../../stores/settings';
import {
  renderDownloadFileName,
  renderDownloadFolder,
} from '../../utils/file-name-template';
import {
  allMediaTypes,
  filterDownloadMedia,
  orderByPostDate,
  prepareMediaFilter,
  undatedMonth,
} from '../../twitter/media-filter';
import { PostListGridView } from './PostListGridView';
import { SavePathSelector } from '../settings/SavePathSelector';

const mediaLabels = {
  [MediaType.Photo]: '图片',
  [MediaType.Video]: '视频',
  [MediaType.Gif]: 'GIF',
};

export function DownloadController({
  posts,
  collectionSource,
}: {
  posts: TwitterPost[];
  collectionSource?: CollectionSource;
}) {
  const t = useTranslation();
  const language = useSettingsStore((state) => state.language);
  const monthFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language, { month: 'short', timeZone: 'UTC' }),
    [language],
  );

  const { message } = App.useApp();
  const { filter, setFilter } = useHomepageStore();
  const createCreationTask = useDownloadStore(
    (state) => state.createCreationTask,
  );
  const { saveDirBase, dirTemplate, fileNameTemplate, convertAnimatedGif } =
    useSettingsStore((state) => state.download);
  const monthGroupsId = useId();
  const available = useMemo(() => prepareMediaFilter(posts), [posts]);
  const { months, mediaTypes } = filter ?? {
    months: available.months,
    mediaTypes: allMediaTypes,
  };
  const checkedMonths = useMemo(() => new Set(months), [months]);
  const { counts, selected } = useMemo(() => {
    const result = filterDownloadMedia(available.items, { months, mediaTypes });
    return {
      counts: result.counts,
      selected: collectionSource
        ? orderByPostDate(result.selected)
        : result.selected,
    };
  }, [available.items, months, mediaTypes, collectionSource]);
  const sample = selected[0];
  const preview =
    sample &&
    [
      renderDownloadFolder(dirTemplate, sample),
      renderDownloadFileName(fileNameTemplate, sample, convertAnimatedGif),
    ]
      .filter(Boolean)
      .join('\\');
  const [expandedYears, setExpandedYears] = useState(() => new Set<string>());
  const [starting, setStarting] = useState(false);

  const updateMonths = (changes: string[], checked: boolean) => {
    const nextMonths = new Set(months);
    for (const month of changes) {
      if (checked) nextMonths.add(month);
      else nextMonths.delete(month);
    }
    setFilter({ months: [...nextMonths], mediaTypes });
  };

  const toggleYear = (year: string) => {
    setExpandedYears((current) => {
      const next = new Set(current);
      if (next.has(year)) next.delete(year);
      else next.add(year);
      return next;
    });
  };

  const onStartDownload = async () => {
    if (selected.length === 0 || !saveDirBase) return;
    setStarting(true);
    try {
      const origin = collectionSource
        ? { source: collectionSource }
        : { source: 'author' as const, user: selected[0].post.user };
      await createCreationTask(origin, selected);
      message.success(
        t(
          '已提交 {1} 个媒体，可在「下载 → 下载管理」查看进度',
          selected.length,
        ),
      );
    } catch (error) {
      message.error(
        t('创建下载任务失败：{1}', localizeDiagnostic(t, String(error))),
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <section
        aria-labelledby={`${monthGroupsId}-title`}
        className="rounded-xl border border-neutral-200 bg-white p-4 lg:p-5"
      >
        <h2
          id={`${monthGroupsId}-title`}
          className="mb-4 text-base font-semibold text-black"
        >
          {t('筛选媒体')}
        </h2>
        {available.unavailableCount > 0 && (
          <p className="mb-3 text-sm text-gray-600">
            {t('{1} 个媒体暂无可用的下载链接。', available.unavailableCount)}
          </p>
        )}
        {available.months.length > 0 && (
          <>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <fieldset className="min-w-0">
                <legend className="font-medium text-sm mb-2">
                  {t('发帖年月')}
                </legend>
                <div className="max-h-64 divide-y divide-neutral-200 overflow-auto rounded-lg border border-neutral-200 bg-neutral-50">
                  {available.years.map(({ year, months }) => {
                    const checkedCount = months.filter((month) =>
                      checkedMonths.has(month),
                    ).length;
                    const expanded = expandedYears.has(year);
                    const groupId = `${monthGroupsId}-${year}`;
                    return (
                      <div key={year} className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Button
                            type="text"
                            size="small"
                            icon={
                              expanded ? (
                                <CaretDownOutlined />
                              ) : (
                                <CaretRightOutlined />
                              )
                            }
                            aria-label={t(
                              '{1} {2} 年月份',
                              expanded ? t('收起') : t('展开'),
                              year,
                            )}
                            aria-expanded={expanded}
                            aria-controls={groupId}
                            onClick={() => toggleYear(year)}
                          />
                          <Checkbox
                            checked={checkedCount === months.length}
                            indeterminate={
                              checkedCount > 0 && checkedCount < months.length
                            }
                            onChange={(event) =>
                              updateMonths(months, event.target.checked)
                            }
                          >
                            {t('{1} 年', year)}
                          </Checkbox>
                        </div>
                        <div id={groupId} hidden={!expanded}>
                          <div className="flex flex-wrap gap-x-4 gap-y-2 ml-8 mt-2 mb-1">
                            {months.map((month) => (
                              <Checkbox
                                key={month}
                                checked={checkedMonths.has(month)}
                                onChange={(event) =>
                                  updateMonths([month], event.target.checked)
                                }
                              >
                                {monthFormatter.format(
                                  new Date(`${month}-01T00:00:00Z`),
                                )}
                              </Checkbox>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {available.hasUndated && (
                    <div className="px-3 py-2 pl-11">
                      <Checkbox
                        checked={checkedMonths.has(undatedMonth)}
                        onChange={(event) =>
                          updateMonths([undatedMonth], event.target.checked)
                        }
                      >
                        {t('发帖日期未知')}
                      </Checkbox>
                    </div>
                  )}
                </div>
              </fieldset>
              <fieldset className="min-w-0">
                <legend className="font-medium text-sm mb-2">
                  {t('媒体类型')}
                </legend>
                <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5">
                  <Checkbox.Group
                    value={mediaTypes}
                    onChange={(mediaTypes) => setFilter({ months, mediaTypes })}
                    options={allMediaTypes.map((type) => ({
                      value: type,
                      label: `${t(mediaLabels[type])} (${counts[type]})`,
                    }))}
                    className="gap-y-2"
                  />
                </div>
              </fieldset>
            </div>
            <div className="mt-4 border-t border-neutral-200 pt-4">
              <label
                htmlFor={`${monthGroupsId}-destination`}
                className="block font-medium text-sm mb-2"
              >
                {t('保存目录')}
              </label>
              <SavePathSelector
                id={`${monthGroupsId}-destination`}
                value={saveDirBase}
              />
              {preview && (
                <p className="mt-2 break-all text-xs leading-relaxed text-neutral-600">
                  {t('首个文件预览 · {1}', preview)}
                </p>
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
              <span role="status" className="text-sm text-neutral-600">
                {t('已选择 {1} 个媒体', selected.length)}
              </span>
              <Button
                type="primary"
                loading={starting}
                disabled={selected.length === 0 || !saveDirBase}
                onClick={onStartDownload}
              >
                {t('开始下载')}
              </Button>
            </div>
          </>
        )}
      </section>
      {selected.length > 0 && (
        <section className="mt-4" aria-label={t('筛选结果预览')}>
          <PostListGridView
            key={`${months.join(',')}|${mediaTypes.join(',')}`}
            items={selected}
            collectionSource={collectionSource}
          />
        </section>
      )}
    </>
  );
}

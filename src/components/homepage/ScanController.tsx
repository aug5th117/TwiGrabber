import { localizeDiagnostic, useTranslation } from '../../i18n';
import { Alert, Button, Radio } from 'antd';
import { scanSourceLabels, ScanSource } from '../../constants/scan-sources';
import { useHomepageStore } from '../../stores/homepage';
import { needsScanAuthor } from '../../twitter/scan';
import { useXSession } from '../../twitter/session';
import { HelpTooltip } from '../HelpTooltip';

const descriptions: Record<ScanSource, string> = {
  medias: '直接扫描作者的 Media 时间线，通常更快，可能遗漏较早的媒体。',
  tweets: '从作者的 Posts 时间线查找附件，可能找到更早的媒体，扫描通常较慢。',
  bookmarks: '扫描当前登录账号的 Bookmarks，按原帖的发帖日期和媒体类型筛选。',
  likes: '扫描当前登录账号的 Likes，按原帖的发帖日期和媒体类型筛选。',
};

const sourceOrder: ScanSource[] = ['medias', 'tweets', 'bookmarks', 'likes'];

export function ScanSourcePicker() {
  const t = useTranslation();

  const { source, setSource, scan, userInfo } = useHomepageStore();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-sm font-semibold text-neutral-900">
        {t('扫描来源')}
      </legend>
      <Radio.Group
        name="scan-source"
        value={source}
        onChange={(event) => setSource(event.target.value)}
        disabled={userInfo.loading || scan?.status === 'scanning'}
        className="!flex flex-wrap gap-2"
      >
        {sourceOrder.map((value) => {
          const label = scanSourceLabels[value];
          return (
            <div
              key={value}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 ${source === value ? 'border-neutral-400 bg-neutral-100' : 'border-neutral-200 bg-white hover:border-neutral-400'}`}
            >
              <Radio value={value} className="!me-0">
                {label}
              </Radio>
              <HelpTooltip
                label={t('{1} 来源说明', label)}
                description={t(descriptions[value])}
              />
            </div>
          );
        })}
      </Radio.Group>
    </fieldset>
  );
}

export function ScanController() {
  const t = useTranslation();

  const { scan, startScan, stopScan, source } = useHomepageStore();
  const signedIn = useXSession((state) => state.status === 'authenticated');
  const scanning = scan?.status === 'scanning';

  return (
    <section
      aria-label={t('媒体扫描')}
      className="space-y-3 border-t border-neutral-200 pt-4"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="primary"
          onClick={startScan}
          disabled={!signedIn || scanning}
        >
          {t(
            scan && !scanning ? '重新扫描 {1}' : '扫描 {1}',
            scanSourceLabels[source],
          )}
        </Button>
        {scanning && <Button onClick={stopScan}>{t('停止扫描')}</Button>}
        {!signedIn && !needsScanAuthor(source) && !scan && (
          <span className="text-sm text-gray-600">{t('请先登录 X')}</span>
        )}
      </div>
      {scan && (
        <>
          <p role="status" className="text-sm font-medium text-neutral-900">
            {t(
              scanning
                ? '正在扫描，已找到 {1} 个媒体。'
                : scan.status === 'stopped'
                  ? '已停止，已找到 {1} 个媒体。'
                  : '已找到 {1} 个媒体。',
              scan.mediaCount,
            )}
          </p>
          {scan.status !== 'scanning' && (
            <p className="text-xs leading-relaxed text-neutral-600">
              {t('扫描来源为 {1}。', scanSourceLabels[scan.source])}
              {scan.oldest && scan.newest && (
                <>
                  {' '}
                  {t(
                    '已读取的发帖日期 {1} 至 {2}。',
                    scan.oldest.format('YYYY-MM-DD'),
                    scan.newest.format('YYYY-MM-DD'),
                  )}
                </>
              )}
            </p>
          )}
          {(scan.status === 'partial' || scan.status === 'failed') && (
            <Alert
              showIcon
              type={scan.status === 'failed' ? 'error' : 'warning'}
              message={
                scan.status === 'failed'
                  ? t('扫描失败')
                  : t('扫描中断，已保留当前结果。')
              }
              description={scan.message && localizeDiagnostic(t, scan.message)}
            />
          )}
        </>
      )}
    </section>
  );
}

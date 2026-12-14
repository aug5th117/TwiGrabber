import { localizeDiagnostic, useTranslation } from '../i18n';
/* eslint-disable react/prop-types */
import { Avatar, Button, Input, Space, App } from 'antd';
import React, { useMemo } from 'react';
import { PageHeader } from '../components/PageHeader';
import { PostListGridView } from '../components/homepage/PostListGridView';
import {
  ScanController,
  ScanSourcePicker,
} from '../components/homepage/ScanController';
import { DownloadController } from '../components/homepage/DownloadController';
import { useAppStateStore } from '../stores/app-state';
import { useHomepageStore } from '../stores/homepage';
import { listPostMedia } from '../twitter/media-filter';
import { needsScanAuthor } from '../twitter/scan';
import { useXSession, XRequestError } from '../twitter/session';
import { buildUserUrl, parseAuthorInput } from '../twitter/url';

export const Homepage: React.FC = () => {
  const t = useTranslation();

  const { message } = App.useApp();
  const { keyword, setKeyword, userInfo, loadUser, scan, source } =
    useHomepageStore();
  const authorSource = needsScanAuthor(source);
  const collectionSource = authorSource ? undefined : source;
  const scanningItems = useMemo(
    () => (scan?.status === 'scanning' ? listPostMedia(scan.posts) : []),
    [scan],
  );
  const signedIn = useXSession((state) => state.status === 'authenticated');
  const { searchHistory, addSearchHistory, clearSearchHistory } =
    useAppStateStore((s) => ({
      searchHistory: s.searchHistory,
      addSearchHistory: s.addSearchHistory,
      clearSearchHistory: s.clearSearchHistory,
    }));

  const startSearch = async (input: string) => {
    if (!signedIn || userInfo.loading || !input.trim()) return;
    const sn = parseAuthorInput(input);
    if (!sn) {
      message.error(
        t('请输入 x.com 或 twitter.com 的作者主页链接，或输入 @用户名。'),
      );
      return;
    }

    try {
      if (await loadUser(sn)) addSearchHistory(sn);
    } catch (error) {
      message.error(
        error instanceof XRequestError
          ? localizeDiagnostic(t, error.message)
          : t('作者查询失败，请稍后重试。'),
      );
    }
  };

  return (
    <div className="pb-6">
      <PageHeader />
      <div className="space-y-4">
        <section
          aria-label={t('扫描设置')}
          className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 lg:p-5"
        >
          <ScanSourcePicker />
          {authorSource && (
            <section aria-label={t('搜索用户')}>
              <Space.Compact block>
                <Input
                  type="search"
                  autoComplete="search"
                  aria-label={t('作者主页链接或用户名')}
                  disabled={userInfo.loading || !signedIn}
                  onPressEnter={() => startSearch(keyword)}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={
                    signedIn
                      ? t('输入 x.com 或 twitter.com 作者主页链接')
                      : t('请先登录 X，再查询作者')
                  }
                />
                <Button
                  disabled={!keyword.trim() || !signedIn}
                  loading={userInfo.loading}
                  onClick={() => startSearch(keyword)}
                  type="primary"
                >
                  {t('查询作者')}
                </Button>
                {userInfo.loading && (
                  <span className="sr-only" role="status">
                    {t('加载用户信息中')}
                  </span>
                )}
              </Space.Compact>
              {searchHistory.length > 0 && (
                <section
                  aria-label={t('搜索历史')}
                  className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600"
                >
                  <span className="shrink-0 font-medium">{t('搜索历史')}</span>
                  <ul className="flex max-h-24 min-w-0 flex-wrap gap-1 overflow-y-auto">
                    {searchHistory.map((sn) => (
                      <li key={sn}>
                        <Button
                          disabled={userInfo.loading || !signedIn}
                          type="text"
                          size="small"
                          className="!bg-neutral-100"
                          onClick={() => {
                            setKeyword(sn);
                            startSearch(sn);
                          }}
                        >
                          <span className="sr-only">{t('搜索')}</span>
                          {sn}
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <Button
                    type="link"
                    size="small"
                    onClick={clearSearchHistory}
                    className="!px-1"
                  >
                    {t('清空')}
                    <span className="sr-only">{t('搜索历史')}</span>
                  </Button>
                </section>
              )}
            </section>
          )}
          {authorSource && userInfo.data && (
            <section
              aria-label={t('用户信息')}
              className="rounded-lg bg-neutral-50"
            >
              <span className="sr-only" role="status">
                {t(
                  '用户信息加载完成，当前搜索用户： {1}',
                  userInfo.data.name || t('未知用户'),
                )}
              </span>
              <a
                title={t('跳转到作者主页')}
                className="flex items-center gap-3 rounded-lg px-3 py-3 text-black hover:bg-neutral-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                href={
                  userInfo.data.screenName
                    ? buildUserUrl(userInfo.data.screenName)
                    : undefined
                }
                target="_blank"
                rel="noreferrer"
              >
                <Avatar
                  src={userInfo.data.avatar}
                  size={36}
                  alt=""
                  className="shrink-0"
                />
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">
                    {userInfo.data.name || t('未知用户')}
                  </p>
                  {userInfo.data.screenName ? (
                    <p className="break-all text-xs text-neutral-600">
                      @{userInfo.data.screenName}
                    </p>
                  ) : undefined}
                </div>
              </a>
            </section>
          )}
          {(!authorSource || userInfo.data) && <ScanController />}
        </section>
        {scan && scan.status !== 'scanning' && scan.mediaCount > 0 && (
          <DownloadController
            posts={scan.posts}
            collectionSource={collectionSource}
          />
        )}
      </div>
      {scanningItems.length > 0 && (
        <section className="mt-4" aria-label={t('内容预览')}>
          <PostListGridView
            key={source}
            items={scanningItems}
            collectionSource={collectionSource}
          />
        </section>
      )}
    </div>
  );
};

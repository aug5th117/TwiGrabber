import { localizeDiagnostic, useTranslation } from './i18n';
/* eslint-disable react/prop-types */
import { CloseCircleFilled, LoadingOutlined } from '@ant-design/icons';
import { ConfigProvider, App as AntApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import jaJP from 'antd/locale/ja_JP';
import React, { useEffect } from 'react';
import { SideBar } from './components/SideBar';
import { ANTD_THEME } from './constants/antd-theme';
import { useBootstrap } from './hooks/useBootstrap';
import { useRunBackgroundTasks } from './hooks/useRunBackgroundTasks';
import { useRouteStore } from './stores/route';
import { useSettingsStore } from './stores/settings';

const locales = { en: enUS, ja: jaJP, 'zh-CN': zhCN };

const AppInternal: React.FC = () => {
  const t = useTranslation();
  const currentRoute = useRouteStore((state) => state.route);

  useRunBackgroundTasks();

  return (
    <div className="bg-white w-full h-full overflow-auto">
      <SideBar />
      <main
        className="w-full overflow-auto transition-all pl-52"
        key={currentRoute?.id}
        aria-label={currentRoute ? t(currentRoute.name) : undefined}
      >
        <div className="mx-auto w-full max-w-6xl px-6 lg:px-9">
          {currentRoute?.element}
        </div>
      </main>
    </div>
  );
};

export const App: React.FC = () => {
  const t = useTranslation();
  const language = useSettingsStore((state) => state.language);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const { ready, error } = useBootstrap();

  return (
    <ConfigProvider
      theme={ANTD_THEME}
      autoInsertSpaceInButton={false}
      locale={locales[language]}
    >
      <AntApp>
        <div className="css-var-r0 select-none text-gray-800 relative w-screen h-screen flex flex-col overflow-hidden">
          {!ready && (
            <div className="w-screen h-screen flex flex-col items-center justify-center">
              {!error && (
                <>
                  <LoadingOutlined className="text-5xl text-ant-color-primary" />
                  <p className="mt-4 text-xl">{t('应用启动中，请稍候...')}</p>
                </>
              )}
              {error && (
                <>
                  <CloseCircleFilled className="text-5xl text-ant-color-error" />
                  <p className="mt-4 text-xl">
                    {t('应用启动失败，请尝试重启应用')}
                  </p>
                  <p className="text-gray-600 mt-2">
                    {localizeDiagnostic(t, error)}
                  </p>
                </>
              )}
            </div>
          )}
          {ready && <AppInternal />}
        </div>
      </AntApp>
    </ConfigProvider>
  );
};

import { useTranslation } from '../i18n';
import { Tabs } from 'antd';
import { PageHeader } from '../components/PageHeader';
import { DownloadHistory } from './DownloadHistory';
import { DownloadManagement } from './DownloadManagement';

export function Downloads() {
  const t = useTranslation();

  const isHistory = ['#download-history', '#downloads/history'].includes(
    location.hash,
  );
  return (
    <section className="flex h-screen flex-col overflow-hidden pb-5">
      <PageHeader />
      <Tabs
        defaultActiveKey={isHistory ? 'history' : 'management'}
        onChange={(tab) => {
          location.hash = `downloads/${tab}`;
        }}
        destroyInactiveTabPane
        className="min-h-0 flex-1 [&>.ant-tabs-content-holder]:overflow-hidden [&>.ant-tabs-content-holder>.ant-tabs-content]:h-full [&>.ant-tabs-content-holder>.ant-tabs-content>.ant-tabs-tabpane]:h-full"
        items={[
          {
            key: 'management',
            label: t('下载管理'),
            children: <DownloadManagement />,
          },
          {
            key: 'history',
            label: t('下载历史'),
            children: (
              <div className="h-full overflow-auto rounded-xl border border-neutral-200">
                <DownloadHistory />
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}

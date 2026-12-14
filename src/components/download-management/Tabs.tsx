import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import React from 'react';
import clsx from 'clsx';
import { useDownloadStore } from '../../stores/download';
import { DownloadList, DownloadListProps } from './DownloadList';

export interface Tab {
  id: string;
  name: string;
  list: Omit<DownloadListProps, 'statusPicker'>;
}

export interface TabsProps {
  tabs: Tab[];
}

export const Tabs: React.FC<TabsProps> = ({ tabs }) => {
  const t = useTranslation();

  const { currentTab, setCurrentTab, downloadTasks } = useDownloadStore(
    (s) => ({
      currentTab: s.currentTab,
      setCurrentTab: s.setCurrentTab,
      downloadTasks: s.downloadTasks,
    }),
  );

  const activeTab = tabs.find((tab) => tab.id === currentTab) ?? tabs[0];
  const statusPicker = (
    <fieldset className="min-w-0">
      <legend className="sr-only">{t('下载任务状态')}</legend>
      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-neutral-50 p-1">
        {tabs.map((tab) => {
          const active = tab.id === activeTab.id;
          const count = downloadTasks.filter(tab.list.filter).length;
          return (
            <label key={tab.id} className="cursor-pointer">
              <input
                type="radio"
                name="download-status"
                value={tab.id}
                checked={active}
                onChange={() => setCurrentTab(tab.id)}
                className="peer sr-only"
              />
              <span
                className={clsx(
                  'inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-sm leading-5 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1',
                  active
                    ? 'border-neutral-300 bg-neutral-200 font-semibold text-black'
                    : 'border-transparent text-neutral-600 hover:bg-neutral-100 hover:text-black',
                )}
              >
                {tab.name}
                <span className="rounded bg-white px-1.5 text-xs tabular-nums text-neutral-600">
                  {count}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <section
      aria-label={activeTab.name}
      className="h-full min-h-0 rounded-xl border border-neutral-200 bg-white"
    >
      <DownloadList {...activeTab.list} statusPicker={statusPicker} />
    </section>
  );
};

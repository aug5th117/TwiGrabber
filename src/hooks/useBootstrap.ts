import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { useAppStateStore } from '../stores/app-state';
import { useSettingsStore } from '../stores/settings';
import { aria2 } from '../utils/aria2';

export function useBootstrap() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      interface BootConfig {
        name: string;
        fn: () => Promise<void>;
      }
      const flows: BootConfig[] = [
        {
          name: 'app-state',
          async fn() {
            try {
              const saveDirBase = await invoke<string>('prepare_x_storage');
              await Promise.all([
                useAppStateStore.persist.rehydrate(),
                useSettingsStore.persist.rehydrate(),
              ]);
              useSettingsStore.setState((state) => ({
                download: { ...state.download, saveDirBase },
              }));
            } catch (error) {
              throw new Error(`无法准备便携数据目录：${String(error)}`);
            }
          },
        },
        {
          name: 'aria',
          async fn() {
            try {
              await aria2.bootstrap(
                useSettingsStore.getState().download.saveDirBase,
              );
            } catch (err) {
              log.error(err);
              throw new Error('启动 Aria 失败 ');
            }
          },
        },
      ];

      for (const item of flows) {
        try {
          log.info(`Boot ${item.name}`);
          await item.fn();
        } catch (err: any) {
          log.error(`UI Boot error name=${item.name}`, err);
          setError(typeof err === 'string' ? err : err?.message);
          return;
        }
      }

      setReady(true);
    })();
  }, []);

  return { ready, error };
}

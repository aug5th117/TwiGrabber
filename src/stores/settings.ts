import * as R from 'ramda';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Language, languageOptions } from '../constants/languages';
import {
  CURRENT_SETTINGS_VERSION,
  DEFAULT_SETTINGS,
} from '../constants/settings';
import { Settings } from '../interfaces/Settings';
import { createTauriFileStorage } from './persist/tauri-file-storage';

export interface SettingsStore extends Settings {
  setLanguage: (language: Language) => void;
  update: (settings: Settings) => void;
  updateOne: <T>(name: string, key: string, value: T) => Promise<void>;
}

export const useSettingsStore = create(
  persist<SettingsStore, [], [], Settings>(
    (set, get) => ({
      ...DEFAULT_SETTINGS,
      setLanguage: (language) => set({ language }),
      update: (settings) => {
        set(settings);
      },
      updateOne: async (name, key, value) => {
        const store = get();
        const newSettings = R.assocPath([name, key], value)(store) as Settings;
        store.update(newSettings);
        log.info('UpdateSettings', `${name}.${key}`);
      },
    }),
    {
      name: 'settings',
      version: CURRENT_SETTINGS_VERSION,
      storage: createTauriFileStorage(),
      skipHydration: true,
      partialize: ({ language, proxy, download }) => ({
        language,
        proxy,
        download: { ...download, saveDirBase: '' },
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<Settings> | undefined;
        return {
          ...current,
          language:
            languageOptions.find(({ value }) => value === saved?.language)
              ?.value ?? current.language,
          proxy: { ...current.proxy, ...saved?.proxy },
          download: {
            ...current.download,
            ...saved?.download,
            saveDirBase: current.download.saveDirBase,
          },
        };
      },
      migrate(state: any, version) {
        if (version === 1) {
          delete state.download.savePath;
        }

        return state;
      },
    },
  ),
);

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createTauriFileStorage } from './persist/tauri-file-storage';

export interface AppStateStore {
  searchHistory: string[];
  addSearchHistory: (keyword: string) => void;
  clearSearchHistory: () => void;

  systemProxyUrl: string;
  setSystemProxyUrl: (url: string) => void;
}

export const useAppStateStore = create<AppStateStore>()(
  persist(
    (set, get) => ({
      searchHistory: [],
      addSearchHistory: (keyword) => {
        const history = get().searchHistory;
        const existsIndex = history.findIndex(
          (v) => v === keyword.toLowerCase(),
        );

        if (existsIndex >= 0) {
          history.splice(existsIndex, 1);
        }

        history.unshift(keyword.toLowerCase());
        set({ searchHistory: history });
      },
      clearSearchHistory: () => set({ searchHistory: [] }),
      systemProxyUrl: '',
      setSystemProxyUrl: (url) => {
        set({ systemProxyUrl: url });
      },
    }),
    {
      name: 'app-state',
      storage: createTauriFileStorage(),
      version: 1,
      skipHydration: true,
      partialize: ({ searchHistory, systemProxyUrl }) => ({
        searchHistory,
        systemProxyUrl,
      }),
      merge: (persisted, current) => {
        const saved = persisted as Partial<AppStateStore> | undefined;
        return {
          ...current,
          searchHistory: saved?.searchHistory ?? current.searchHistory,
          systemProxyUrl: saved?.systemProxyUrl ?? current.systemProxyUrl,
        };
      },
    },
  ),
);

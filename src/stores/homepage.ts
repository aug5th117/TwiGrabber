import { create } from 'zustand';
import { ScanSource } from '../constants/scan-sources';
import { DownloadFilter } from '../interfaces/DownloadFilter';
import { TwitterUser } from '../interfaces/TwitterUser';
import { getUser } from '../twitter/author';
import {
  emptyScan,
  needsScanAuthor,
  scanMedia,
  ScanResult,
} from '../twitter/scan';
import { useXSession } from '../twitter/session';

export interface UserInfoRequest {
  data?: TwitterUser;
  loading: boolean;
}

interface HomepageStore {
  keyword: string;
  setKeyword: (keyword: string) => void;
  filter?: DownloadFilter;
  setFilter: (filter: DownloadFilter) => void;
  userInfo: UserInfoRequest;
  loadUser: (screenName: string) => Promise<boolean>;
  clearUser: () => void;
  source: ScanSource;
  setSource: (source: ScanSource) => void;
  scan?: ScanResult;
  startScan: () => Promise<void>;
  stopScan: () => void;
}

let authorRequest = new AbortController();
let scanRequest = new AbortController();

export const useHomepageStore = create<HomepageStore>((set, get) => ({
  keyword: '',
  setKeyword: (keyword) => set({ keyword }),
  setFilter: (filter) => set({ filter }),
  userInfo: { loading: false },
  source: 'medias',
  setSource: (source) => {
    const current = get();
    if (
      current.source === source ||
      current.userInfo.loading ||
      current.scan?.status === 'scanning'
    )
      return;
    set({ source, scan: undefined, filter: undefined });
  },

  loadUser: async (screenName) => {
    scanRequest.abort();
    authorRequest.abort();
    authorRequest = new AbortController();
    const { signal } = authorRequest;

    set({ userInfo: { loading: true }, scan: undefined, filter: undefined });
    try {
      const data = await getUser(screenName);
      if (signal.aborted) return false;
      set({ userInfo: { data, loading: false } });
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      set({ userInfo: { loading: false } });
      throw error;
    }
  },

  clearUser: () => {
    authorRequest.abort();
    scanRequest.abort();
    set({ userInfo: { loading: false }, scan: undefined, filter: undefined });
  },

  startScan: async () => {
    const { userInfo, source, scan } = get();
    if (
      (needsScanAuthor(source) && !userInfo.data) ||
      scan?.status === 'scanning' ||
      useXSession.getState().status !== 'authenticated'
    )
      return;

    scanRequest = new AbortController();
    const { signal } = scanRequest;
    set({ scan: emptyScan(source), filter: undefined });
    const result = await scanMedia(
      needsScanAuthor(source) ? userInfo.data : undefined,
      source,
      signal,
      (scan) => {
        if (!signal.aborted) set({ scan });
      },
    );
    if (!signal.aborted) set({ scan: result });
  },

  stopScan: () => {
    const { scan } = get();
    if (scan?.status !== 'scanning') return;
    scanRequest.abort();
    set({ scan: { ...scan, status: 'stopped' } });
  },
}));

useXSession.subscribe((session, previous) => {
  const homepage = useHomepageStore.getState();
  if (session.status === 'expired' && homepage.scan) return;
  if (session.account !== previous.account || previous.status === 'expired') {
    homepage.clearUser();
  }
});

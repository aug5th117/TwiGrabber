import { useEffect } from 'react';
import { getSystemProxy } from '../../ipc/network';
import { useAppStateStore } from '../../stores/app-state';
import { useSettingsStore } from '../../stores/settings';

export function usePollSystemProxyUrl() {
  const enabled = useSettingsStore(
    ({ proxy }) => proxy.enable && proxy.useSystem,
  );

  useEffect(() => {
    if (!enabled) return;

    let active = true;
    let timeoutId: number | undefined;

    const poll = async () => {
      try {
        const url = await getSystemProxy();
        const state = useAppStateStore.getState();
        if (active && url !== state.systemProxyUrl) {
          state.setSystemProxyUrl(url);
        }
      } catch (error) {
        if (active) log.error('Get system proxy failed', error);
      }
      if (active) {
        timeoutId = window.setTimeout(poll, 1000);
      }
    };

    void poll();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [enabled]);
}

import { invoke } from '@tauri-apps/api/core';

export function showInFolder(path: string, isFile = false): Promise<boolean> {
  return invoke('open_download_location', { path, isFile });
}

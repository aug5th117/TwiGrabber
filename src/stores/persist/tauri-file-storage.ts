import { BaseDirectory } from '@tauri-apps/api/path';
import * as fs from '@tauri-apps/plugin-fs';
import { PersistStorage, StorageValue } from 'zustand/middleware';

const portableData = { baseDir: BaseDirectory.AppData };

export function createTauriFileStorage<T>(): PersistStorage<T> {
  return {
    async getItem(name) {
      const file = `${name}.json`;
      if (!(await fs.exists(file, portableData))) return null;
      const text = await fs.readTextFile(file, portableData);
      return JSON.parse(text) as StorageValue<T>;
    },
    async removeItem(name) {
      const file = `${name}.json`;
      if (await fs.exists(file, portableData)) {
        await fs.remove(file, portableData);
      }
    },
    async setItem(name, value) {
      await fs.writeTextFile(
        `${name}.json`,
        JSON.stringify(value, undefined, 2),
        portableData,
      );
    },
  };
}

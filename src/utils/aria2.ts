import { Child, Command } from '@tauri-apps/plugin-shell';
import { invoke } from '@tauri-apps/api/core';
import { EventEmitter } from './event';
import * as R from 'ramda';

export enum AriaStatus {
  Waiting = 'waiting',
  Active = 'active',
  Paused = 'paused',
  Error = 'error',
  Complete = 'complete',
  Removed = 'removed',
}

export type AriaResult = any;
export interface AriaTask {
  gid: AriaGid;
  status: AriaStatus;
  [key: string]: any;
}

export type AriaGid = string;

class Aria2 {
  #ready = false;
  get ready() {
    return this.#ready;
  }
  #secret = crypto.randomUUID();
  #ws?: WebSocket;
  #child?: Child;
  #invokeId = 0;
  #globalOptions: Record<string, string> = {};
  #callbackMap = new Map<number, (data: any) => void>();

  get #tokenParam() {
    return `token:${this.#secret}`;
  }

  #onBeforeUnload = this.#_onBeforeUnload.bind(this);
  #onStderr = this.#_onStderr.bind(this);
  #onWsMessage = this.#_onWsMessage.bind(this);

  onReady = new EventEmitter();
  onDownloadStart = new EventEmitter<string>();
  onDownloadPause = new EventEmitter<string>();
  onDownloadStop = new EventEmitter<string>();
  onDownloadComplete = new EventEmitter<string>();
  onDownloadError = new EventEmitter<string>();
  #log?: ICategoriedLogger;

  async bootstrap(downloadDir: string) {
    if (this.#ready) throw new Error('Aria2 is already ready');

    this.#log = log.category('ARIA');
    const port =
      (import.meta.env.DEV && import.meta.env.VITE_ARIA2_RPC_PORT) ||
      String(await invoke<number>('pick_aria2_port'));
    /**
     * 启动 Aria2c 子进程
     */
    const args = [
      '--no-conf=true',
      '--no-netrc=true',
      '--all-proxy=',
      '--http-proxy=',
      '--https-proxy=',
      '--ftp-proxy=',
      '--no-proxy=',
      '--enable-dht=false',
      '--enable-dht6=false',
      '--enable-rpc',
      '--rpc-secret',
      this.#secret,
      '--rpc-listen-port',
      port,
    ];
    const command = Command.sidecar('binaries/aria2c', args, {
      cwd: downloadDir,
    });
    this.#log?.info('Wait for listening...');
    const listening = new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        command.stdout.removeListener('data', onStdout);
        command.stderr.removeListener('data', onStderr);
        command.removeListener('error', onError);
        command.removeListener('close', onClose);
      };
      const onStdout = (message: string) => {
        if (message.includes('IPv4 RPC: listening on TCP port')) {
          cleanup();
          resolve();
        }
      };
      const onStderr = (message: string) => {
        cleanup();
        reject(new Error(message));
      };
      const onError = (message: string) => onStderr(message);
      const onClose = () => onStderr('Aria2 在启动时退出');
      command.stdout.on('data', onStdout);
      command.stderr.on('data', onStderr);
      command.on('error', onError);
      command.on('close', onClose);
    });
    [this.#child] = await Promise.all([command.spawn(), listening]);

    /**
     * 连接 Websocket
     */
    this.#log.info('Connecting websocket...');
    this.#ws = new WebSocket(`ws://127.0.0.1:${port}/jsonrpc`);
    await new Promise((resolve, reject) => {
      const onError = (ev: any) => {
        this.#log?.error('Failed to connect websocket', ev);
        reject(new Error('Failed to connect websocket'));
      };
      this.#ws!.addEventListener(
        'open',
        () => {
          this.#log?.info('Websocket connected');
          this.#ready = true;
          this.#ws!.removeEventListener('error', onError);
          resolve(null);
        },
        { once: true },
      );
      this.#ws!.addEventListener('error', onError, { once: true });
    });

    /**
     * 绑定一些事件
     */
    command.stderr.on('data', this.#onStderr);
    this.#ws.addEventListener('message', this.#onWsMessage);
    try {
      await this.invoke('aria2.getGlobalOption');
    } catch (error) {
      this.#ready = false;
      this.#ws.close();
      await this.#child.kill().catch((failure) => {
        this.#log?.warn('无法关闭启动失败的下载引擎', failure);
      });
      throw error;
    }
    window.addEventListener('beforeunload', this.#onBeforeUnload);
  }

  #_onBeforeUnload() {
    this.#log?.info('Window before unload');
    this.#ws!.close();
    this.#child!.kill();
  }

  #_onStderr() {
    this.#log?.warn('Download engine reported a diagnostic');
  }

  async #_onWsMessage(ev: MessageEvent) {
    let data: any;

    try {
      data = JSON.parse(ev.data);
    } catch {
      this.#log?.error('Could not parse the download engine response');
      return;
    }

    if (data.id) {
      const id = Number(data.id);
      const fn = this.#callbackMap.get(id);
      if (fn) {
        fn(data);
        this.#callbackMap.delete(id);
      } else {
        this.#log?.warn(`Callback ${id} is not exists`);
      }
    } else if (data.method) {
      // Event
      const gid: string = data.params[0].gid;
      await this.#onAriaEvent(data.method, gid);
    } else {
      this.#log?.warn('Unknown download engine message');
    }
  }

  async #onAriaEvent(method: string, gid: string) {
    this.#log?.info(`Received event method=${method} gid=${gid}`);
    switch (method) {
      case 'aria2.onDownloadStart':
        this.onDownloadStart.emit(gid);
        break;
      case 'aria2.onDownloadPause':
        this.onDownloadPause.emit(gid);
        break;
      case 'aria2.onDownloadStop':
        this.onDownloadStop.emit(gid);
        break;
      case 'aria2.onDownloadComplete':
        this.onDownloadComplete.emit(gid);
        break;
      case 'aria2.onDownloadError':
        this.onDownloadError.emit(gid);
        break;
      default:
        this.#log?.warn('Unknown event:', method);
        break;
    }
  }

  async #updateGlobalOptions(options: Record<string, string>) {
    this.#globalOptions = options;
    await this.invoke('aria2.changeGlobalOption', this.#globalOptions);
  }

  ensureReady() {
    if (!this.ready) throw new Error('Aria2 is not ready yet');
  }

  async updateProxy(proxyUrl: string) {
    await this.#updateGlobalOptions({
      ...this.#globalOptions,
      'all-proxy': proxyUrl,
    });
  }

  async #invoke(
    method: string,
    params: any[],
  ): Promise<AriaResult | AriaResult[]> {
    this.ensureReady();
    return new Promise((resolve, reject) => {
      const id = this.#invokeId++;
      const payload = {
        jsonrpc: '2.0',
        id: id.toString(),
        method,
        params,
      };
      this.#log?.info(`Call ${method} id=${id}`);
      this.#ws!.send(JSON.stringify(payload));

      this.#callbackMap.set(id, (data: any) => {
        if (data.error) {
          const err = new Error(
            `Aria2 调用 ${method} 失败：${data.error.message}`,
          );
          this.#log?.error(
            `Return ${method} id=${id}, code=${data.error.code}`,
          );
          reject(err);
          return;
        }
        this.#log?.debug(`Return ${method} id=${id}`);
        resolve(data.result);
      });
    });
  }

  async invoke(method: string, ...args: any[]): Promise<AriaResult> {
    return this.#invoke(method, [this.#tokenParam, ...args]);
  }

  async batchInvoke(
    payload: { methodName: string; params: any[] }[],
  ): Promise<AriaResult[]> {
    return (await this.#invoke('system.multicall', [
      payload.map((item) => ({
        methodName: item.methodName,
        params: [this.#tokenParam, ...item.params],
      })),
    ])) as AriaResult[];
  }

  async tellStatus(gid: AriaGid): Promise<AriaTask>;
  async tellStatus(gid: AriaGid[]): Promise<Record<AriaGid, AriaTask>>;
  async tellStatus(gid: AriaGid | AriaGid[]) {
    if (!Array.isArray(gid)) return this.invoke('aria2.tellStatus', gid);

    const results = await aria2.batchInvoke(
      gid.map((id) => ({
        methodName: 'aria2.tellStatus',
        params: [id],
      })),
    );

    const resultMap = R.pipe(
      R.flatten,
      R.map<any, [string, any]>((r: AriaTask) => [r.gid, r]),
      R.fromPairs,
    )(results);

    return resultMap;
  }
}

export const aria2 = new Aria2();

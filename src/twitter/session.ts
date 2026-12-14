import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import { TwitterAccountInfo } from '../interfaces/TwitterAccountInfo';
import { useSettingsStore } from '../stores/settings';

const messages = {
  'invalid-cookie': 'Cookie 格式错误。请分别填写 auth_token 和 ct0 的值。',
  expired: 'Cookie 无效或已失效，请重新导入。',
  'signed-out': '请先导入 Cookie 并验证登录。',
  network: '无法连接 X，请检查网络或代理设置后重试。',
  timeout: '连接 X 超时，请检查网络或代理设置。',
  'proxy-configuration': '手动代理地址为空或格式无效，请到设置中检查。',
  storage: '无法读写本机登录数据，请检查应用数据目录的权限。',
  'access-denied': '这是受保护的作者，当前账号无权查看其内容。',
  'author-unavailable': '找不到这位作者，或该账号已不可用。',
  'rate-limited': 'X 暂时限制了请求次数，请稍后重试。',
  'http-status': 'X 请求失败。',
  'unexpected-response': '已收到 X 的响应，但应用无法读取所需数据。',
  'session-changed': '登录状态已变化，请重新查询。',
} as const;

export class XRequestError extends Error {
  constructor(
    readonly code: keyof typeof messages,
    message: string = messages[code],
  ) {
    super(message);
  }
}

function xError(error: unknown, config?: ReturnType<typeof requestConfig>) {
  const mode = config?.enableProxy
    ? config.useSystemProxy
      ? '系统代理'
      : '手动代理'
    : '直连';
  const status =
    error && typeof error === 'object' && 'http-status' in error
      ? error['http-status']
      : undefined;
  if (
    typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 300 &&
    status <= 599
  ) {
    const reason =
      status === 407
        ? '代理要求身份验证。'
        : status === 403
          ? 'X 请求被拒绝。'
          : status === 404 || status === 405 || status === 410
            ? 'X 接口目前不可用。'
            : status === 502 || status === 503 || status === 504
              ? 'X 或代理网关暂时不可用。'
              : messages['http-status'];
    return new XRequestError(
      'http-status',
      `${reason}（HTTP ${status} · ${mode}）`,
    );
  }

  const code =
    typeof error === 'string' &&
    Object.prototype.hasOwnProperty.call(messages, error)
      ? (error as keyof typeof messages)
      : 'unexpected-response';
  const connectionError =
    code === 'network' || code === 'timeout' || code === 'unexpected-response';
  return new XRequestError(
    code,
    config && connectionError ? `${messages[code]}（${mode}）` : messages[code],
  );
}

function requestConfig() {
  const { proxy } = useSettingsStore.getState();
  return {
    enableProxy: proxy.enable,
    useSystemProxy: proxy.useSystem ?? true,
    proxyUrl: proxy.useSystem === false ? proxy.url ?? '' : '',
    userAgent: navigator.userAgent,
  };
}

type SessionStatus =
  | 'initial'
  | 'checking'
  | 'signed-out'
  | 'authenticated'
  | 'expired'
  | 'unavailable';

interface XSession {
  status: SessionStatus;
  account?: TwitterAccountInfo;
  error?: string;
  restore: () => Promise<void>;
  importCookie: (values: { authToken: string; ct0: string }) => Promise<void>;
  logout: () => Promise<void>;
}

export const useXSession = create<XSession>((set, get) => ({
  status: 'initial',
  async restore() {
    if (get().status === 'checking') return;
    set({ status: 'checking', error: undefined });
    const config = requestConfig();
    try {
      const account = await invoke<TwitterAccountInfo | null>(
        'restore_x_session',
        {
          config,
        },
      );
      set({
        status: account ? 'authenticated' : 'signed-out',
        account: account ?? undefined,
      });
    } catch (error) {
      const failure = xError(error, config);
      set({
        status: failure.code === 'expired' ? 'expired' : 'unavailable',
        account: undefined,
        error: failure.message,
      });
    }
  },
  async importCookie(values) {
    const config = requestConfig();
    try {
      const account = await invoke<TwitterAccountInfo>('import_x_session', {
        ...values,
        config,
      });
      set({ status: 'authenticated', account, error: undefined });
    } catch (error) {
      throw xError(error, config);
    }
  },
  async logout() {
    try {
      await invoke('clear_x_session');
      set({ status: 'signed-out', account: undefined, error: undefined });
    } catch (error) {
      throw xError(error);
    }
  },
}));

export async function fetchXData<T>(
  operation:
    | 'author'
    | 'media'
    | 'tweets'
    | 'bookmarks'
    | 'likes'
    | 'friendship',
  query: Record<string, string>,
): Promise<T> {
  const account = useXSession.getState().account;
  if (!account) throw new XRequestError('signed-out');
  const config = requestConfig();
  try {
    return await invoke<T>('fetch_x_data', {
      config,
      operation,
      query,
    });
  } catch (error) {
    const failure = xError(error, config);
    if (
      (failure.code === 'expired' || failure.code === 'signed-out') &&
      useXSession.getState().account === account
    ) {
      useXSession.setState({
        status: 'expired',
        account: undefined,
        error: messages.expired,
      });
    }
    throw failure;
  }
}

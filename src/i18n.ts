import { Language } from './constants/languages';
import messages from './locales/messages.json';
import { useSettingsStore } from './stores/settings';

type Value = string | number | boolean | null | undefined;
export type Translate = (key: string, ...values: Value[]) => string;
const catalog: Record<string, readonly string[]> = messages;

function translate(language: Language, key: string, values: Value[]) {
  const index = language === 'en' ? 0 : 1;
  const template = language === 'zh-CN' ? key : catalog[key]?.[index] ?? key;
  return template.replace(/\{(\d+)\}/g, (_, position) => {
    const value = values[Number(position) - 1];
    return value == null || value === false ? '' : String(value);
  });
}

export const translateNow: Translate = (key, ...values) =>
  translate(useSettingsStore.getState().language, key, values);

export function useTranslation(): Translate {
  const language = useSettingsStore((state) => state.language);
  return (key, ...values) => translate(language, key, values);
}

const diagnosticPatterns = Object.keys(catalog)
  .filter((key) => key.includes('{1}') && !key.startsWith('{'))
  .map((key) => ({
    key,
    pattern: new RegExp(
      '^' +
        key
          .split(/\{\d+\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('([\\s\\S]+?)') +
        '$',
    ),
  }));

export function localizeDiagnostic(t: Translate, message: string): string {
  if (Object.prototype.hasOwnProperty.call(catalog, message)) return t(message);
  const connection = /^(.*?)（(HTTP \d+ · )?(系统代理|手动代理|直连)）$/s.exec(
    message,
  );
  if (connection) {
    const [, reason, status = '', mode] = connection;
    return t('{1}（{2}{3}）', localizeDiagnostic(t, reason), status, t(mode));
  }
  for (const { key, pattern } of diagnosticPatterns) {
    const match = pattern.exec(message);
    if (match)
      return t(
        key,
        ...match.slice(1).map((part) => localizeDiagnostic(t, part)),
      );
  }
  return message;
}

export const languageOptions = [
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'zh-CN', label: '简体中文' },
] as const;

export type Language = (typeof languageOptions)[number]['value'];

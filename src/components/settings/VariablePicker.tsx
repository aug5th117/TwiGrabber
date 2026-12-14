import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import React from 'react';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { Button, Tooltip, App } from 'antd';
import { REPLACER_MAP } from '../../constants/file-name-template';

export const VariablePicker: React.FC<{ id: string }> = ({ id }) => {
  const t = useTranslation();

  const { message } = App.useApp();
  return (
    <section
      id={id}
      aria-label={t('可用变量')}
      className="rounded-md bg-neutral-50 px-3 py-2 text-xs text-neutral-700"
    >
      <details>
        <summary className="cursor-pointer font-medium">
          {t('可用变量')}
        </summary>
        <ul className="mt-2">
          {Object.entries(REPLACER_MAP).map(([k, v]) => (
            <li key={k} className="inline-block mr-2 mb-2">
              <Tooltip
                title={
                  v.params ? (
                    <div>
                      <p>{t('参数列表：')}</p>
                      <ul>
                        {v.params.map((param) => (
                          <li key={param.name}>
                            <strong>{param.name}</strong>
                            <span>：</span>
                            <span>{t(param.desc)}</span>
                            <span>{t('（默认：{1}）', param.default)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : undefined
                }
              >
                <Button
                  size="small"
                  title={t('点击复制')}
                  onClick={() => {
                    writeText(`%${k}%`).then(() => {
                      message.success(t('已复制到剪贴板'));
                    });
                  }}
                >
                  %{k}% - {t(v.desc)}
                </Button>
              </Tooltip>
            </li>
          ))}
        </ul>
        <p>
          {t(
            '参数格式：%VARIABLE,a=1,b=2%，如 %CONTENT,t=32% 代表推文内容截断 32 字符。',
          )}
        </p>
      </details>
    </section>
  );
};

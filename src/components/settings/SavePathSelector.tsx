import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import { App, Button, Input, InputProps, Space } from 'antd';
import React from 'react';
import { showInFolder } from '../../utils/shell';

export type SavePathSelectorProps = InputProps;

export const SavePathSelector: React.FC<SavePathSelectorProps> = ({
  value,
  ...props
}) => {
  const t = useTranslation();

  const { message } = App.useApp();
  return (
    <section>
      <Space.Compact block>
        <Input {...props} value={value} readOnly />
        <Button
          disabled={!value}
          onClick={async () => {
            try {
              if (!(await showInFolder(value as string))) {
                message.warning(t('保存目录已移动或删除'));
              }
            } catch {
              message.error(t('无法打开保存目录'));
            }
          }}
        >
          {t('打开')}
        </Button>
      </Space.Compact>
    </section>
  );
};

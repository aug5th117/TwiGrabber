import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */

import React from 'react';
import { Input } from 'antd';
import { VariablePicker } from './VariablePicker';
import { TemplateExample } from './TemplateExample';

export interface FileNameTemplateInputProps {
  value?: string;
  onChange?: (value: string) => void;
  kind: 'folder' | 'file';
  id?: string;
}

export const FileNameTemplateInput: React.FC<FileNameTemplateInputProps> = ({
  value,
  onChange,
  kind,
  id,
}) => {
  const t = useTranslation();

  return (
    <div className="space-y-2">
      <Input
        id={id}
        placeholder={t('请输入内容，支持使用变量')}
        aria-describedby={`${id}-variables`}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
      />
      <VariablePicker id={`${id}-variables`} />
      <TemplateExample value={value} kind={kind} />
    </div>
  );
};

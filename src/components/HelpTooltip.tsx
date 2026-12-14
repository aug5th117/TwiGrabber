import { QuestionCircleOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { ReactNode } from 'react';

export function HelpTooltip({
  label,
  description,
}: {
  label: string;
  description: ReactNode;
}) {
  return (
    <Tooltip title={description} trigger={['hover', 'focus']}>
      <button
        type="button"
        aria-label={label}
        className="inline-flex h-5 w-5 shrink-0 appearance-none items-center justify-center rounded-sm border-0 bg-transparent p-0 text-sm text-ant-color-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <QuestionCircleOutlined aria-hidden />
      </button>
    </Tooltip>
  );
}

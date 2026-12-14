import { useTranslation } from '../../i18n';
import { useDebounceFn } from 'ahooks';
import { useEffect, useState } from 'react';
import { useSettings } from '../../hooks/useSettings';
import { useSectionContext } from './Section';
import * as R from 'ramda';
import FormItem from 'antd/es/form/FormItem';
import { HelpTooltip } from '../HelpTooltip';

const DEBOUNCE_DELAY = 200;

export interface ItemProps {
  settingKey: string;
  label: string;
  children: React.ReactElement;
  valuePropName?: string;
  description?: React.ReactNode;
  validator?: <T = unknown>(
    value: T,
  ) => string | undefined | Promise<string | undefined>;
}

export const Item: React.FC<ItemProps> = ({
  settingKey,
  children,
  label,
  valuePropName = 'value',
  description,
  validator = R.always(''),
}) => {
  const t = useTranslation();

  const context = useSectionContext();
  const { value, setValue } = useSettings(context.name, settingKey);
  const [internalValue, setInternalValue] = useState(value);
  const [errorMessage, setErrorMessage] = useState('');
  const uniqueId = `settings-${context.name}-${settingKey}`;
  const labelId = `label-${uniqueId}`;
  const descriptionId = `description-${uniqueId}`;
  const isSwitch = valuePropName === 'checked';

  const debouncedTrySetValue = useDebounceFn(
    async (val) => {
      const validateResult = await validator(val);
      if (validateResult) {
        setErrorMessage(validateResult);
        return;
      }
      setErrorMessage('');
      setValue(val);
    },
    {
      wait: DEBOUNCE_DELAY,
    },
  );

  useEffect(() => {
    setInternalValue(value);
  }, [value]);

  return (
    <section
      className={
        isSwitch
          ? 'flex min-w-0 items-center justify-between gap-4 py-3.5'
          : 'min-w-0 space-y-2 py-4'
      }
      aria-labelledby={labelId}
    >
      <div className="flex min-w-0 items-center gap-1">
        <label
          id={labelId}
          className="text-sm font-medium text-black"
          htmlFor={uniqueId}
          title={label}
        >
          {label}
        </label>
        {description && (
          <>
            <HelpTooltip
              label={t('{1}说明', label)}
              description={description}
            />
            <p className="sr-only" id={descriptionId} role="tooltip">
              {description}
            </p>
          </>
        )}
      </div>
      <FormItem noStyle validateStatus={errorMessage ? 'error' : 'success'}>
        <children.type
          aria-labelledby={labelId}
          aria-describedby={descriptionId}
          id={uniqueId}
          onChange={async (e: any) => {
            const val = e?.target ? e.target[valuePropName] : e;
            setInternalValue(val);
            debouncedTrySetValue.run(val);
          }}
          {...{ [valuePropName]: internalValue, ...children.props }}
        />
        {errorMessage && (
          <div className="text-sm text-ant-color-error mt-1">
            {errorMessage}
          </div>
        )}
      </FormItem>
    </section>
  );
};

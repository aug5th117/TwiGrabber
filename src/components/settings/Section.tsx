import { PropsWithChildren, ReactNode, createContext, useContext } from 'react';
import { SettingFilled } from '@ant-design/icons';

export interface SectionProps extends PropsWithChildren {
  title: string;
  name: string;
  titleIcon?: ReactNode;
}

const context = createContext<Pick<SectionProps, 'name'>>({
  name: '',
});

export const Section: React.FC<SectionProps> = ({
  name,
  title,
  children,
  titleIcon = <SettingFilled />,
}) => {
  return (
    <context.Provider value={{ name }}>
      <section
        className="min-w-0 overflow-hidden rounded-xl border border-neutral-200 bg-white"
        aria-label={title}
      >
        <h2 className="flex items-center gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-3.5 text-base font-semibold text-black">
          <span className="text-sm" aria-hidden>
            {titleIcon}
          </span>
          {title}
        </h2>
        <div className="divide-y divide-neutral-200 px-4">{children}</div>
      </section>
    </context.Provider>
  );
};

export function useSectionContext() {
  return useContext(context);
}

import { openUrl } from '@tauri-apps/plugin-opener';
import { App } from 'antd';
import { useTranslation } from '../../i18n';

export interface GridViewItemAction {
  href?: string;
  onClick?: () => void | Promise<void>;
  name: string;
}

export interface GridViewItemActionsProps {
  actions: GridViewItemAction[];
}

const actionClassName =
  'block w-full bg-transparent border-[1px] rounded-full text-white py-1 text-center transition-colors hover:bg-white hover:text-black focus:bg-white focus:text-black';

export function GridViewItemActions({ actions }: GridViewItemActionsProps) {
  const t = useTranslation();
  const { message } = App.useApp();

  return (
    <ul
      className="w-full h-full flex flex-col items-center justify-center px-6 space-y-2"
      aria-label={t('推文资源操作')}
    >
      {actions.map(({ href, name, onClick }) => (
        <li className="w-full" key={name}>
          {href ? (
            <a
              className={actionClassName}
              href={href}
              onClick={async (event) => {
                event.preventDefault();
                try {
                  await openUrl(href);
                } catch {
                  message.error(t('无法打开链接'));
                }
              }}
            >
              {name}
            </a>
          ) : (
            <button className={actionClassName} type="button" onClick={onClick}>
              {name}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

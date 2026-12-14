import { useTranslation } from '../../i18n';
/* eslint-disable react/prop-types */
import { App, Button } from 'antd';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import {
  renderDownloadFileName,
  renderDownloadFolder,
} from '../../utils/file-name-template';
import { EXAMPLE_FILE_NAME_TEMPLATE_DATA } from '../../constants/file-name-template';
import { DEFAULT_SETTINGS } from '../../constants/settings';

export function TemplateExample({
  value,
  kind,
}: {
  value?: string;
  kind: 'folder' | 'file';
}) {
  const t = useTranslation();

  const { message } = App.useApp();
  const example =
    kind === 'folder'
      ? '%USER_SCREEN_NAME%'
      : DEFAULT_SETTINGS.download.fileNameTemplate;
  const { post, media } = EXAMPLE_FILE_NAME_TEMPLATE_DATA;
  const localizedExample = {
    media,
    post: {
      ...post,
      fullText: t(post.fullText ?? ''),
      tags: post.tags?.map((tag) => t(tag)),
      user: { ...post.user, name: t(post.user?.name ?? '') },
    },
  };
  const output =
    kind === 'folder'
      ? renderDownloadFolder(value ?? '', localizedExample) ||
        t('直接保存到所选目录')
      : renderDownloadFileName(value ?? '', localizedExample);
  return (
    <section className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 text-xs text-neutral-600">
      <p className="flex min-w-0 items-baseline gap-2 leading-6">
        <span className="shrink-0 font-medium">{t('预览')}</span>
        <samp className="break-all text-neutral-800">{output}</samp>
      </p>
      <Button
        type="link"
        size="small"
        className="!px-0"
        onClick={async () => {
          try {
            await writeText(example);
            message.success(t('已复制模板示例'));
          } catch {
            message.error(t('无法复制模板示例'));
          }
        }}
      >
        {t('复制{1}模板示例', kind === 'folder' ? t('文件夹') : t('文件名'))}
      </Button>
    </section>
  );
}

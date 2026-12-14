import { REPLACER_MAP } from '../constants/file-name-template';
import { FileNameTemplateData } from '../interfaces/FileNameTemplateData';
import { unicodeFilenamify, unicodeSplit } from './unicode';
import { getDownloadUrl, getMediaExtension } from '../twitter/utils';
import MediaType from '../enums/MediaType';

export function resolveVariables(
  templateText: string,
  data: FileNameTemplateData,
): string {
  return templateText.replace(
    /%([A-Z_]+)((?:,[a-z]=[^%,]+)*)%/gi,
    (token, name: string, options: string) => {
      const replacer = REPLACER_MAP[name.toUpperCase()];
      if (!replacer) return token;
      const params = Object.fromEntries(
        options
          .split(',')
          .slice(1)
          .map((option) => option.split('=')),
      );
      return String(replacer.replacer(data, params) ?? '');
    },
  );
}

function windowsName(value: string) {
  const text = unicodeFilenamify(value)
    .trim()
    .replace(/[. ]+$/, '');
  let truncated = '';
  for (const char of unicodeSplit(text)) {
    if (truncated.length + char.length > 220) break;
    truncated += char;
  }
  const name = truncated.replace(/[. ]+$/, '') || '_';
  const stem = name.split('.')[0].trimEnd();
  return /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])$/i.test(
    stem,
  )
    ? `_${name}`
    : name;
}

export function renderDownloadFolder(
  template: string,
  data: FileNameTemplateData,
) {
  return template.trim() ? windowsName(resolveVariables(template, data)) : '';
}

export function renderDownloadFileName(
  template: string,
  data: FileNameTemplateData,
  convertAnimatedGif = false,
) {
  const extension =
    convertAnimatedGif && data.media.type === MediaType.Gif
      ? '.gif'
      : getMediaExtension(data.media, getDownloadUrl(data.media));
  const rendered = resolveVariables(template, { ...data, extension }).trimEnd();
  const stem = rendered.replace(/\.(jpe?g|png|gif|webp|avif|mp4)$/i, '');
  return `${windowsName(stem)}${extension}`;
}

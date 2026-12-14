import { useTranslation } from '../i18n';
/* eslint-disable react/prop-types */
import React from 'react';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/settings/Section';
import { Item } from '../components/settings/Item';
import { DownloadOutlined, GlobalOutlined } from '@ant-design/icons';
import Joi from 'joi';
import { SavePathSelector } from '../components/settings/SavePathSelector';
import { Input, Select, Switch } from 'antd';
import { FileNameTemplateInput } from '../components/settings/FileNameTemplateInput';
import { languageOptions } from '../constants/languages';
import { useSettingsStore } from '../stores/settings';

export const Settings: React.FC = () => {
  const t = useTranslation();
  const language = useSettingsStore((state) => state.language);
  const setLanguage = useSettingsStore((state) => state.setLanguage);

  return (
    <>
      <PageHeader />
      <section className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3.5">
        <label
          htmlFor="settings-language"
          className="text-sm font-semibold text-black"
        >
          {t('语言')}
        </label>
        <Select
          id="settings-language"
          className="w-44"
          value={language}
          options={[...languageOptions]}
          onChange={setLanguage}
        />
      </section>
      <div className="grid items-start gap-4 pb-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section
          title={t('下载')}
          name="download"
          titleIcon={<DownloadOutlined />}
        >
          <Item
            label={t('保存路径')}
            settingKey="saveDirBase"
            description={t(
              '文件统一保存到 TwiGrabber 文件夹内的 downloads 目录。',
            )}
          >
            <SavePathSelector />
          </Item>
          <Item
            label={t('文件夹模板')}
            settingKey="dirTemplate"
            description={t(
              '生成一级子文件夹。留空时直接保存到 downloads，文件名和文件夹名中的 Windows 非法字符会自动替换。',
            )}
          >
            <FileNameTemplateInput kind="folder" />
          </Item>
          <Item
            settingKey="fileNameTemplate"
            label={t('文件名模板')}
            validator={(value) => {
              return Joi.string()
                .pattern(/^\s+$/, { invert: true })
                .message(t('文件名不能为纯空格！'))
                .messages({
                  'string.empty': t('请填写保存文件名模板'),
                })
                .validate(value).error?.message;
            }}
          >
            <FileNameTemplateInput kind="file" />
          </Item>
          <Item
            settingKey="convertAnimatedGif"
            label={t('将 X 动图转换为 GIF')}
            valuePropName="checked"
            description={t(
              '关闭时直接保存原 MP4。转换失败时也会保留原 MP4，并在下载管理中提示。',
            )}
          >
            <Switch />
          </Item>
          <Item
            settingKey="sameFileSkip"
            label={t('跳过同名文件')}
            valuePropName="checked"
            description={t(
              '开启时跳过下载前已存在的同名文件。关闭时保留已有文件，并为新文件添加序号。',
            )}
          >
            <Switch />
          </Item>
        </Section>
        <Section title={t('代理')} name="proxy" titleIcon={<GlobalOutlined />}>
          <Item
            label={t('启用代理')}
            settingKey="enable"
            valuePropName="checked"
          >
            <Switch />
          </Item>
          <Item
            label={t('使用系统代理')}
            settingKey="useSystem"
            valuePropName="checked"
            description={t(
              '自动使用系统代理，如果代理未生效，可能是你的代理软件没有自动设置系统代理，此时请手动配置代理地址。',
            )}
          >
            <Switch />
          </Item>
          <Item
            label={t('代理地址')}
            settingKey="url"
            validator={(val) => {
              return Joi.string()
                .allow('')
                .uri({
                  scheme: ['http'],
                })
                .message(t('代理地址格式不正确，示例：“http://127.0.0.1:7890”'))
                .validate(val).error?.message;
            }}
          >
            <Input placeholder={t('代理地址，例如：“http://127.0.0.1:7890”')} />
          </Item>
        </Section>
      </div>
    </>
  );
};

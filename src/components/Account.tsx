import { localizeDiagnostic, useTranslation } from '../i18n';
/* eslint-disable react/prop-types */
import { Alert, App, Button, Form, Input, Modal } from 'antd';
import React, { useEffect, useState } from 'react';
import { useXSession, XRequestError } from '../twitter/session';
import { buildUserUrl } from '../twitter/url';

interface CookieFields {
  authToken: string;
  ct0: string;
}

export const Account: React.FC = () => {
  const t = useTranslation();

  const { status, account, error, restore, importCookie, logout } =
    useXSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const [form] = Form.useForm<CookieFields>();
  const { message } = App.useApp();

  useEffect(() => {
    if (status === 'initial') void restore();
  }, [status, restore]);

  const closeForm = () => {
    form.resetFields();
    setImportError('');
    setOpen(false);
  };

  const submit = async (values: CookieFields) => {
    setBusy(true);
    setImportError('');
    form.resetFields();
    try {
      await importCookie(values);
      closeForm();
    } catch (failure) {
      setImportError(
        failure instanceof XRequestError
          ? failure.message
          : '登录验证失败，请重试。',
      );
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
    } catch (failure) {
      message.error(
        failure instanceof XRequestError
          ? localizeDiagnostic(t, failure.message)
          : t('退出登录失败，请重试。'),
      );
    } finally {
      setBusy(false);
    }
  };

  const checking = status === 'initial' || status === 'checking';
  return (
    <>
      <section
        aria-label={t('X 登录')}
        className="mx-4 flex flex-col items-center gap-2 border-b border-white/50 py-6 text-white"
      >
        {account && (
          <a
            aria-label={t('前往 @{1} 的个人主页', account.screenName)}
            className="text-center font-semibold text-white hover:underline focus-visible:underline"
            href={buildUserUrl(account.screenName)}
            target="_blank"
            rel="noreferrer"
          >
            @{account.screenName}
          </a>
        )}
        <p role="status" className="text-center text-sm">
          {checking
            ? t('正在验证登录')
            : account
              ? t('已登录')
              : error
                ? localizeDiagnostic(t, error)
                : t('未登录')}
        </p>
        {!checking && !account && (
          <Button size="small" disabled={busy} onClick={() => setOpen(true)}>
            {status === 'expired' ? t('重新导入 Cookie') : t('导入 Cookie')}
          </Button>
        )}
        {status === 'unavailable' && (
          <Button
            ghost
            size="small"
            disabled={busy}
            onClick={() => void restore()}
          >
            {t('重试验证')}
          </Button>
        )}
        {(account || status === 'expired' || status === 'unavailable') && (
          <Button
            ghost
            size="small"
            loading={busy && !open}
            onClick={() => void signOut()}
          >
            {account ? t('退出登录') : t('清除本机凭据')}
          </Button>
        )}
      </section>
      <Modal
        title={t('导入 X Cookie')}
        open={open}
        okText={t('验证登录')}
        confirmLoading={busy}
        onOk={() => form.submit()}
        onCancel={closeForm}
        cancelButtonProps={{ disabled: busy }}
        closable={!busy}
        maskClosable={!busy}
        keyboard={!busy}
      >
        <p className="mb-3 text-sm">
          {t(
            '在已登录的 x.com 页面按 F12，打开「应用程序 → Cookie → https://x.com」，分别复制以下两项的值。',
          )}
        </p>
        {importError && (
          <Alert
            className="mb-3"
            type="error"
            message={localizeDiagnostic(t, importError)}
            showIcon
          />
        )}
        <Form
          form={form}
          labelCol={{ span: 6 }}
          onFinish={(values) => {
            if (!busy) void submit(values);
          }}
          autoComplete="off"
        >
          <Form.Item
            name="authToken"
            label="auth_token"
            rules={[{ required: true, message: t('请填写 auth_token 的值。') }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            name="ct0"
            label="ct0"
            rules={[{ required: true, message: t('请填写 ct0 的值。') }]}
          >
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
};

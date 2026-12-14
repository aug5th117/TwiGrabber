import { ExportOutlined } from '@ant-design/icons';
import { openUrl } from '@tauri-apps/plugin-opener';
import { App } from 'antd';
import Logo from '../../src-tauri/icons/128x128.png';
import { PageHeader } from '../components/PageHeader';
import { useTranslation } from '../i18n';

const projectLinks = [
  {
    label: '本项目仓库',
    value: 'TwiGrabber',
    href: 'https://github.com/aug5th117/TwiGrabber',
  },
  {
    label: '开源协议',
    value: PACKAGE_JSON_LICENSE,
    href: 'https://www.gnu.org/licenses/gpl-3.0.html',
  },
];

export function About() {
  const t = useTranslation();
  const { message } = App.useApp();
  return (
    <>
      <PageHeader />
      <section
        aria-labelledby="about-product"
        className="mt-3 mb-8 max-w-2xl overflow-hidden rounded-xl border border-neutral-200 text-black"
      >
        <div className="flex items-center gap-5 bg-neutral-50 px-6 py-7">
          <img src={Logo} alt="" width={72} height={72} className="shrink-0" />
          <div>
            <h2
              id="about-product"
              className="text-3xl font-bold tracking-tight"
            >
              TwiGrabber
            </h2>
            <p className="mt-1 text-sm tabular-nums text-neutral-600">
              v{PACKAGE_JSON_VERSION}
            </p>
          </div>
        </div>
        <dl className="divide-y divide-neutral-200 border-t border-neutral-200 px-6 text-sm">
          {projectLinks.map(({ label, value, href }) => (
            <div
              key={label}
              className="grid grid-cols-[minmax(7rem,1fr)_auto] items-center gap-4 py-4"
            >
              <dt className="text-neutral-600">{t(label)}</dt>
              <dd>
                <a
                  href={href}
                  onClick={async (event) => {
                    event.preventDefault();
                    try {
                      await openUrl(href);
                    } catch {
                      message.error(t('无法打开链接'));
                    }
                  }}
                  className="inline-flex items-center gap-2 rounded-sm font-semibold text-black hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
                >
                  {value}
                  <ExportOutlined aria-hidden className="text-xs" />
                </a>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

/* eslint-disable react/prop-types */
import React from 'react';
import { useRouteStore } from '../stores/route';
import { useTranslation } from '../i18n';

export const PageHeader: React.FC = () => {
  const t = useTranslation();
  const currentRoute = useRouteStore((state) => state.route);

  if (!currentRoute) return null;

  return (
    <header className="py-5 lg:py-6">
      <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight text-black">
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-base text-black"
        >
          {currentRoute.icon}
        </span>
        {t(currentRoute.name)}
      </h1>
    </header>
  );
};

import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
}

export function PageHeader({ eyebrow, title, description, actions, backTo, backLabel = 'Kembali' }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-gutter-md border-b border-outline-variant pb-gutter-lg">
      {backTo ? (
        <Link to={backTo} className="inline-flex w-fit items-center gap-1 text-label-sm text-primary hover:underline">
          <Icon name="arrow_back" className="text-[1.1rem]" />
          {backLabel}
        </Link>
      ) : null}
      <div className="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-end">
        <div className="flex max-w-3xl flex-col gap-gutter-xs">
          {eyebrow ? <span className="text-label-sm uppercase tracking-[0.14em] text-secondary">{eyebrow}</span> : null}
          <h1 className="font-headline text-headline-lg-mobile text-on-surface sm:text-headline-lg">{title}</h1>
          {description ? <p className="text-body-md text-on-surface-variant">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-gutter-sm">{actions}</div> : null}
      </div>
    </header>
  );
}

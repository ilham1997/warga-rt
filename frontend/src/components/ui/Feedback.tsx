import type { ReactNode } from 'react';
import { Icon } from './Icon';

interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon = 'inbox', title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm px-gutter-lg py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
        <Icon name={icon} className="text-[1.6rem]" />
      </span>
      <h3 className="text-title-md text-on-surface">{title}</h3>
      {description ? <p className="max-w-md text-body-sm text-on-surface-variant">{description}</p> : null}
      {action ? <div className="mt-gutter-sm">{action}</div> : null}
    </div>
  );
}

export function LoadingState({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm py-16 text-on-surface-variant">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      <p className="text-body-sm">{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-gutter-sm px-gutter-lg py-14 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container">
        <Icon name="error" className="text-[1.6rem]" />
      </span>
      <h3 className="text-title-md text-on-surface">Data belum dapat dimuat</h3>
      <p className="max-w-md text-body-sm text-on-surface-variant">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-gutter-sm rounded border border-outline-variant bg-surface-container-lowest px-gutter-md py-2 text-label-lg text-primary hover:bg-surface-container-low"
        >
          Coba lagi
        </button>
      ) : null}
    </div>
  );
}

export function InlineAlert({
  tone = 'neutral',
  icon = 'info',
  title,
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'primary';
  icon?: string;
  title?: string;
  children: ReactNode;
}) {
  const tones = {
    neutral: 'border-outline-variant bg-surface-container-low text-on-surface-variant',
    primary: 'border-primary/20 bg-on-primary-container/60 text-primary',
    success: 'border-success/20 bg-success-container text-on-success-container',
    warning: 'border-warning/20 bg-warning-container text-on-warning-container',
    danger: 'border-error/20 bg-error-container text-on-error-container',
  };

  return (
    <div className={`flex items-start gap-gutter-sm rounded border p-gutter-md text-body-sm ${tones[tone]}`}>
      <Icon name={icon} className="mt-0.5 shrink-0 text-[1.15rem]" />
      <div className="flex flex-col gap-0.5">
        {title ? <span className="font-semibold">{title}</span> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { Icon } from './Icon';
import type { Tone } from '../../lib/constants';

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: string;
  tone?: Tone;
  footer?: ReactNode;
}

const toneClasses: Record<Tone, string> = {
  neutral: 'text-on-surface-variant',
  primary: 'text-primary',
  secondary: 'text-secondary',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-error',
};

export function StatCard({ label, value, hint, icon, tone = 'primary', footer }: StatCardProps) {
  return (
    <article className="surface-card flex h-full flex-col justify-between gap-gutter-sm p-gutter-lg">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="text-label-sm text-on-surface-variant">{label}</span>
        <Icon name={icon} className={`text-[1.35rem] ${toneClasses[tone]}`} />
      </div>
      <div className={`font-body text-headline-md tabular-nums ${tone === 'danger' ? 'text-error' : 'text-on-surface'}`}>
        {value}
      </div>
      {hint ? <div className="text-body-sm text-on-surface-variant">{hint}</div> : null}
      {footer}
    </article>
  );
}

export function Avatar({ name, size = 'md', tone = 'primary' }: { name: string; size?: 'sm' | 'md' | 'lg'; tone?: Tone }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  const sizes = {
    sm: 'h-8 w-8 text-label-sm',
    md: 'h-10 w-10 text-label-lg',
    lg: 'h-14 w-14 text-title-lg',
  };

  const tones: Record<Tone, string> = {
    neutral: 'bg-surface-container text-on-surface-variant',
    primary: 'bg-on-primary-container text-primary',
    secondary: 'bg-secondary-container text-on-secondary-container',
    success: 'bg-success-container text-on-success-container',
    warning: 'bg-warning-container text-on-warning-container',
    danger: 'bg-error-container text-on-error-container',
  };

  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${sizes[size]} ${tones[tone]}`}>
      {initials || '?'}
    </span>
  );
}

export function ProgressBar({
  value,
  tone = 'primary',
  className = '',
}: {
  value: number;
  tone?: Tone;
  className?: string;
}) {
  const tones: Record<Tone, string> = {
    neutral: 'bg-outline',
    primary: 'bg-primary',
    secondary: 'bg-secondary',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-error',
  };

  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-surface-container ${className}`}>
      <div className={`h-full rounded-full transition-all duration-500 ${tones[tone]}`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

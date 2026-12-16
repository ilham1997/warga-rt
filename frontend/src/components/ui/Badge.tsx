import type { ReactNode } from 'react';
import type { Tone } from '../../lib/constants';

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  dot?: boolean;
}

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-container text-on-surface-variant border-outline-variant',
  primary: 'bg-on-primary-container text-primary border-primary/20',
  secondary: 'bg-secondary-container text-on-secondary-container border-secondary/20',
  success: 'bg-success-container text-on-success-container border-success/20',
  warning: 'bg-warning-container text-on-warning-container border-warning/20',
  danger: 'bg-error-container text-on-error-container border-error/20',
};

const dots: Record<Tone, string> = {
  neutral: 'bg-outline',
  primary: 'bg-primary',
  secondary: 'bg-secondary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-error',
};

export function Badge({ tone = 'neutral', children, className = '', dot = false }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xs border px-2 py-0.5 text-label-sm ${tones[tone]} ${className}`}
    >
      {dot ? <span className={`h-1.5 w-1.5 rounded-full ${dots[tone]}`} aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

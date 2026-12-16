import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'soft';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: string;
  iconRight?: string;
  loading?: boolean;
  children?: ReactNode;
}

const variants: Record<Variant, string> = {
  primary:
    'bg-primary text-on-primary border border-primary hover:bg-primary-container hover:border-primary-container disabled:bg-primary/50 disabled:border-primary/30',
  secondary:
    'bg-surface-container-lowest text-primary border border-outline-variant hover:bg-surface-container-low hover:border-outline',
  ghost:
    'bg-transparent text-on-surface-variant border border-transparent hover:bg-surface-container-low hover:text-on-surface',
  danger:
    'bg-error text-on-error border border-error hover:bg-error/90 disabled:bg-error/50 disabled:border-error/30',
  success:
    'bg-success text-on-success border border-success hover:bg-success/90 disabled:bg-success/50 disabled:border-success/30',
  soft:
    'bg-surface-container text-on-surface border border-transparent hover:bg-surface-container-high disabled:opacity-50',
};

const sizes: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-label-sm gap-1.5',
  md: 'px-gutter-md py-2.5 text-label-lg gap-gutter-sm',
  lg: 'px-5 py-3 text-label-lg gap-gutter-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center rounded font-body transition-colors duration-state-change ease-state-change disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : null}
      {!loading && icon ? <Icon name={icon} className="text-[1.15em]" /> : null}
      {children}
      {!loading && iconRight ? <Icon name={iconRight} className="text-[1.15em]" /> : null}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string;
  label: string;
  variant?: Variant;
  size?: Size;
}

export function IconButton({ icon, label, variant = 'ghost', size = 'sm', className = '', ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center rounded transition-colors duration-state-change ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      <Icon name={icon} className="text-[1.25em]" />
    </button>
  );
}

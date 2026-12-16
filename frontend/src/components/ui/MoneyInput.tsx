import type { ChangeEvent } from 'react';
import { FieldShell, inputBase } from './Input';
import { Icon } from './Icon';

interface MoneyInputProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  value: string | number;
  onChange: (rawValue: string) => void;
  allowNegative?: boolean;
  placeholder?: string;
  containerClassName?: string;
  id?: string;
}

function formatThousands(rawValue: string): string {
  const negative = rawValue.trimStart().startsWith('-');
  const digits = rawValue.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

  if (digits === '') {
    return negative ? '-' : '';
  }

  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return negative ? `-${grouped}` : grouped;
}

export function MoneyInput({
  label,
  hint,
  error,
  required,
  disabled,
  value,
  onChange,
  allowNegative = false,
  placeholder = '0',
  containerClassName = '',
  id,
}: MoneyInputProps) {
  const inputId = id ?? (label ? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  const rawValue = String(value ?? '');
  const displayValue = formatThousands(rawValue);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const inputValue = event.target.value;
    const negative = allowNegative && inputValue.trimStart().startsWith('-');
    const digits = inputValue.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

    onChange(digits === '' && !negative ? '' : `${negative ? '-' : ''}${digits}`);
  };

  return (
    <FieldShell label={label} htmlFor={inputId} hint={hint} error={error} required={required} className={containerClassName}>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-body text-body-sm font-semibold text-on-surface-variant">
          Rp
        </span>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={displayValue}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          className={`${inputBase} pl-10 pr-9 text-right font-body tabular-nums ${error ? 'border-error' : ''}`}
          aria-label={label ? undefined : 'Nominal rupiah'}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 text-outline">
          <Icon name="payments" className="text-[1rem]" />
        </span>
      </div>
    </FieldShell>
  );
}

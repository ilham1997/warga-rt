import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';

interface FieldShellProps {
  label?: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export function FieldShell({ label, htmlFor, hint, error, required, children, className = '' }: FieldShellProps) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label ? (
        <label htmlFor={htmlFor} className="font-body text-label-sm text-on-surface-variant">
          {label}
          {required ? <span className="ml-0.5 text-error">*</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <span className="text-body-sm text-error">{error}</span>
      ) : hint ? (
        <span className="text-body-sm text-on-surface-variant">{hint}</span>
      ) : null}
    </div>
  );
}

export const inputBase =
  'w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md text-on-surface placeholder:text-outline transition-colors duration-state-change focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10 disabled:cursor-not-allowed disabled:bg-surface-container-low disabled:text-on-surface-variant';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  icon?: string;
  containerClassName?: string;
}

export function Input({ label, hint, error, icon, className = '', containerClassName = '', id, ...props }: InputProps) {
  const inputId = id ?? (label ? `field-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);

  return (
    <FieldShell label={label} htmlFor={inputId} hint={hint} error={error} required={props.required} className={containerClassName}>
      {icon ? (
        <div className="relative">
          <Icon name={icon} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[1.15rem] text-outline" />
          <input id={inputId} className={`${inputBase} pl-9 ${error ? 'border-error' : ''} ${className}`} {...props} />
        </div>
      ) : (
        <input id={inputId} className={`${inputBase} ${error ? 'border-error' : ''} ${className}`} {...props} />
      )}
    </FieldShell>
  );
}

interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
  error?: string;
  options?: { value: string | number; label: string }[];
  placeholder?: string;
  containerClassName?: string;
}

function collectOptions(children: ReactNode): SelectOption[] {
  const options: SelectOption[] = [];

  Children.forEach(children, (child) => {
    if (!isValidElement(child)) {
      return;
    }

    const childProps = child.props as {
      value?: string | number;
      children?: ReactNode;
      disabled?: boolean;
    };

    if (child.type === 'option') {
      options.push({
        value: String(childProps.value ?? ''),
        label: String(childProps.children ?? '').trim(),
        disabled: Boolean(childProps.disabled),
      });
    } else if (child.type === 'optgroup') {
      options.push(...collectOptions(childProps.children));
    }
  });

  return options;
}

interface PanelPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function Select({
  label,
  hint,
  error,
  options,
  placeholder,
  className = '',
  containerClassName = '',
  id,
  children,
  disabled,
  required,
  onChange,
  value,
  ...props
}: SelectProps) {
  const selectId = id ?? (label ? `select-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<PanelPosition>({ top: 0, left: 0, width: 320, maxHeight: 300 });
  const desiredHeightRef = useRef(300);

  const currentValue = String(value ?? '');

  const allOptions = useMemo<SelectOption[]>(() => {
    const parsed = options
      ? options.map((option) => ({ value: String(option.value), label: option.label }))
      : collectOptions(children);

    if (placeholder && !required && !parsed.some((option) => option.value === '')) {
      return [{ value: '', label: placeholder }, ...parsed];
    }

    return parsed;
  }, [children, options, placeholder, required]);

  const selected = allOptions.find((option) => option.value === currentValue);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) {
      return allOptions;
    }

    return allOptions.filter((option) => option.label.toLowerCase().includes(term) || option.value.includes(term));
  }, [allOptions, search]);

  const updatePosition = useCallback(() => {
    const rectangle = triggerRef.current?.getBoundingClientRect();

    if (!rectangle) {
      return;
    }

    const viewport = window.visualViewport;
    const viewportHeight = viewport?.height ?? window.innerHeight;
    const viewportWidth = viewport?.width ?? window.innerWidth;

    if (rectangle.bottom < 0 || rectangle.top > viewportHeight) {
      setOpen(false);
      return;
    }

    const desiredHeight = desiredHeightRef.current;
    const spaceBelow = viewportHeight - rectangle.bottom - 12;
    const spaceAbove = rectangle.top - 12;
    const openUp = spaceBelow < Math.min(desiredHeight, 220) && spaceAbove > spaceBelow;
    const width = Math.min(Math.max(rectangle.width, 240), viewportWidth - 16);
    const left = Math.max(8, Math.min(rectangle.left, viewportWidth - width - 8));
    const maxHeight = Math.max(160, Math.min(desiredHeight, openUp ? spaceAbove : spaceBelow));

    setPosition({
      top: openUp ? Math.max(8, rectangle.top - maxHeight - 4) : rectangle.bottom + 4,
      left,
      width,
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const selectedIndex = filtered.findIndex((option) => option.value === currentValue);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setSearch('');

    const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;

    if (!coarsePointer) {
      window.setTimeout(() => searchRef.current?.focus(), 20);
    }

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;

      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }

      setOpen(false);
    };

    const handleWindowScroll = (event: Event) => {
      if (panelRef.current?.contains(event.target as Node)) {
        return;
      }

      updatePosition();
    };

    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    window.addEventListener('scroll', handleWindowScroll, true);
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('scroll', handleResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('scroll', handleWindowScroll, true);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('scroll', handleResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const openPanel = () => {
    if (disabled) {
      return;
    }

    if (!triggerRef.current) {
      return;
    }

    desiredHeightRef.current = Math.min(320, Math.max(180, allOptions.length * 38 + 56));
    updatePosition();
    setSearch('');
    setOpen(true);
  };

  const selectOption = (option: SelectOption) => {
    if (option.disabled) {
      return;
    }

    onChange?.({
      target: { value: option.value },
      currentTarget: { value: option.value },
    } as unknown as React.ChangeEvent<HTMLSelectElement>);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(filtered.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = filtered[activeIndex];

      if (option) {
        selectOption(option);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <FieldShell label={label} htmlFor={selectId} hint={hint} error={error} required={required} className={containerClassName}>
      <button
        ref={triggerRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? `${selectId}-listbox` : undefined}
        aria-label={props['aria-label']}
        aria-required={required}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPanel())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openPanel();
          }
        }}
        className={`${inputBase} flex items-center justify-between gap-2 text-left pr-3 ${error ? 'border-error' : ''} ${className}`}
      >
        <span className={`truncate ${selected && selected.value !== '' ? 'text-on-surface' : 'text-outline'}`}>
          {selected?.label || placeholder || 'Pilih…'}
        </span>
        <Icon name="expand_more" className={`shrink-0 text-[1.1rem] text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open
        ? createPortal(
            <div
              ref={panelRef}
              className="fixed z-[100] flex flex-col overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest shadow-modal"
              style={{ top: position.top, left: position.left, width: position.width, maxHeight: position.maxHeight }}
            >
              <div className="flex items-center gap-2 border-b border-outline-variant px-2.5 py-2">
                <Icon name="search" className="text-[1.05rem] text-outline" />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setActiveIndex(0);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Cari…"
                  autoComplete="off"
                  className="w-full border-0 bg-transparent p-0 text-base text-on-surface placeholder:text-outline focus:outline-none focus:ring-0 sm:text-body-sm"
                  aria-label="Cari pilihan"
                />
              </div>
              <div id={`${selectId}-listbox`} role="listbox" className="scrollbar-thin flex-1 touch-pan-y overflow-y-auto overscroll-contain p-1">
                {filtered.length === 0 ? (
                  <p className="px-2.5 py-3 text-body-sm text-on-surface-variant">Tidak ada pilihan yang cocok.</p>
                ) : (
                  filtered.map((option, index) => {
                    const isSelected = option.value === currentValue;
                    const isMuted = option.value === '' && option.label === placeholder;

                    return (
                      <button
                        key={`${option.value}-${index}`}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={option.disabled}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => selectOption(option)}
                        className={`flex w-full items-center justify-between gap-2 rounded px-2.5 py-2 text-left text-body-sm transition-colors ${
                          index === activeIndex ? 'bg-surface-container-low' : ''
                        } ${isSelected ? 'font-semibold text-primary' : isMuted ? 'text-outline' : 'text-on-surface'} ${
                          option.disabled ? 'cursor-not-allowed opacity-50' : ''
                        }`}
                      >
                        <span className="truncate">{option.label}</span>
                        {isSelected ? <Icon name="check" className="shrink-0 text-[1rem] text-primary" /> : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </FieldShell>
  );
}

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export function Textarea({ label, hint, error, className = '', containerClassName = '', id, ...props }: TextareaProps) {
  const textareaId = id ?? (label ? `textarea-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);

  return (
    <FieldShell label={label} htmlFor={textareaId} hint={hint} error={error} required={props.required} className={containerClassName}>
      <textarea id={textareaId} className={`${inputBase} min-h-[96px] resize-y ${error ? 'border-error' : ''} ${className}`} {...props} />
    </FieldShell>
  );
}

interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Checkbox({ label, hint, className = '', ...props }: CheckboxProps) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 ${className}`}>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 rounded-xs border-outline-variant text-primary focus:ring-primary"
        {...props}
      />
      <span className="flex flex-col gap-0.5">
        <span className="text-body-md text-on-surface">{label}</span>
        {hint ? <span className="text-body-sm text-on-surface-variant">{hint}</span> : null}
      </span>
    </label>
  );
}

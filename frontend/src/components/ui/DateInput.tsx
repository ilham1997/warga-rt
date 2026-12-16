import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { FieldShell, inputBase } from './Input';
import { Icon } from './Icon';

interface DateInputProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  value: string;
  onChange: (isoValue: string) => void;
  containerClassName?: string;
  id?: string;
  placeholder?: string;
}

const MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toDisplay(isoValue: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoValue ?? '');

  if (!match) {
    return '';
  }

  return `${match[3]}/${match[2]}/${match[1]}`;
}

function parseIso(isoValue: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoValue ?? '');

  if (!match) {
    return null;
  }

  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function toIso(maskedValue: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(maskedValue);

  if (!match) {
    return null;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`;
}

function maskDate(rawValue: string): string {
  const digits = rawValue.replace(/\D/g, '').slice(0, 8);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter((part) => part !== '');

  return parts.join('/');
}

function todayParts(): { year: number; month: number; day: number } {
  const now = new Date();

  return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
}

export function DateInput({
  label,
  hint,
  error,
  required,
  disabled,
  value,
  onChange,
  containerClassName = '',
  id,
  placeholder = 'dd/mm/yyyy',
}: DateInputProps) {
  const inputId = id ?? (label ? `date-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(() => toDisplay(value));
  const [localError, setLocalError] = useState('');
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'days' | 'months' | 'years'>('days');
  const [viewYear, setViewYear] = useState(() => (parseIso(value) ?? todayParts()).year);
  const [viewMonth, setViewMonth] = useState(() => (parseIso(value) ?? todayParts()).month);
  const [position, setPosition] = useState({ top: 0, left: 0, width: 304 });

  useEffect(() => {
    setText(toDisplay(value));
  }, [value]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;

      if (wrapperRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }

      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        inputRef.current?.focus();
      }
    };

    const handleWindowScroll = (event: Event) => {
      if (panelRef.current?.contains(event.target as Node)) {
        return;
      }

      setOpen(false);
    };

    const handleResize = () => setOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleWindowScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleWindowScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open]);

  const openCalendar = () => {
    if (disabled) {
      return;
    }

    const parts = parseIso(value) ?? todayParts();
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setMode('days');

    const rectangle = wrapperRef.current?.getBoundingClientRect();

    if (rectangle) {
      const panelWidth = Math.min(304, window.innerWidth - 16);
      const estimatedHeight = 360;
      const spaceBelow = window.innerHeight - rectangle.bottom - 12;
      const spaceAbove = rectangle.top - 12;
      const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
      const left = Math.min(Math.max(8, rectangle.left), window.innerWidth - panelWidth - 8);
      const top = openUp
        ? Math.max(8, rectangle.top - Math.min(estimatedHeight, spaceAbove) - 4)
        : rectangle.bottom + 4;

      setPosition({ top, left, width: panelWidth });
    }

    setOpen(true);
  };

  const commitIso = (isoValue: string) => {
    setText(toDisplay(isoValue));
    setLocalError('');
    onChange(isoValue);
    setOpen(false);
    inputRef.current?.focus();
  };

  const selectDay = (day: number) => {
    commitIso(`${viewYear}-${pad(viewMonth + 1)}-${pad(day)}`);
  };

  const selectToday = () => {
    const today = todayParts();
    commitIso(`${today.year}-${pad(today.month + 1)}-${pad(today.day)}`);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const masked = maskDate(event.target.value);
    setText(masked);
    setLocalError('');
    setOpen(false);

    if (masked === '') {
      onChange('');

      return;
    }

    const iso = toIso(masked);

    if (iso !== null) {
      onChange(iso);
    }
  };

  const handleBlur = () => {
    if (text === '') {
      onChange('');
      setLocalError('');

      return;
    }

    const iso = toIso(text);

    if (iso === null) {
      setLocalError('Tanggal harus valid dengan format d/m/yyyy.');
      onChange('');

      return;
    }

    setText(toDisplay(iso));
    setLocalError('');
    onChange(iso);
  };

  const selected = parseIso(value);
  const today = todayParts();
  const firstDay = new Date(viewYear, viewMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const days: (number | null)[] = [
    ...Array.from({ length: startOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  const yearRangeStart = Math.floor(viewYear / 12) * 12;
  const years = Array.from({ length: 12 }, (_, index) => yearRangeStart + index);

  return (
    <FieldShell
      label={label}
      htmlFor={inputId}
      hint={hint}
      error={error || localError}
      required={required}
      className={containerClassName}
    >
      <div ref={wrapperRef} className="relative">
        <Icon
          name="calendar_month"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[1.1rem] text-outline"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          value={text}
          onChange={handleChange}
          onBlur={handleBlur}
          onClick={openCalendar}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'Enter') {
              event.preventDefault();
              openCalendar();
            }

            if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(localError || error)}
          aria-expanded={open}
          aria-haspopup="dialog"
          className={`${inputBase} cursor-pointer pl-9 font-body tabular-nums ${error || localError ? 'border-error' : ''}`}
        />

        {open
          ? createPortal(
              <div
                ref={panelRef}
                role="dialog"
                aria-label={label ? `Kalender ${label}` : 'Kalender'}
                className="fixed z-[100] rounded-md border border-outline-variant bg-surface-container-lowest p-3 shadow-modal"
                style={{ top: position.top, left: position.left, width: position.width }}
              >
                <div className="mb-2 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={mode === 'years' ? 'Rentang tahun sebelumnya' : mode === 'months' ? 'Tahun sebelumnya' : 'Bulan sebelumnya'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-on-surface-variant hover:bg-surface-container-low"
                    onClick={() => {
                      if (mode === 'years') {
                        setViewYear((year) => year - 12);
                      } else if (mode === 'months') {
                        setViewYear((year) => year - 1);
                      } else if (viewMonth === 0) {
                        setViewMonth(11);
                        setViewYear((year) => year - 1);
                      } else {
                        setViewMonth((month) => month - 1);
                      }
                    }}
                  >
                    <Icon name="chevron_left" className="text-[1.1rem]" />
                  </button>

                  <div className="flex items-center gap-1">
                    {mode === 'days' ? (
                      <>
                        <button
                          type="button"
                          className="rounded px-1.5 py-1 text-label-lg text-on-surface hover:bg-surface-container-low"
                          onClick={() => setMode('months')}
                        >
                          {MONTHS[viewMonth]}
                        </button>
                        <button
                          type="button"
                          className="rounded px-1.5 py-1 font-mono text-mono-md tabular-nums text-on-surface hover:bg-surface-container-low"
                          onClick={() => setMode('years')}
                        >
                          {viewYear}
                        </button>
                      </>
                    ) : mode === 'months' ? (
                      <button
                        type="button"
                        className="rounded px-1.5 py-1 font-mono text-mono-md tabular-nums text-on-surface hover:bg-surface-container-low"
                        onClick={() => setMode('years')}
                      >
                        {viewYear}
                      </button>
                    ) : (
                      <span className="px-1.5 py-1 font-mono text-mono-md tabular-nums text-on-surface">
                        {yearRangeStart}–{yearRangeStart + 11}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={mode === 'years' ? 'Rentang tahun berikutnya' : mode === 'months' ? 'Tahun berikutnya' : 'Bulan berikutnya'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-on-surface-variant hover:bg-surface-container-low"
                    onClick={() => {
                      if (mode === 'years') {
                        setViewYear((year) => year + 12);
                      } else if (mode === 'months') {
                        setViewYear((year) => year + 1);
                      } else if (viewMonth === 11) {
                        setViewMonth(0);
                        setViewYear((year) => year + 1);
                      } else {
                        setViewMonth((month) => month + 1);
                      }
                    }}
                  >
                    <Icon name="chevron_right" className="text-[1.1rem]" />
                  </button>
                </div>

                {mode === 'days' ? (
                  <>
                    <div className="grid grid-cols-7 gap-1 border-b border-outline-variant pb-1.5">
                      {WEEKDAYS.map((weekday) => (
                        <span key={weekday} className="text-center text-[11px] font-semibold text-outline">
                          {weekday}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1.5 grid grid-cols-7 gap-1">
                      {days.map((day, index) => {
                        if (day === null) {
                          return <span key={`empty-${index}`} />;
                        }

                        const isSelected =
                          selected !== null &&
                          selected.year === viewYear &&
                          selected.month === viewMonth &&
                          selected.day === day;
                        const isToday =
                          today.year === viewYear && today.month === viewMonth && today.day === day;

                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => selectDay(day)}
                            aria-label={`${day} ${MONTHS[viewMonth]} ${viewYear}`}
                            className={`inline-flex h-8 items-center justify-center rounded text-body-sm tabular-nums transition-colors ${
                              isSelected
                                ? 'bg-primary font-semibold text-on-primary'
                                : isToday
                                  ? 'border border-primary/40 font-semibold text-primary hover:bg-on-primary-container'
                                  : 'text-on-surface hover:bg-surface-container-low'
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : mode === 'months' ? (
                  <div className="grid grid-cols-3 gap-1.5">
                    {MONTHS_SHORT.map((month, index) => {
                      const isSelected = selected !== null && selected.year === viewYear && selected.month === index;

                      return (
                        <button
                          key={month}
                          type="button"
                          onClick={() => {
                            setViewMonth(index);
                            setMode('days');
                          }}
                          className={`rounded px-2 py-2 text-body-sm transition-colors ${
                            isSelected ? 'bg-primary font-semibold text-on-primary' : 'text-on-surface hover:bg-surface-container-low'
                          }`}
                        >
                          {month}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {years.map((year) => (
                      <button
                        key={year}
                        type="button"
                        onClick={() => {
                          setViewYear(year);
                          setMode('months');
                        }}
                        className={`rounded px-2 py-2 font-mono text-mono-md tabular-nums transition-colors ${
                          year === viewYear ? 'bg-primary font-semibold text-on-primary' : 'text-on-surface hover:bg-surface-container-low'
                        }`}
                      >
                        {year}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between border-t border-outline-variant pt-2">
                  <button
                    type="button"
                    onClick={selectToday}
                    className="inline-flex items-center gap-1 text-label-sm text-primary hover:underline"
                  >
                    <Icon name="today" className="text-[0.95rem]" />
                    Hari ini
                  </button>
                  <span className="font-mono text-[10px] tabular-nums text-outline">d/m/yyyy</span>
                </div>
              </div>,
              document.body,
            )
          : null}
      </div>
    </FieldShell>
  );
}

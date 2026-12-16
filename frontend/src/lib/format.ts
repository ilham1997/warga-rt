export function formatCurrency(value: number | string | null | undefined): string {
  const amount = typeof value === 'string' ? Number(value) : (value ?? 0);

  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatNumber(value: number | string | null | undefined): string {
  const amount = typeof value === 'string' ? Number(value) : (value ?? 0);

  return new Intl.NumberFormat('id-ID').format(Number.isFinite(amount) ? amount : 0);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatPeriod(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const [year, month] = value.split('-');

  if (!year || !month) {
    return value;
  }

  const date = new Date(Number(year), Number(month) - 1, 1);

  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(date);
}

export function formatMonthShort(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }

  const [year, month] = value.split('-');
  const date = new Date(Number(year), Number(month) - 1, 1);

  return new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(date);
}

export function initials(name: string | null | undefined): string {
  if (!name) {
    return '?';
  }

  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function inputDate(value: string | null | undefined): string {
  if (!value) {
    return '';
  }

  return value.slice(0, 10);
}

export function clampPercent(value: number, max = 100): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(max, Math.max(0, Math.round(value)));
}

export function formatRegionCode(code: string | null | undefined): string {
  if (!code) {
    return '';
  }

  const chunks = code.length === 10 ? [2, 2, 2, 4] : code.length === 6 ? [2, 2, 2] : code.length === 4 ? [2, 2] : [code.length];
  let offset = 0;

  return chunks
    .map((length) => {
      const chunk = code.slice(offset, offset + length);
      offset += length;

      return chunk;
    })
    .filter(Boolean)
    .join('.');
}

export interface AgeDetail {
  years: number;
  months: number;
  days: number;
  totalDays: number;
  category: 'Balita' | 'Anak' | 'Remaja' | 'Dewasa' | 'Lansia';
  label: string;
}

export function calculateAge(birthDate: string | null | undefined, referenceDate: Date = new Date()): AgeDetail | null {
  if (!birthDate) {
    return null;
  }

  const [year, month, day] = birthDate.slice(0, 10).split('-').map(Number);

  if (!year || !month || !day) {
    return null;
  }

  const birth = new Date(year, month - 1, day);
  const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());

  if (
    Number.isNaN(birth.getTime()) ||
    birth.getFullYear() !== year ||
    birth.getMonth() !== month - 1 ||
    birth.getDate() !== day ||
    birth.getTime() > today.getTime()
  ) {
    return null;
  }

  const totalMonths = (today.getFullYear() - birth.getFullYear()) * 12 + (today.getMonth() - birth.getMonth());
  let ageMonths = totalMonths;
  let anchor = new Date(birth.getFullYear(), birth.getMonth() + ageMonths, birth.getDate());

  while (anchor.getTime() > today.getTime() && ageMonths > 0) {
    ageMonths -= 1;
    anchor = new Date(birth.getFullYear(), birth.getMonth() + ageMonths, birth.getDate());
  }

  const years = Math.floor(ageMonths / 12);
  const months = ageMonths % 12;
  const days = Math.max(0, Math.floor((today.getTime() - anchor.getTime()) / 86_400_000));
  const totalDays = Math.floor((today.getTime() - birth.getTime()) / 86_400_000);
  const category: AgeDetail['category'] =
    years < 5 ? 'Balita' : years < 13 ? 'Anak' : years < 18 ? 'Remaja' : years < 60 ? 'Dewasa' : 'Lansia';

  const parts: string[] = [];

  if (years > 0) {
    parts.push(`${years} tahun`);
  }

  if (months > 0) {
    parts.push(`${months} bulan`);
  }

  if (days > 0) {
    parts.push(`${days} hari`);
  }

  return {
    years,
    months,
    days,
    totalDays,
    category,
    label: parts.length > 0 ? parts.join(' ') : '0 hari',
  };
}

export function formatAgeShort(birthDate: string | null | undefined): string {
  const age = calculateAge(birthDate);

  if (!age) {
    return '';
  }

  if (age.years > 0) {
    return `${age.years} thn`;
  }

  if (age.months > 0) {
    return `${age.months} bln`;
  }

  return `${age.days} hr`;
}

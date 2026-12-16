import { Icon } from './Icon';

interface PaginationProps {
  page: number;
  lastPage: number;
  total: number;
  from: number | null;
  to: number | null;
  onPageChange: (page: number) => void;
}

export function Pagination({ page, lastPage, total, from, to, onPageChange }: PaginationProps) {
  if (total === 0) {
    return null;
  }

  return (
    <div className="flex flex-col items-center justify-between gap-gutter-sm border-t border-outline-variant px-gutter-md py-gutter-sm sm:flex-row">
      <p className="text-body-sm text-on-surface-variant">
        Menampilkan <span className="font-semibold text-on-surface">{from ?? 0}</span>–
        <span className="font-semibold text-on-surface">{to ?? 0}</span> dari{' '}
        <span className="font-semibold text-on-surface">{total}</span> data
      </p>
      <div className="flex items-center gap-gutter-xs">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-label-sm text-on-surface-variant transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="chevron_left" className="text-[1rem]" />
          Sebelumnya
        </button>
        <span className="px-2 text-label-sm text-on-surface-variant">
          {page} / {Math.max(1, lastPage)}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= lastPage}
          className="inline-flex items-center gap-1 rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1.5 text-label-sm text-on-surface-variant transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-40"
        >
          Berikutnya
          <Icon name="chevron_right" className="text-[1rem]" />
        </button>
      </div>
    </div>
  );
}

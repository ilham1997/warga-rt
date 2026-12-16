import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { IconButton } from './Button';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const sizes = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
};

let scrollLockCount = 0;
let originalBodyOverflow = '';

function lockBodyScroll() {
  if (scrollLockCount === 0) {
    originalBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLockCount += 1;

  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    scrollLockCount = Math.max(0, scrollLockCount - 1);
    if (scrollLockCount === 0) {
      document.body.style.overflow = originalBodyOverflow;
      originalBodyOverflow = '';
    }
  };
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md' }: ModalProps) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };

    const releaseScrollLock = lockBodyScroll();
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      releaseScrollLock();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-gutter-lg">
      <button
        type="button"
        aria-label="Tutup panel"
        className="absolute inset-0 bg-inverse-surface/40 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-lg border border-outline-variant bg-surface-container-lowest shadow-modal sm:rounded-md ${sizes[size]}`}
      >
        <div className="flex items-start justify-between gap-gutter-md border-b border-outline-variant px-gutter-lg py-gutter-md">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
            {description ? <p className="text-body-sm text-on-surface-variant">{description}</p> : null}
          </div>
          <IconButton icon="close" label="Tutup" onClick={onClose} />
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-gutter-lg py-gutter-lg">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-gutter-sm border-t border-outline-variant bg-surface-container-low px-gutter-lg py-gutter-md">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-outline-variant bg-surface-container-lowest px-gutter-md py-2 text-label-lg text-on-surface-variant hover:bg-surface-container-low"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex items-center gap-gutter-sm rounded px-gutter-md py-2 text-label-lg text-on-primary disabled:opacity-60 ${
              tone === 'danger' ? 'bg-error hover:bg-error/90' : 'bg-primary hover:bg-primary-container'
            }`}
          >
            {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon name="warning" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-body-md text-on-surface-variant">{description}</p>
    </Modal>
  );
}

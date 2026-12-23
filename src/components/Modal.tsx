import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
  compactHeader?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
  maxWidth = 'max-w-lg',
  compactHeader = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="fixed inset-0 bg-slate-950/65 dark:bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div
        className={`relative z-10 w-full ${maxWidth} max-h-[94vh] overflow-y-auto overscroll-contain rounded-t-[28px] sm:rounded-3xl ak-surface border border-[var(--ak-border)] shadow-2xl`}
        style={{ color: 'var(--ak-text)' }}
      >
        <div
          className={`sticky top-0 z-10 flex items-center justify-between px-5 ${
            compactHeader ? 'py-3' : 'py-4'
          } border-b border-[var(--ak-border)] ak-glass-bar`}
        >
          <h3 className="text-base sm:text-lg font-bold tracking-tight truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl opacity-70 hover:opacity-100 hover:bg-[var(--ak-surface-alt)] transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className={`${compactHeader ? 'p-4 pb-10 sm:pb-4' : 'p-5 pb-10 sm:pb-5'} safe-bottom`}>{children}</div>
      </div>
    </div>
  );
};

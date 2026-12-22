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
        className={`relative z-10 w-full ${maxWidth} max-h-[94vh] overflow-y-auto rounded-t-[28px] sm:rounded-3xl bg-white dark:bg-[#11151C] text-slate-900 dark:text-[#F4F6FA] border border-slate-200 dark:border-white/10 shadow-2xl`}
      >
        <div
          className={`sticky top-0 z-10 flex items-center justify-between px-5 ${
            compactHeader ? 'py-3' : 'py-4'
          } border-b border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#11151C]/95 backdrop-blur-md`}
        >
          <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-[#F4F6FA] truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1B2230] transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className={`${compactHeader ? 'p-4' : 'p-5'} safe-bottom`}>{children}</div>
      </div>
    </div>
  );
};

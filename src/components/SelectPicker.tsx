import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Modal } from './Modal';
import { IconBadge } from './IconBadge';

export interface SelectPickerOption {
  value: string;
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: string;
  color?: string;
}

interface SelectPickerProps {
  label?: string;
  value: string;
  options: SelectPickerOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  compact?: boolean;
}

export const SelectPicker: React.FC<SelectPickerProps> = ({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select...',
  className = '',
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl ak-surface-alt border border-[var(--ak-border)] hover:border-brand-500/40 transition-colors cursor-pointer ${
          compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {selected?.icon && (
            <span
              className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${selected.color || '#10b981'}20` }}
            >
              <IconBadge
                name={selected.icon}
                className="w-3.5 h-3.5"
                style={{ color: selected.color || '#10b981' }}
              />
            </span>
          )}
          {selected?.badge && !selected.icon && (
            <span className="px-2 py-0.5 rounded-md ak-surface border border-[var(--ak-border)] text-[11px] font-bold shrink-0">
              {selected.badge}
            </span>
          )}
          <span className="font-semibold truncate">
            {selected ? selected.title : placeholder}
          </span>
        </div>
        <ChevronDown className="w-4 h-4 opacity-60 shrink-0" />
      </button>

      <Modal open={open} onClose={() => setOpen(false)} title={label || placeholder} maxWidth="max-w-md" compactHeader>
        <div className="space-y-1.5 max-h-[60vh] overflow-y-auto pr-0.5">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-brand-500 bg-brand-500/12'
                    : 'border-[var(--ak-border)] ak-surface-alt hover:border-brand-500/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {opt.icon && (
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${opt.color || '#10b981'}22` }}
                    >
                      <IconBadge
                        name={opt.icon}
                        className="w-4 h-4"
                        style={{ color: opt.color || '#10b981' }}
                      />
                    </span>
                  )}
                  {opt.badge && (
                    <span className="min-w-[46px] text-center px-2 py-1 rounded-lg ak-surface border border-[var(--ak-border)] text-xs font-extrabold shrink-0">
                      {opt.badge}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {opt.title}
                    </div>
                    {opt.subtitle && (
                      <div className="text-xs opacity-65 truncate">
                        {opt.subtitle}
                      </div>
                    )}
                  </div>
                </div>
                {active && (
                  <span className="w-6 h-6 rounded-full bg-brand-500 text-on-brand flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
};

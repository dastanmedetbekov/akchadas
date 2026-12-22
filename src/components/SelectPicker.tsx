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
        className={`w-full flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200/75 dark:hover:bg-[#1F2735] text-slate-900 dark:text-[#F4F6FA] border border-slate-200 dark:border-white/10 transition-colors cursor-pointer ${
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
            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#11151C] border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-800 dark:text-slate-200 shrink-0">
              {selected.badge}
            </span>
          )}
          <span className="font-semibold truncate text-slate-900 dark:text-[#F4F6FA]">
            {selected ? selected.title : placeholder}
          </span>
        </div>
        <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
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
                    ? 'border-emerald-500 bg-emerald-500/12 dark:bg-emerald-500/15'
                    : 'border-slate-200/80 dark:border-white/[0.06] bg-slate-50 dark:bg-[#181E28] hover:border-slate-300 dark:hover:border-white/15'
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
                    <span className="min-w-[46px] text-center px-2 py-1 rounded-lg bg-white dark:bg-[#11151C] border border-slate-200 dark:border-white/10 text-xs font-extrabold text-slate-900 dark:text-[#F4F6FA] shrink-0">
                      {opt.badge}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-[#F4F6FA] truncate">
                      {opt.title}
                    </div>
                    {opt.subtitle && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {opt.subtitle}
                      </div>
                    )}
                  </div>
                </div>
                {active && (
                  <span className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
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

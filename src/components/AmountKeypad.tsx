import React, { useEffect, useMemo } from 'react';
import { Delete } from 'lucide-react';
import type { Language } from '../types/budget';

/**
 * Pure safe arithmetic evaluator (no eval / Function).
 * Supports +, -, *, / with standard operator precedence and decimal numbers.
 * Trailing operators are trimmed gracefully so live evaluation always works.
 */
export function evaluateAmountExpression(raw: string): number {
  const cleaned = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '.')
    .replace(/\s+/g, '');

  if (!cleaned) return 0;

  // Strip trailing operators or dots
  const normalized = cleaned.replace(/[+\-*/.]+$/, '');
  if (!normalized) return 0;

  const tokens: string[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch >= '0' && ch <= '9' || ch === '.') {
      let numStr = ch;
      i++;
      let hasDot = ch === '.';
      while (i < normalized.length && ((normalized[i] >= '0' && normalized[i] <= '9') || (normalized[i] === '.' && !hasDot))) {
        if (normalized[i] === '.') hasDot = true;
        numStr += normalized[i];
        i++;
      }
      tokens.push(numStr);
    } else if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push(ch);
      i++;
    } else {
      i++;
    }
  }

  if (tokens.length === 0) return 0;

  // Handle leading unary minus
  if (tokens[0] === '-' && tokens.length >= 2) {
    tokens.splice(0, 2, String(-parseFloat(tokens[1])));
  } else if (tokens[0] === '+' || tokens[0] === '*' || tokens[0] === '/') {
    tokens.shift();
  }
  if (tokens.length === 0) return 0;

  // Pass 1: multiplication and division
  const pass1: (number | string)[] = [];
  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok === '*' || tok === '/') {
      const left = typeof pass1[pass1.length - 1] === 'number' ? (pass1.pop() as number) : 0;
      const rightRaw = tokens[idx + 1];
      const right = rightRaw !== undefined ? parseFloat(rightRaw) : NaN;
      if (!Number.isFinite(right)) {
        pass1.push(left);
      } else if (tok === '*') {
        pass1.push(left * right);
      } else {
        pass1.push(right === 0 ? 0 : left / right);
      }
      idx += 2;
    } else if (tok === '+' || tok === '-') {
      pass1.push(tok);
      idx++;
    } else {
      const n = parseFloat(tok);
      pass1.push(Number.isFinite(n) ? n : 0);
      idx++;
    }
  }

  // Pass 2: addition and subtraction
  let result = typeof pass1[0] === 'number' ? pass1[0] : 0;
  for (let j = 1; j < pass1.length; j += 2) {
    const op = pass1[j];
    const rhs = typeof pass1[j + 1] === 'number' ? (pass1[j + 1] as number) : 0;
    if (op === '+') result += rhs;
    else if (op === '-') result -= rhs;
  }

  if (!Number.isFinite(result) || result <= 0) return 0;
  return Math.round(result * 100) / 100;
}

function currencyUnit(currency: string, lang: Language): string {
  if (currency === 'KGS') return lang === 'ru' ? 'сом' : 'KGS';
  if (currency === 'USD') return '$';
  if (currency === 'EUR') return '€';
  if (currency === 'RUB') return '₽';
  if (currency === 'KZT') return '₸';
  return currency;
}

function formatReadout(num: number, lang: Language): string {
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: num % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  }).format(num);
}

interface AmountKeypadProps {
  expression: string;
  onChange: (nextExpr: string) => void;
  currency: string;
  lang: Language;
  submitLabel: string;
  onSubmit: () => void;
  tone?: 'expense' | 'income' | 'transfer' | 'neutral';
  captureKeyboard?: boolean;
  label?: string;
}

const OPERATORS = ['+', '-', '*', '/'];

export const AmountKeypad: React.FC<AmountKeypadProps> = ({
  expression,
  onChange,
  currency,
  lang,
  submitLabel,
  onSubmit,
  tone = 'expense',
  captureKeyboard = true,
  label,
}) => {
  const evaluated = useMemo(() => evaluateAmountExpression(expression), [expression]);
  const hasOperator = /[+\-*/]/.test(expression.replace(/^-/, ''));
  const unit = currencyUnit(currency, lang);

  const quickChips =
    currency === 'USD' || currency === 'EUR' || currency === 'GBP' || currency === 'USDT'
      ? [5, 10, 50, 100]
      : [100, 500, 1000, 5000];

  const triggerHaptic = () => {
    try {
      navigator.vibrate?.(8);
    } catch {
      // ignore
    }
  };

  const appendChar = (ch: string) => {
    triggerHaptic();
    const cur = expression;

    if (OPERATORS.includes(ch)) {
      if (!cur) return;
      if (OPERATORS.includes(cur[cur.length - 1])) {
        onChange(cur.slice(0, -1) + ch);
      } else {
        onChange(cur + ch);
      }
      return;
    }

    if (ch === '.') {
      const lastSeg = cur.split(/[+\-*/]/).pop() || '';
      if (lastSeg.includes('.')) return;
      onChange(lastSeg === '' ? `${cur}0.` : `${cur}.`);
      return;
    }

    // Digit
    if (cur.length >= 22) return;
    if (cur === '0' && ch === '0') return;
    if (cur === '0' && ch !== '0') {
      onChange(ch);
      return;
    }
    const segs = cur.split(/([+\-*/])/);
    const last = segs[segs.length - 1];
    if (last && last.includes('.') && last.split('.')[1].length >= 2) return;
    onChange(cur + ch);
  };

  const handleBackspace = () => {
    triggerHaptic();
    onChange(expression.slice(0, -1));
  };

  const handleClear = () => {
    triggerHaptic();
    onChange('');
  };

  const handleQuickAdd = (delta: number) => {
    triggerHaptic();
    const next = Math.round((evaluated + delta) * 100) / 100;
    onChange(String(next));
  };

  // Physical keyboard support (Linux Desktop) when no text input is focused
  useEffect(() => {
    if (!captureKeyboard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || active?.isContentEditable) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendChar(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        appendChar('.');
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        appendChar(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        handleClear();
      } else if (e.key === 'Enter' && evaluated > 0) {
        e.preventDefault();
        onSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [captureKeyboard, expression, evaluated, onSubmit]);

  const prettyExpr = expression
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/-/g, ' − ');

  const displayText = expression ? formatReadout(evaluated, lang) : '0';
  const sizeClass =
    displayText.length > 12 ? 'text-2xl' : displayText.length > 9 ? 'text-3xl' : 'text-4xl';

  const submitStyles =
    tone === 'income'
      ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25 text-white'
      : tone === 'transfer'
      ? 'bg-sky-500 hover:bg-sky-600 shadow-sky-500/25 text-white'
      : tone === 'neutral'
      ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25 text-white'
      : 'bg-rose-500 hover:bg-rose-600 shadow-rose-500/25 text-white';

  const keyDigit =
    'numpad-key h-12 sm:h-13 rounded-2xl bg-slate-100 dark:bg-[#1B2230] hover:bg-slate-200/80 dark:hover:bg-[#242D40] border border-slate-200/80 dark:border-white/[0.07] text-xl font-semibold text-slate-900 dark:text-[#F4F6FA] flex items-center justify-center cursor-pointer num-tabular';
  const keyOp =
    'numpad-key h-12 sm:h-13 rounded-2xl bg-emerald-500/12 dark:bg-emerald-500/16 hover:bg-emerald-500/20 border border-emerald-500/25 text-xl font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-center cursor-pointer';

  return (
    <div className="space-y-3 select-none">
      {/* Live Calculator Display */}
      <div className="px-4 py-3.5 rounded-2xl bg-slate-100/90 dark:bg-[#151A24] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="h-4 text-xs font-medium text-slate-500 dark:text-slate-400 truncate num-tabular">
            {hasOperator ? prettyExpr : label || ''}
          </div>
          <div className="flex items-baseline gap-2 min-w-0">
            <span
              className={`${sizeClass} font-extrabold tracking-tight num-tabular text-slate-900 dark:text-[#F4F6FA] truncate`}
            >
              {expression && !hasOperator && expression.endsWith('.') ? `${displayText}.` : displayText}
            </span>
            <span className="text-sm font-bold text-slate-500 dark:text-slate-400 shrink-0">{unit}</span>
          </div>
        </div>
        {expression && (
          <button
            type="button"
            onClick={handleClear}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1F2735] border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer shrink-0"
          >
            C
          </button>
        )}
      </div>

      {/* Quick-Add Preset Chips */}
      <div className="grid grid-cols-4 gap-2">
        {quickChips.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => handleQuickAdd(chip)}
            className="numpad-key py-1.5 rounded-xl bg-slate-100 dark:bg-[#181E28] hover:bg-slate-200 dark:hover:bg-[#222B3B] border border-slate-200/80 dark:border-white/[0.07] text-xs font-bold text-slate-700 dark:text-slate-200 num-tabular cursor-pointer"
          >
            +{chip}
          </button>
        ))}
      </div>

      {/* 4x4 Calculator Keypad Grid */}
      <div className="grid grid-cols-4 gap-2">
        <button type="button" onClick={() => appendChar('7')} className={keyDigit}>7</button>
        <button type="button" onClick={() => appendChar('8')} className={keyDigit}>8</button>
        <button type="button" onClick={() => appendChar('9')} className={keyDigit}>9</button>
        <button type="button" onClick={() => appendChar('/')} className={keyOp} aria-label="Divide">÷</button>

        <button type="button" onClick={() => appendChar('4')} className={keyDigit}>4</button>
        <button type="button" onClick={() => appendChar('5')} className={keyDigit}>5</button>
        <button type="button" onClick={() => appendChar('6')} className={keyDigit}>6</button>
        <button type="button" onClick={() => appendChar('*')} className={keyOp} aria-label="Multiply">×</button>

        <button type="button" onClick={() => appendChar('1')} className={keyDigit}>1</button>
        <button type="button" onClick={() => appendChar('2')} className={keyDigit}>2</button>
        <button type="button" onClick={() => appendChar('3')} className={keyDigit}>3</button>
        <button type="button" onClick={() => appendChar('-')} className={keyOp} aria-label="Subtract">−</button>

        <button type="button" onClick={() => appendChar('.')} className={keyDigit}>.</button>
        <button type="button" onClick={() => appendChar('0')} className={keyDigit}>0</button>
        <button
          type="button"
          onClick={handleBackspace}
          className="numpad-key h-12 sm:h-13 rounded-2xl bg-slate-100 dark:bg-[#1B2230] hover:bg-rose-500/15 border border-slate-200/80 dark:border-white/[0.07] text-slate-700 dark:text-slate-200 hover:text-rose-500 flex items-center justify-center cursor-pointer"
          aria-label="Backspace"
        >
          <Delete className="w-5 h-5" />
        </button>
        <button type="button" onClick={() => appendChar('+')} className={keyOp} aria-label="Add">+</button>
      </div>

      {/* Full-width Primary CTA */}
      <button
        type="button"
        disabled={evaluated <= 0}
        onClick={() => {
          triggerHaptic();
          onSubmit();
        }}
        className={`w-full py-3.5 px-5 rounded-2xl font-bold text-sm shadow-lg transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer num-tabular ${submitStyles}`}
      >
        {evaluated > 0 ? `${submitLabel} · ${formatReadout(evaluated, lang)} ${unit}` : submitLabel}
      </button>
    </div>
  );
};

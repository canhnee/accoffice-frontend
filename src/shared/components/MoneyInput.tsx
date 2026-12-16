import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';
import { X } from 'lucide-react';

const DEFAULT_MAX_DIGITS = 15;

export function normalizeMoneyDigits(value: string, maxDigits = DEFAULT_MAX_DIGITS): string {
  return value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
}

export function formatMoneyDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function caretIndexForDigits(formatted: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) {
      seen++;
      if (seen === digitsBefore) return i + 1;
    }
  }
  return formatted.length;
}

export interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  /** Chuỗi chữ số thuần (ví dụ `'1080000'` hoặc `''`). */
  value: string;
  onValueChange: (digits: string) => void;
  maxDigits?: number;
  suffix?: string;
  clearable?: boolean;
}

export function MoneyInput({
  value,
  onValueChange,
  maxDigits = DEFAULT_MAX_DIGITS,
  suffix = 'VND',
  clearable = true,
  className = '',
  disabled,
  readOnly,
  placeholder = '0',
  ...rest
}: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretDigits = useRef<number | null>(null);

  const normalized = normalizeMoneyDigits(value, maxDigits);
  const formatted = normalized ? formatMoneyDigits(normalized) : '';
  const showClear = clearable && normalized !== '' && !disabled && !readOnly;

  useLayoutEffect(() => {
    if (pendingCaretDigits.current === null || !inputRef.current) return;
    const pos = caretIndexForDigits(formatted, pendingCaretDigits.current);
    inputRef.current.setSelectionRange(pos, pos);
    pendingCaretDigits.current = null;
  }, [formatted]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawValue = e.target.value;
    const selStart = e.target.selectionStart ?? rawValue.length;
    const digitsBefore = rawValue.slice(0, selStart).replace(/\D/g, '').length;
    const next = normalizeMoneyDigits(rawValue, maxDigits);
    pendingCaretDigits.current = next === '0' && digitsBefore > 1 ? 1 : digitsBefore;
    onValueChange(next);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    rest.onKeyDown?.(e);
    if (e.defaultPrevented || e.key !== 'Backspace') return;
    const input = e.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    if (start === null || end === null || start !== end || start === 0) return;
    if (input.value[start - 1] === '.') {
      e.preventDefault();
      const digitsBefore = input.value.slice(0, start).replace(/\D/g, '').length;
      if (digitsBefore <= 0) return;
      const targetDigitIndex = digitsBefore - 1;
      const nextDigits = normalized.slice(0, targetDigitIndex) + normalized.slice(targetDigitIndex + 1);
      pendingCaretDigits.current = targetDigitIndex;
      onValueChange(normalizeMoneyDigits(nextDigits, maxDigits));
    }
  }

  function handleClear() {
    onValueChange('');
    inputRef.current?.focus();
  }

  const rightPad = showClear && suffix ? 'pr-20' : suffix ? 'pr-13' : showClear ? 'pr-9' : '';

  return (
    <div className="relative flex items-center">
      <input
        {...rest}
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        readOnly={readOnly}
        placeholder={placeholder}
        value={formatted}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        className={`control font-semibold tabular-nums ${rightPad} ${className}`.trim()}
      />
      {(showClear || suffix) && (
        <div className="absolute right-2 flex items-center gap-1">
          {showClear && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Xóa số tiền"
              title="Xóa số tiền"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={14} />
            </button>
          )}
          {suffix && (
            <span className="pointer-events-none select-none rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500">
              {suffix}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

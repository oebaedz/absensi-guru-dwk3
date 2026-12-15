import { Calendar } from 'lucide-react';
import React, { useRef } from 'react';
import { formatDateDdMmYyyy } from '../utils/formatters.ts';

interface DatePickerFieldProps {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}

export function DatePickerField({
  value,
  onChange,
  required = false,
  placeholder = 'dd/mm/yyyy',
  className = '',
  ariaLabel = 'Pilih tanggal',
}: DatePickerFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      onClick={() => {
        const el = inputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
        if (el?.showPicker) {
          try {
            el.showPicker();
          } catch {
            el.focus();
          }
        }
      }}
      className={`relative flex min-w-0 cursor-pointer items-center justify-center gap-1.5 select-none ${className}`}
    >
      <Calendar className="h-3.5 w-3.5 shrink-0 text-[#4B6B5C]" />
      <span
        className={`font-mono-nums truncate text-xs font-semibold sm:text-sm ${
          value ? 'text-[#0F291E]' : 'text-[#7E9A8C]'
        }`}
      >
        {value ? formatDateDdMmYyyy(value) : placeholder}
      </span>
      <input
        ref={inputRef}
        type="date"
        value={value}
        required={required}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}

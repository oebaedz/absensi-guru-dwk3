import { Calendar } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatDateDdMmYyyy } from '../utils/formatters.ts';

interface DatePickerFieldProps {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}

function parseDdMmYyyyToIso(raw: string): string | null {
  const cleaned = raw.trim();
  const match = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatTypingDraft(nextRaw: string, prevDraft: string): string {
  const sanitized = nextRaw.replace(/[^\d/]/g, '').slice(0, 10);
  const isDeleting = sanitized.length < prevDraft.length;
  if (isDeleting) return sanitized;

  const parts = sanitized.split('/');
  if (parts.length === 1 && parts[0].length === 2) {
    return `${parts[0]}/`;
  }
  if (parts.length === 2 && parts[0].length <= 2 && parts[1].length === 2) {
    return `${parts[0]}/${parts[1]}/`;
  }
  return sanitized;
}

export function DatePickerField({
  value,
  onChange,
  required = false,
  placeholder = 'dd/mm/yyyy',
  className = '',
  ariaLabel = 'Pilih tanggal',
}: DatePickerFieldProps) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => (value ? formatDateDdMmYyyy(value) : ''));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(value ? formatDateDdMmYyyy(value) : '');
    }
  }, [value, isFocused]);

  function commitDraft(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      if (!required) {
        onChange('');
        setDraft('');
      } else {
        setDraft(value ? formatDateDdMmYyyy(value) : '');
      }
      return;
    }

    const iso = parseDdMmYyyyToIso(trimmed);
    if (iso) {
      onChange(iso);
      setDraft(formatDateDdMmYyyy(iso));
    } else {
      setDraft(value ? formatDateDdMmYyyy(value) : '');
    }
  }

  return (
    <div className={`flex min-w-0 items-center gap-1 ${className}`}>
      <div
        className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-emerald-50 hover:text-emerald-700"
        title="Buka kalender"
      >
        <Calendar className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        <input
          ref={dateInputRef}
          type="date"
          value={value}
          tabIndex={-1}
          aria-label={`Kalender ${ariaLabel}`}
          onClick={(e) => {
            const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
            try {
              el.showPicker?.();
            } catch {
              // Native indicator overlay still opens calendar on click
            }
          }}
          onChange={(e) => {
            const nextVal = e.target.value;
            if (nextVal) {
              onChange(nextVal);
              setDraft(formatDateDdMmYyyy(nextVal));
            }
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0"
        />
      </div>

      <input
        type="text"
        inputMode="numeric"
        value={draft}
        required={required}
        placeholder={placeholder}
        aria-label={ariaLabel}
        maxLength={10}
        onFocus={(e) => {
          setIsFocused(true);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = formatTypingDraft(e.target.value, draft);
          setDraft(next);
          if (/^\d{2}\/\d{2}\/\d{4}$/.test(next)) {
            const iso = parseDdMmYyyyToIso(next);
            if (iso) {
              onChange(iso);
            }
          }
        }}
        onBlur={() => {
          setIsFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            e.currentTarget.blur();
          }
        }}
        className="font-mono-nums w-[88px] min-w-0 flex-1 bg-transparent text-center text-xs font-semibold text-[#0F291E] placeholder:text-[#7E9A8C] focus:outline-none sm:w-[98px] sm:text-sm"
      />
    </div>
  );
}

import { CalendarOff, Palmtree, Plus, Trash2 } from 'lucide-react';
import React, { useState } from 'react';
import type { HolidayRecord } from '../types/attendance.ts';
import { DAY_NAMES_ID, formatIndonesianDate } from '../utils/formatters.ts';
import { DatePickerField } from './DatePickerField.tsx';

interface HolidaysTabProps {
  weeklyOffDays: number[];
  holidays: HolidayRecord[];
  onUpdateWeeklyOffDays: (days: number[]) => Promise<void>;
  onAddHoliday: (date: string, title: string) => Promise<void>;
  onDeleteHoliday: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function HolidaysTab({
  weeklyOffDays,
  holidays,
  onUpdateWeeklyOffDays,
  onAddHoliday,
  onDeleteHoliday,
  onNotify,
}: HolidaysTabProps) {
  const [date, setDate] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function toggleDay(dow: number) {
    const next = weeklyOffDays.includes(dow)
      ? weeklyOffDays.filter((d) => d !== dow)
      : [...weeklyOffDays, dow].sort((a, b) => a - b);
    try {
      await onUpdateWeeklyOffDays(next);
      onNotify('Pengaturan libur mingguan diperbarui', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui libur mingguan', 'error');
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
      {/* Weekly Recurring Holidays */}
      <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-5">
        <div className="flex items-center gap-2">
          <Palmtree className="h-4 w-4 text-sky-600 sm:h-5 sm:w-5" />
          <div>
            <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
              Libur Rutin Mingguan
            </h2>
            <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
              Default libur setiap hari Jum'at. Klik hari untuk mengaktifkan/menonaktifkan.
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-4 sm:gap-2.5 lg:grid-cols-2">
          {DAY_NAMES_ID.map((dayName, idx) => {
            const active = weeklyOffDays.includes(idx);
            return (
              <button
                key={dayName}
                type="button"
                onClick={() => toggleDay(idx)}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all sm:px-3.5 sm:py-3 sm:text-sm ${
                  active
                    ? 'border-sky-500 bg-sky-50 text-sky-900'
                    : 'border-[#E6EFEA] bg-[#F8FBF9] text-[#4B6B5C] hover:bg-white hover:text-[#0F291E]'
                }`}
              >
                <span>{dayName}</span>
                <span className="text-[11px] sm:text-xs">{active ? 'Libur' : 'Masuk'}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Holiday Dates */}
      <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-7">
        <div className="flex items-center gap-2">
          <CalendarOff className="h-4 w-4 text-amber-600 sm:h-5 sm:w-5" />
          <div>
            <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
              Hari Libur Khusus / Pondok
            </h2>
            <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
              Tambahkan tanggal libur nasional, haflah, ujian, atau libur semester.
            </p>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!date || !title.trim()) return;
            setSaving(true);
            try {
              await onAddHoliday(date, title);
              setDate('');
              setTitle('');
              onNotify('Tanggal libur berhasil ditambahkan', 'success');
            } catch (err) {
              onNotify(err instanceof Error ? err.message : 'Gagal menambah tanggal libur', 'error');
            } finally {
              setSaving(false);
            }
          }}
          className="mt-3.5 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-12"
        >
          <DatePickerField
            value={date}
            onChange={setDate}
            required
            placeholder="dd/mm/yyyy"
            ariaLabel="Tanggal libur"
            className="rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 focus-within:border-amber-500 focus-within:bg-white sm:col-span-4 sm:py-2.5"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Keterangan libur (mis. Libur Maulid)..."
            required
            className="min-w-0 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-amber-500 focus:bg-white focus:outline-none sm:col-span-5 sm:px-3.5 sm:py-2.5 sm:text-sm"
          />
          <button
            type="submit"
            disabled={saving || !date || !title.trim()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50 sm:col-span-3 sm:py-2.5 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Tambah Libur
          </button>
        </form>

        <div className="mt-3.5 max-h-80 space-y-2 overflow-y-auto pr-1 sm:mt-4">
          {holidays.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#6B8A7B] sm:py-8 sm:text-sm">
              Belum ada tanggal libur khusus yang ditambahkan.
            </p>
          ) : (
            holidays.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] px-3 py-2.5 text-[13px] sm:px-4 sm:py-3 sm:text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#0F291E]">{h.title}</p>
                  <p className="font-mono-nums text-[11px] text-[#4B6B5C] sm:text-xs">
                    {formatIndonesianDate(h.date)}
                  </p>
                </div>

                {confirmDeleteId === h.id ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await onDeleteHoliday(h.id);
                          setConfirmDeleteId(null);
                          onNotify('Tanggal libur dihapus', 'success');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal menghapus tanggal libur', 'error');
                        }
                      }}
                      className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                    >
                      Hapus?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-lg border border-[#DCE9E2] bg-white px-2 py-1 text-[11px] font-medium text-[#4B6B5C]"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(h.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label={`Hapus libur ${h.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

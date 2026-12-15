import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Palmtree,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import type { AttendanceRecord, HolidayRecord } from '../types/attendance.ts';
import { DAY_NAMES_ID, formatIndonesianDate, formatIndonesianMonth, isHolidayDate } from '../utils/formatters.ts';

interface CalendarTabProps {
  todayWib: string;
  attendances: AttendanceRecord[];
  holidays: HolidayRecord[];
  weeklyOffDays: number[];
  totalScheduledClasses: number;
  onJumpToAttendance: (date: string) => void;
}

export function CalendarTab({
  todayWib,
  attendances,
  holidays,
  weeklyOffDays,
  totalScheduledClasses,
  onJumpToAttendance,
}: CalendarTabProps) {
  const [month, setMonth] = useState(() => todayWib.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayWib);

  const byDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of attendances) {
      if (!r.date.startsWith(month)) continue;
      const list = map.get(r.date) || [];
      list.push(r);
      map.set(r.date, list);
    }
    return map;
  }, [attendances, month]);

  const calendarCells = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Min..6=Sab
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<{ date: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDow; i++) cells.push({ date: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${month}-${String(d).padStart(2, '0')}`;
      cells.push({ date: iso, dayNum: d });
    }
    return cells;
  }, [month]);

  const monthStats = useMemo(() => {
    const monthRecords = attendances.filter((a) => a.date.startsWith(month));
    const activeDays = new Set(monthRecords.map((a) => a.date)).size;
    const hadir = monthRecords.filter((a) => a.status === 'Hadir').length;
    const absent = monthRecords.length - hadir;
    const pct = monthRecords.length > 0 ? Math.round((hadir / monthRecords.length) * 100) : 0;
    return { activeDays, totalSessions: monthRecords.length, absent, pct };
  }, [attendances, month]);

  function shiftMonth(delta: number) {
    const [y, m] = month.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    setMonth(next.toISOString().slice(0, 7));
  }

  const selectedRecords = useMemo(
    () =>
      attendances
        .filter((a) => a.date === selectedDate)
        .sort((a, b) => a.class_name.localeCompare(b.class_name, 'id')),
    [attendances, selectedDate]
  );

  const selectedHoliday = useMemo(
    () => isHolidayDate(selectedDate, holidays, weeklyOffDays),
    [selectedDate, holidays, weeklyOffDays]
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Month Summary Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3 sm:p-4">
          <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Hari Aktif Tercatat</p>
          <p className="font-display mt-0.5 text-lg font-bold text-[#0F291E] tabular-nums sm:mt-1 sm:text-2xl">
            {monthStats.activeDays} hari
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3 sm:p-4">
          <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Total Sesi Mengajar</p>
          <p className="font-display mt-0.5 text-lg font-bold text-[#0F291E] tabular-nums sm:mt-1 sm:text-2xl">
            {monthStats.totalSessions}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3 sm:p-4">
          <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Persentase Hadir</p>
          <p className="font-display mt-0.5 text-lg font-bold text-emerald-700 tabular-nums sm:mt-1 sm:text-2xl">
            {monthStats.pct}%
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3 sm:p-4">
          <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Berhalangan (S/I/A)</p>
          <p className="font-display mt-0.5 text-lg font-bold text-amber-600 tabular-nums sm:mt-1 sm:text-2xl">
            {monthStats.absent} sesi
          </p>
        </div>
      </div>

      {/* Main Calendar + Day Inspector */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12 lg:items-start">
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div>
              <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Kalender Kehadiran Bulanan</p>
              <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-xl">
                {formatIndonesianMonth(month)}
              </h2>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] text-[#0F291E] hover:bg-white sm:h-auto sm:w-auto sm:p-2"
                aria-label="Bulan sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMonth(todayWib.slice(0, 7));
                  setSelectedDate(todayWib);
                }}
                className="h-9 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-2.5 text-xs font-semibold text-[#0F291E] hover:bg-white sm:h-auto sm:px-3 sm:py-2"
              >
                Bulan Ini
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] text-[#0F291E] hover:bg-white sm:h-auto sm:w-auto sm:p-2"
                aria-label="Bulan berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Legend */}
          <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px] text-[#4B6B5C] sm:mt-4 sm:gap-4 sm:text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500 sm:h-3 sm:w-3" />
              Semua Hadir
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-400 sm:h-3 sm:w-3" />
              Ada Berhalangan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-sky-300 sm:h-3 sm:w-3" />
              Hari Libur
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs border border-[#DCE9E2] bg-[#F8FBF9] sm:h-3 sm:w-3" />
              Belum Diisi
            </span>
          </div>

          {/* Weekday Headers */}
          <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#4B6B5C] sm:mt-4 sm:gap-1.5 sm:text-xs">
            {DAY_NAMES_ID.map((d, idx) => (
              <div
                key={d}
                className={`py-1 sm:py-1.5 ${weeklyOffDays.includes(idx) ? 'text-sky-700' : ''}`}
              >
                {d.slice(0, 3)}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.date || !cell.dayNum) {
                return <div key={`empty-${idx}`} className="h-14 rounded-xl bg-transparent sm:h-20" />;
              }
              const recs = byDate.get(cell.date) || [];
              const holiday = isHolidayDate(cell.date, holidays, weeklyOffDays);
              const hadirCount = recs.filter((r) => r.status === 'Hadir').length;
              const absentCount = recs.length - hadirCount;
              const isSelected = cell.date === selectedDate;
              const isToday = cell.date === todayWib;

              let cellStyle = 'border-[#E6EFEA] bg-[#F9FCFA] hover:border-emerald-300';
              if (holiday.isHoliday && recs.length === 0) {
                cellStyle = 'border-sky-200 bg-sky-50/75 hover:border-sky-400';
              } else if (recs.length > 0 && absentCount === 0) {
                cellStyle = 'border-emerald-200 bg-emerald-50/80 hover:border-emerald-400';
              } else if (recs.length > 0 && absentCount > 0) {
                cellStyle = 'border-amber-200 bg-amber-50/80 hover:border-amber-400';
              }

              return (
                <motion.button
                  key={cell.date}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setSelectedDate(cell.date!)}
                  className={`flex h-14 flex-col justify-between rounded-xl border p-1 text-left transition-all sm:h-20 sm:p-2 ${cellStyle} ${
                    isSelected ? 'ring-2 ring-emerald-600 ring-offset-1' : ''
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`font-mono-nums text-[11px] font-bold sm:text-xs ${
                        isToday
                          ? 'rounded-md bg-emerald-600 px-1 py-0.5 text-white sm:px-1.5'
                          : 'text-[#0F291E]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {holiday.isHoliday && (
                      <Palmtree className="h-3 w-3 text-sky-600 sm:h-3.5 sm:w-3.5" />
                    )}
                  </div>

                  {recs.length > 0 ? (
                    <div className="w-full space-y-0.5">
                      <p className="font-mono-nums text-center text-[10px] font-bold text-emerald-800 sm:hidden">
                        {hadirCount}/{recs.length}
                      </p>
                      <p className="font-mono-nums hidden truncate text-[11px] font-semibold text-emerald-800 sm:block">
                        H:{hadirCount}
                        {absentCount > 0 ? ` · T:${absentCount}` : ''}
                      </p>
                      <p className="font-mono-nums hidden truncate text-[10px] text-[#4B6B5C] sm:block">
                        {recs.length}/{totalScheduledClasses || recs.length} kls
                      </p>
                    </div>
                  ) : holiday.isHoliday ? (
                    <span className="truncate text-[9px] font-medium text-sky-700 sm:text-[10px]">
                      Libur
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#8EA89A]">—</span>
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Detail Tanggal</p>
              <h3 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                {formatIndonesianDate(selectedDate)}
              </h3>
            </div>
            <CalendarDays className="h-5 w-5 text-emerald-600" />
          </div>

          {selectedHoliday.isHoliday && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
              <Palmtree className="h-4 w-4 shrink-0 text-sky-600" />
              <span>{selectedHoliday.reason}</span>
            </div>
          )}

          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1 sm:mt-4 sm:max-h-80">
            {selectedRecords.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6B8A7B] sm:py-8 sm:text-sm">
                Belum ada catatan absensi pada tanggal ini.
              </p>
            ) : (
              selectedRecords.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] px-3 py-2 text-[13px] sm:text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0F291E]">
                      {r.class_name} · {r.teacher_name}
                    </p>
                    {r.substitute && (
                      <p className="truncate text-[11px] text-[#4B6B5C] sm:text-xs">
                        {r.substitute_kind === 'kegiatan' ? 'Kegiatan: ' : 'Pengganti: '}
                        {r.substitute}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-bold sm:text-xs ${
                      r.status === 'Hadir'
                        ? 'text-emerald-700'
                        : r.status === 'Sakit'
                          ? 'text-amber-600'
                          : r.status === 'Izin'
                            ? 'text-sky-700'
                            : 'text-rose-600'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => onJumpToAttendance(selectedDate)}
            className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 sm:mt-4 sm:text-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Buka di Tab Absensi</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

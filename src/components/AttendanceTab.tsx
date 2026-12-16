import confetti from 'canvas-confetti';
import {
  AlertCircle,
  CalendarHeart,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  HeartPulse,
  Palmtree,
  PartyPopper,
  Send,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { useMemo, useState } from 'react';
import type {
  AttendanceRecord,
  AttendanceStatus,
  HolidayRecord,
  Schedule,
  Teacher,
} from '../types/attendance.ts';
import { formatIndonesianDate, isHolidayDate, shiftIsoDate } from '../utils/formatters.ts';
import { DatePickerField } from './DatePickerField.tsx';
import { SubstituteModal } from './SubstituteModal.tsx';

interface AttendanceTabProps {
  selectedDate: string;
  todayWib: string;
  schedules: Schedule[];
  teachers: Teacher[];
  attendances: AttendanceRecord[];
  holidays: HolidayRecord[];
  weeklyOffDays: number[];
  onChangeDate: (date: string) => void;
  onSaveAttendance: (payload: {
    date: string;
    class_name: string;
    teacher_name: string;
    status: AttendanceStatus;
    substitute?: string;
    substitute_kind?: '' | 'guru' | 'kegiatan';
    note?: string;
  }) => Promise<void>;
  onBulkPresent: (date: string) => Promise<void>;
  onDeleteAttendance: (id: string) => Promise<void>;
  onAddActivity: (name: string) => Promise<Teacher>;
  onGoToSchedule: () => void;
  onGoToReports: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_OPTIONS: Array<{
  value: AttendanceStatus;
  label: string;
  activeClass: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: 'Hadir',
    label: 'Hadir',
    activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
    icon: Check,
  },
  {
    value: 'Sakit',
    label: 'Sakit',
    activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
    icon: HeartPulse,
  },
  {
    value: 'Izin',
    label: 'Izin',
    activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
    icon: Clock,
  },
  {
    value: 'Alpha',
    label: 'Alpha',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
    icon: XCircle,
  },
];

export function AttendanceTab({
  selectedDate,
  todayWib,
  schedules,
  teachers,
  attendances,
  holidays,
  weeklyOffDays,
  onChangeDate,
  onSaveAttendance,
  onBulkPresent,
  onDeleteAttendance,
  onAddActivity,
  onGoToSchedule,
  onGoToReports,
  onNotify,
}: AttendanceTabProps) {
  const [overrideHoliday, setOverrideHoliday] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalTarget, setModalTarget] = useState<{
    class_name: string;
    teacher_name: string;
    status: AttendanceStatus;
    currentSubstitute: string;
    currentKind: '' | 'guru' | 'kegiatan';
  } | null>(null);

  const holidayInfo = useMemo(
    () => isHolidayDate(selectedDate, holidays, weeklyOffDays),
    [selectedDate, holidays, weeklyOffDays]
  );

  const dayRecords = useMemo(
    () => attendances.filter((a) => a.date === selectedDate),
    [attendances, selectedDate]
  );

  const recordByClass = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of dayRecords) map.set(r.class_name, r);
    return map;
  }, [dayRecords]);

  const sortedSchedules = useMemo(
    () => [...schedules].sort((a, b) => a.class_name.localeCompare(b.class_name, 'id')),
    [schedules]
  );

  const recordedCount = useMemo(
    () => sortedSchedules.filter((s) => recordByClass.has(s.class_name)).length,
    [sortedSchedules, recordByClass]
  );
  const totalCount = sortedSchedules.length;
  const pctComplete = totalCount > 0 ? Math.round((recordedCount / totalCount) * 100) : 0;
  const allCompleted = totalCount > 0 && recordedCount === totalCount;

  function fireCelebration() {
    confetti({
      particleCount: 55,
      spread: 65,
      origin: { y: 0.7 },
      colors: ['#10b981', '#f59e0b', '#0ea5e9', '#7c3aed'],
    });
  }

  async function handleStatusPress(schedule: Schedule, status: AttendanceStatus) {
    if (status !== 'Hadir') {
      const existing = recordByClass.get(schedule.class_name);
      setModalTarget({
        class_name: schedule.class_name,
        teacher_name: schedule.teacher_name,
        status,
        currentSubstitute: existing?.substitute || '',
        currentKind: existing?.substitute_kind || '',
      });
      return;
    }

    const wasIncomplete = !recordByClass.has(schedule.class_name);
    setBusyKey(schedule.class_name);
    try {
      await onSaveAttendance({
        date: selectedDate,
        class_name: schedule.class_name,
        teacher_name: schedule.teacher_name,
        status: 'Hadir',
        substitute: '',
        substitute_kind: '',
      });
      if (wasIncomplete && recordedCount + 1 === totalCount) {
        fireCelebration();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan absensi', 'error');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleBulkPresentClick() {
    setBusyKey('__bulk__');
    try {
      await onBulkPresent(selectedDate);
      fireCelebration();
      onNotify('Semua kelas yang belum diisi ditandai Hadir', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menandai hadir semua', 'error');
    } finally {
      setBusyKey(null);
    }
  }

  const showHolidayLock = holidayInfo.isHoliday && !overrideHoliday && dayRecords.length === 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Date & Quick Actions Bar */}
      <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5">
        <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
              Input Kehadiran · {formatIndonesianDate(selectedDate)}
            </p>
            <h2 className="font-display mt-0.5 text-lg font-bold text-[#0F291E] sm:text-2xl">
              Absensi Kelas Hari Ini
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-1 items-center justify-between rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] p-1 sm:flex-initial sm:justify-start">
              <button
                type="button"
                onClick={() => {
                  setOverrideHoliday(false);
                  onChangeDate(shiftIsoDate(selectedDate, -1));
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E] sm:h-auto sm:w-auto sm:p-2"
                aria-label="Hari sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <DatePickerField
                value={selectedDate}
                onChange={(val) => {
                  setOverrideHoliday(false);
                  if (val) onChangeDate(val);
                }}
                ariaLabel="Tanggal absensi"
                className="px-2 py-1"
              />
              <button
                type="button"
                onClick={() => {
                  setOverrideHoliday(false);
                  onChangeDate(shiftIsoDate(selectedDate, 1));
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E] sm:h-auto sm:w-auto sm:p-2"
                aria-label="Hari berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {selectedDate !== todayWib && (
              <button
                type="button"
                onClick={() => {
                  setOverrideHoliday(false);
                  onChangeDate(todayWib);
                }}
                className="h-11 rounded-xl border border-[#DCE9E2] bg-white px-3 text-xs font-semibold text-[#0F291E] whitespace-nowrap transition-colors hover:bg-[#F1F6F3] sm:h-auto sm:px-3.5 sm:py-2.5 sm:text-sm"
              >
                Hari Ini
              </button>
            )}

            {totalCount > 0 && !showHolidayLock && recordedCount < totalCount && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                disabled={busyKey === '__bulk__'}
                onClick={handleBulkPresentClick}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white whitespace-nowrap shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-60 sm:w-auto sm:px-4 sm:text-sm"
              >
                <CheckCheck className="h-4 w-4" />
                Tandai Semua Hadir
              </motion.button>
            )}
          </div>
        </div>

        {/* Daily Progress Bar */}
        {totalCount > 0 && !showHolidayLock && (
          <div className="mt-3.5 sm:mt-5">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium sm:text-xs">
              <span className="text-[#4B6B5C]">
                Progres Pengisian ({recordedCount} dari {totalCount} kelas)
              </span>
              <span className="font-mono-nums font-semibold text-emerald-700">{pctComplete}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E8F2EC] sm:h-2.5">
              <motion.div
                initial={false}
                animate={{ scaleX: pctComplete / 100 }}
                transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                style={{ transformOrigin: 'left' }}
                className="h-full w-full rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500"
              />
            </div>

            {allCompleted && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 sm:gap-2.5 sm:px-4 sm:py-2.5 sm:text-sm"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <PartyPopper className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Semua kelas hari ini sudah tercatat. Rekap harian siap dikirim!</span>
                </div>
                <button
                  type="button"
                  onClick={onGoToReports}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  Kirim Rekap WA
                </button>
              </motion.div>
            )}
          </div>
        )}
      </div>

      {/* Holiday Notice or Class Cards */}
      {showHolidayLock ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-emerald-50/60 p-6 text-center sm:p-8"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-sky-100 bg-white text-sky-600 shadow-xs sm:h-14 sm:w-14">
            <Palmtree className="h-6 w-6 sm:h-7 sm:w-7" />
          </div>
          <h3 className="font-display mt-3.5 text-base font-bold text-[#0F291E] sm:mt-4 sm:text-xl">
            {holidayInfo.reason}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#4B6B5C] sm:text-sm">
            Tanggal {formatIndonesianDate(selectedDate)} tercatat sebagai hari libur, sehingga absensi tidak diwajibkan.
          </p>
          <button
            type="button"
            onClick={() => setOverrideHoliday(true)}
            className="mt-4 rounded-xl border border-sky-300 bg-white px-4 py-2 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-50 sm:mt-5 sm:py-2.5 sm:text-sm"
          >
            Tetap Isi Absen Khusus
          </button>
        </motion.div>
      ) : totalCount === 0 ? (
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-6 text-center sm:p-10">
          <AlertCircle className="mx-auto h-9 w-9 text-amber-500 sm:h-10 sm:w-10" />
          <h3 className="font-display mt-3 text-base font-bold text-[#0F291E] sm:text-lg">
            Belum Ada Jadwal Kelas
          </h3>
          <p className="mt-1 text-xs text-[#4B6B5C] sm:text-sm">
            Tambahkan pemetaan kelas dan guru terlebih dahulu agar kartu absensi muncul di sini.
          </p>
          <button
            type="button"
            onClick={onGoToSchedule}
            className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 sm:py-2.5 sm:text-sm"
          >
            Atur Jadwal Kelas
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sortedSchedules.map((sch) => {
            const existing = recordByClass.get(sch.class_name);
            const activeStatus = existing?.status || '';
            const isBusy = busyKey === sch.class_name;

            return (
              <motion.div
                key={sch.id}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={`rounded-2xl border bg-white p-3.5 transition-colors sm:p-4 ${
                  existing ? 'border-[#CBE3D6]' : 'border-[#DCE9E2]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display flex items-baseline gap-1.5 truncate text-[15px] font-bold text-[#0F291E] sm:text-base">
                      <span className="truncate">{existing?.teacher_name || sch.teacher_name}</span>
                      <span className="shrink-0 text-[#8EA89A]">•</span>
                      <span className="shrink-0 text-xs font-extrabold text-emerald-700 sm:text-sm">
                        Kelas {sch.class_name}
                      </span>
                    </h3>
                    {!existing && (
                      <p className="mt-0.5 text-[11px] font-medium text-slate-400">Belum diisi</p>
                    )}
                  </div>

                  {existing && (
                    confirmDeleteId === existing.id ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyKey(sch.class_name);
                            try {
                              await onDeleteAttendance(existing.id);
                              setConfirmDeleteId(null);
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Gagal menghapus absensi', 'error');
                            } finally {
                              setBusyKey(null);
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
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(existing.id)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                        title="Hapus absen kelas ini"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )
                  )}
                </div>

                <div className="mt-3 grid grid-cols-4 gap-1.5 sm:mt-4">
                  {STATUS_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const isSelected = activeStatus === opt.value;
                    return (
                      <motion.button
                        key={opt.value}
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        disabled={isBusy}
                        onClick={() => handleStatusPress(sch, opt.value)}
                        className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[11px] font-semibold transition-all sm:min-h-[52px] sm:py-2 sm:text-xs ${
                          isSelected
                            ? opt.activeClass
                            : 'border-[#E6EFEA] bg-[#F8FBF9] text-[#355646] hover:border-emerald-300 hover:bg-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        <span>{opt.label}</span>
                      </motion.button>
                    );
                  })}
                </div>

                {existing && existing.status !== 'Hadir' && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-[#F4F9F6] px-3 py-2 text-[11px] sm:mt-3 sm:text-xs">
                    <div className="flex items-center gap-1.5 min-w-0 sm:gap-2">
                      {existing.substitute_kind === 'kegiatan' ? (
                        <CalendarHeart className="h-3.5 w-3.5 shrink-0 text-violet-600 sm:h-4 sm:w-4" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 sm:h-4 sm:w-4" />
                      )}
                      <span className="truncate font-semibold text-[#0F291E]">
                        {existing.substitute_kind === 'kegiatan' ? 'Kegiatan: ' : 'Pengganti: '}
                        {existing.substitute || '-'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setModalTarget({
                          class_name: sch.class_name,
                          teacher_name: existing.teacher_name || sch.teacher_name,
                          status: existing.status,
                          currentSubstitute: existing.substitute,
                          currentKind: existing.substitute_kind,
                        })
                      }
                      className="shrink-0 font-semibold text-emerald-700 hover:underline"
                    >
                      Ubah
                    </button>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      <SubstituteModal
        open={Boolean(modalTarget)}
        classNameLabel={modalTarget?.class_name || ''}
        absentTeacher={modalTarget?.teacher_name || ''}
        status={modalTarget?.status || 'Izin'}
        teachers={teachers}
        currentSubstitute={modalTarget?.currentSubstitute}
        currentKind={modalTarget?.currentKind}
        onAddActivity={onAddActivity}
        onClose={() => setModalTarget(null)}
        onSelect={async (substituteName, kind) => {
          if (!modalTarget) return;
          const wasIncomplete = !recordByClass.has(modalTarget.class_name);
          await onSaveAttendance({
            date: selectedDate,
            class_name: modalTarget.class_name,
            teacher_name: modalTarget.teacher_name,
            status: modalTarget.status,
            substitute: substituteName,
            substitute_kind: kind,
            note: '',
          });
          setModalTarget(null);
          if (wasIncomplete && recordedCount + 1 === totalCount) {
            fireCelebration();
          }
        }}
      />
    </div>
  );
}

import {
  Archive,
  BookOpen,
  Calendar,
  CalendarHeart,
  Palmtree,
  Plus,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type { ClassItem, HolidayRecord, Schedule, Teacher, TeacherKind } from '../types/attendance.ts';
import { HolidaysTab } from './HolidaysTab.tsx';

type MasterSubTab = 'jadwal' | 'guru' | 'libur';

interface MasterScheduleTabProps {
  teachers: Teacher[];
  classes: ClassItem[];
  schedules: Schedule[];
  holidays: HolidayRecord[];
  weeklyOffDays: number[];
  onAddTeacher: (name: string, kind: TeacherKind) => Promise<Teacher>;
  onToggleTeacherActive: (teacher: Teacher) => Promise<void>;
  onDeleteTeacher: (id: string) => Promise<void>;
  onAddClass: (name: string) => Promise<void>;
  onDeleteClass: (id: string) => Promise<void>;
  onSaveSchedule: (className: string, teacherName: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  onUpdateWeeklyOffDays: (days: number[]) => Promise<void>;
  onAddHoliday: (date: string, title: string) => Promise<void>;
  onDeleteHoliday: (id: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function MasterScheduleTab({
  teachers,
  classes,
  schedules,
  holidays,
  weeklyOffDays,
  onAddTeacher,
  onToggleTeacherActive,
  onDeleteTeacher,
  onAddClass,
  onDeleteClass,
  onSaveSchedule,
  onDeleteSchedule,
  onUpdateWeeklyOffDays,
  onAddHoliday,
  onDeleteHoliday,
  onNotify,
}: MasterScheduleTabProps) {
  const [subTab, setSubTab] = useState<MasterSubTab>('jadwal');
  const [teacherName, setTeacherName] = useState('');
  const [teacherKind, setTeacherKind] = useState<TeacherKind>('guru');
  const [className, setClassName] = useState('');
  const [schClass, setSchClass] = useState('');
  const [schTeacher, setSchTeacher] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const activeGurus = useMemo(
    () =>
      teachers
        .filter((t) => t.kind === 'guru' && t.is_active)
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [teachers]
  );

  const visibleTeachers = useMemo(
    () =>
      teachers
        .filter((t) => (showArchived ? true : t.is_active))
        .sort((a, b) => {
          if (a.kind !== b.kind) return a.kind === 'guru' ? -1 : 1;
          return a.name.localeCompare(b.name, 'id');
        }),
    [teachers, showArchived]
  );

  const sortedClasses = useMemo(
    () => [...classes].sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [classes]
  );

  const sortedSchedules = useMemo(
    () => [...schedules].sort((a, b) => a.class_name.localeCompare(b.class_name, 'id')),
    [schedules]
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Sub-tabs Bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#DCE9E2] bg-white p-1 sm:flex sm:flex-wrap sm:gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('jadwal')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm ${
              subTab === 'jadwal'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>Jadwal & Kelas</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('guru')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm ${
              subTab === 'guru'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>Guru & Giat</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('libur')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm ${
              subTab === 'libur'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
            }`}
          >
            <Palmtree className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>Hari Libur</span>
          </button>
        </div>

        <p className="text-[11px] text-[#4B6B5C] tabular-nums sm:text-xs">
          {schedules.length} jadwal · {classes.length} kelas · {teachers.filter((t) => t.is_active).length} guru/kegiatan aktif
        </p>
      </div>

      {/* Sub-tab 1: Jadwal & Kelas */}
      {subTab === 'jadwal' && (
        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-7">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" />
              <div>
                <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                  Jadwal Kelas & Guru
                </h2>
                <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                  1 kelas dipetakan ke 1 guru utama (berlaku untuk semua hari aktif)
                </p>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!schClass || !schTeacher) return;
                try {
                  await onSaveSchedule(schClass, schTeacher);
                  setSchClass('');
                  setSchTeacher('');
                  onNotify('Jadwal kelas berhasil disimpan', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal menyimpan jadwal', 'error');
                }
              }}
              className="mt-3.5 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-3"
            >
              <select
                value={schClass}
                onChange={(e) => setSchClass(e.target.value)}
                className="rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:outline-none sm:py-2.5 sm:text-sm"
              >
                <option value="">Pilih Kelas</option>
                {sortedClasses.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={schTeacher}
                onChange={(e) => setSchTeacher(e.target.value)}
                className="rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:outline-none sm:py-2.5 sm:text-sm"
              >
                <option value="">Pilih Guru</option>
                {activeGurus.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={!schClass || !schTeacher}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:py-2.5 sm:text-sm"
              >
                Simpan Jadwal
              </button>
            </form>

            <div className="mt-3.5 max-h-80 space-y-1.5 overflow-y-auto pr-1 sm:mt-4 sm:space-y-2">
              {sortedSchedules.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] px-3 py-2 text-[13px] sm:px-3.5 sm:py-2.5 sm:text-sm"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-bold text-[#0F291E]">Kelas {s.class_name}</span>
                    <span className="mx-1.5 text-[#8EA89A] sm:mx-2">→</span>
                    <span className="font-medium text-emerald-800">{s.teacher_name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteSchedule(s.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Hapus jadwal"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-sky-600 sm:h-5 sm:w-5" />
              <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">Daftar Kelas</h2>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!className.trim()) return;
                try {
                  await onAddClass(className);
                  setClassName('');
                  onNotify('Kelas ditambahkan', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal menambah kelas', 'error');
                }
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="Nama kelas baru (mis. 5A)..."
                className="flex-1 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-sky-500 focus:bg-white focus:outline-none sm:px-3.5 sm:text-sm"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 sm:gap-1.5 sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                Tambah
              </button>
            </form>

            <div className="mt-3.5 grid grid-cols-2 gap-2 sm:mt-4">
              {sortedClasses.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] px-3 py-2 text-[13px] font-semibold text-[#0F291E] sm:text-sm"
                >
                  <span className="truncate">{c.name}</span>
                  <button
                    type="button"
                    onClick={() => onDeleteClass(c.id)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:text-rose-600"
                    aria-label={`Hapus kelas ${c.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Guru & Kegiatan */}
      {subTab === 'guru' && (
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-600 sm:h-5 sm:w-5" />
              <div>
                <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                  Daftar Guru & Kegiatan
                </h2>
                <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                  Arsipkan guru lama tanpa menghapus riwayat absensinya
                </p>
              </div>
            </div>

            <label className="flex items-center gap-1.5 text-xs font-medium text-[#4B6B5C]">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              Tampilkan arsip
            </label>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!teacherName.trim()) return;
              try {
                await onAddTeacher(teacherName, teacherKind);
                setTeacherName('');
                onNotify(
                  teacherKind === 'kegiatan'
                    ? 'Kegiatan berhasil ditambahkan'
                    : 'Guru berhasil ditambahkan',
                  'success'
                );
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Gagal menambah data', 'error');
              }
            }}
            className="mt-3.5 flex flex-col gap-2 sm:mt-4 sm:flex-row"
          >
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="Nama guru atau kegiatan..."
              className="flex-1 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none sm:px-3.5 sm:text-sm"
            />
            <div className="flex gap-2">
              <select
                value={teacherKind}
                onChange={(e) => setTeacherKind(e.target.value as TeacherKind)}
                className="flex-1 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-xs font-medium text-[#0F291E] focus:border-emerald-500 focus:outline-none sm:flex-initial sm:text-sm"
              >
                <option value="guru">Guru Pengajar</option>
                <option value="kegiatan">Kegiatan (Non-Honor)</option>
              </select>
              <button
                type="submit"
                className="flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 sm:gap-1.5 sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                Tambah
              </button>
            </div>
          </form>

          <div className="mt-3.5 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-3">
            {visibleTeachers.map((t) => (
              <div
                key={t.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[13px] sm:px-3.5 sm:py-2.5 sm:text-sm ${
                  t.is_active
                    ? 'border-[#E6EFEA] bg-[#F9FCFA]'
                    : 'border-slate-200 bg-slate-50 opacity-75'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    {t.kind === 'kegiatan' ? (
                      <CalendarHeart className="h-3.5 w-3.5 shrink-0 text-violet-600 sm:h-4 sm:w-4" />
                    ) : (
                      <Users className="h-3.5 w-3.5 shrink-0 text-emerald-600 sm:h-4 sm:w-4" />
                    )}
                    <span className="truncate font-semibold text-[#0F291E]">{t.name}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#4B6B5C] sm:text-xs">
                    {t.kind === 'kegiatan' ? 'Kegiatan · Non-Honor' : 'Guru Pengajar'}
                    {' · '}
                    {t.is_active ? 'Aktif' : 'Diarsipkan'}
                  </p>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onToggleTeacherActive(t)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-emerald-700"
                    title={t.is_active ? 'Arsipkan' : 'Aktifkan kembali'}
                  >
                    {t.is_active ? (
                      <Archive className="h-4 w-4" />
                    ) : (
                      <RotateCcw className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTeacher(t.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Hapus permanen"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Hari Libur */}
      {subTab === 'libur' && (
        <HolidaysTab
          weeklyOffDays={weeklyOffDays}
          holidays={holidays}
          onUpdateWeeklyOffDays={onUpdateWeeklyOffDays}
          onAddHoliday={onAddHoliday}
          onDeleteHoliday={onDeleteHoliday}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}

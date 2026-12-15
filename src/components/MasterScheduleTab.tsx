import {
  Archive,
  BookOpen,
  Calendar,
  CalendarHeart,
  Check,
  Palmtree,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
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
  onRenameTeacher: (teacher: Teacher, name: string) => Promise<void>;
  onToggleTeacherActive: (teacher: Teacher) => Promise<void>;
  onDeleteTeacher: (id: string) => Promise<void>;
  onAddClass: (name: string) => Promise<void>;
  onRenameClass: (cls: ClassItem, name: string) => Promise<void>;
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
  onRenameTeacher,
  onToggleTeacherActive,
  onDeleteTeacher,
  onAddClass,
  onRenameClass,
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
  const [teacherSearch, setTeacherSearch] = useState('');
  const [className, setClassName] = useState('');
  const [schClass, setSchClass] = useState('');
  const [schTeacher, setSchTeacher] = useState('');
  const [showArchived, setShowArchived] = useState(false);

  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editingTeacherName, setEditingTeacherName] = useState('');
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editingClassName, setEditingClassName] = useState('');
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  const activeGurus = useMemo(
    () =>
      teachers
        .filter((t) => t.kind === 'guru' && t.is_active)
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [teachers]
  );

  const visibleTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return teachers
      .filter((t) => (showArchived ? true : t.is_active))
      .filter((t) => (!q ? true : t.name.toLowerCase().includes(q)))
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'guru' ? -1 : 1;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [teachers, showArchived, teacherSearch]);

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
              {sortedSchedules.map((s) => {
                const delKey = `sch-${s.id}`;
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] px-3 py-2 text-[13px] sm:px-3.5 sm:py-2.5 sm:text-sm"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSchClass(s.class_name);
                        setSchTeacher(s.teacher_name);
                      }}
                      title="Klik untuk ubah guru kelas ini"
                      className="min-w-0 flex-1 truncate text-left"
                    >
                      <span className="font-bold text-[#0F291E]">Kelas {s.class_name}</span>
                      <span className="mx-1.5 text-[#8EA89A] sm:mx-2">→</span>
                      <span className="font-medium text-emerald-800">{s.teacher_name}</span>
                    </button>

                    {confirmKey === delKey ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await onDeleteSchedule(s.id);
                              setConfirmKey(null);
                              onNotify('Jadwal dihapus', 'success');
                            } catch (err) {
                              onNotify(err instanceof Error ? err.message : 'Gagal menghapus jadwal', 'error');
                            }
                          }}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          Hapus?
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmKey(null)}
                          className="rounded-lg border border-[#DCE9E2] bg-white px-2 py-1 text-[11px] font-medium text-[#4B6B5C]"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmKey(delKey)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Hapus jadwal"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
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
                className="min-w-0 flex-1 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-sky-500 focus:bg-white focus:outline-none sm:px-3.5 sm:text-sm"
              />
              <button
                type="submit"
                className="flex items-center gap-1 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 sm:gap-1.5 sm:px-4 sm:text-sm"
              >
                <Plus className="h-4 w-4" />
                Tambah
              </button>
            </form>

            <div className="mt-3.5 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-2">
              {sortedClasses.map((c) => {
                const delKey = `cls-${c.id}`;
                const isEditing = editingClassId === c.id;
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-1.5 rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] px-3 py-2 text-[13px] font-semibold text-[#0F291E] sm:text-sm"
                  >
                    {isEditing ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!editingClassName.trim()) return;
                          try {
                            await onRenameClass(c, editingClassName);
                            setEditingClassId(null);
                            onNotify('Nama kelas diperbarui', 'success');
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : 'Gagal mengubah nama kelas', 'error');
                          }
                        }}
                        className="flex w-full items-center gap-1"
                      >
                        <input
                          type="text"
                          value={editingClassName}
                          onChange={(e) => setEditingClassName(e.target.value)}
                          autoFocus
                          className="min-w-0 flex-1 rounded-lg border border-sky-400 bg-white px-2 py-1 text-xs font-semibold focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white"
                          aria-label="Simpan nama kelas"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingClassId(null)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200"
                          aria-label="Batal edit"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <span className="truncate">{c.name}</span>
                        {confirmKey === delKey ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onDeleteClass(c.id);
                                  setConfirmKey(null);
                                  onNotify('Kelas dihapus', 'success');
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Gagal menghapus kelas', 'error');
                                }
                              }}
                              className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                            >
                              Hapus?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmKey(null)}
                              className="rounded border border-[#DCE9E2] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#4B6B5C]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingClassId(c.id);
                                setEditingClassName(c.name);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:text-emerald-700"
                              aria-label={`Ubah kelas ${c.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmKey(delKey)}
                              className="flex h-7 w-7 items-center justify-center rounded text-slate-400 hover:text-rose-600"
                              aria-label={`Hapus kelas ${c.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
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
                  Edit nama, arsipkan guru lama, atau kelola kegiatan non-honor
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
              className="min-w-0 flex-1 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none sm:px-3.5 sm:text-sm"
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

          {/* Search bar */}
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B8A7B]" />
            <input
              type="text"
              value={teacherSearch}
              onChange={(e) => setTeacherSearch(e.target.value)}
              placeholder="Cari nama guru atau kegiatan..."
              className="w-full rounded-xl border border-[#E6EFEA] bg-[#F9FCFA] py-2 pl-9 pr-3 text-xs text-[#0F291E] placeholder:text-[#7E9A8C] focus:border-emerald-500 focus:bg-white focus:outline-none sm:max-w-xs sm:text-sm"
            />
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-2 sm:gap-2.5 lg:grid-cols-3">
            {visibleTeachers.length === 0 ? (
              <p className="col-span-full py-6 text-center text-xs text-[#6B8A7B] sm:text-sm">
                Tidak ada guru atau kegiatan yang cocok.
              </p>
            ) : (
              visibleTeachers.map((t) => {
                const delKey = `tch-${t.id}`;
                const isEditing = editingTeacherId === t.id;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[13px] sm:px-3.5 sm:py-2.5 sm:text-sm ${
                      t.is_active
                        ? 'border-[#E6EFEA] bg-[#F9FCFA]'
                        : 'border-slate-200 bg-slate-50 opacity-75'
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!editingTeacherName.trim()) return;
                          try {
                            await onRenameTeacher(t, editingTeacherName);
                            setEditingTeacherId(null);
                            onNotify('Nama berhasil diperbarui', 'success');
                          } catch (err) {
                            onNotify(err instanceof Error ? err.message : 'Gagal mengubah nama', 'error');
                          }
                        }}
                        className="flex w-full items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={editingTeacherName}
                          onChange={(e) => setEditingTeacherName(e.target.value)}
                          autoFocus
                          className="min-w-0 flex-1 rounded-lg border border-emerald-500 bg-white px-2 py-1 text-xs font-semibold focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white"
                          aria-label="Simpan nama"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTeacherId(null)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200"
                          aria-label="Batal"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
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

                        {confirmKey === delKey ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onDeleteTeacher(t.id);
                                  setConfirmKey(null);
                                  onNotify('Data dihapus', 'success');
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Gagal menghapus', 'error');
                                }
                              }}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              Hapus?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmKey(null)}
                              className="rounded-lg border border-[#DCE9E2] bg-white px-2 py-1 text-[11px] font-medium text-[#4B6B5C]"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTeacherId(t.id);
                                setEditingTeacherName(t.name);
                              }}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-emerald-700"
                              title="Edit nama"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await onToggleTeacherActive(t);
                                } catch (err) {
                                  onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status', 'error');
                                }
                              }}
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
                              onClick={() => setConfirmKey(delKey)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Hapus permanen"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}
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

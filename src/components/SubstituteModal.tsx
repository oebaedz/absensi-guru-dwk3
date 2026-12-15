import { CalendarHeart, Plus, Search, UserCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useMemo, useState } from 'react';
import type { AttendanceStatus, SubstituteKind, Teacher } from '../types/attendance.ts';

interface SubstituteModalProps {
  open: boolean;
  classNameLabel: string;
  absentTeacher: string;
  status: AttendanceStatus;
  teachers: Teacher[];
  currentSubstitute?: string;
  currentKind?: SubstituteKind;
  onSelect: (substituteName: string, kind: 'guru' | 'kegiatan', note: string) => Promise<void>;
  onAddActivity: (name: string) => Promise<Teacher>;
  onClose: () => void;
}

export function SubstituteModal({
  open,
  classNameLabel,
  absentTeacher,
  status,
  teachers,
  currentSubstitute = '',
  currentKind = '',
  onSelect,
  onAddActivity,
  onClose,
}: SubstituteModalProps) {
  const [tab, setTab] = useState<'guru' | 'kegiatan'>(currentKind === 'kegiatan' ? 'kegiatan' : 'guru');
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [newActivityName, setNewActivityName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(currentKind === 'kegiatan' ? 'kegiatan' : 'guru');
      setSearch('');
    }
  }, [open, currentKind]);

  const guruList = useMemo(
    () =>
      teachers
        .filter((t) => t.kind === 'guru' && t.is_active && t.name !== absentTeacher)
        .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [teachers, absentTeacher, search]
  );

  const activityList = useMemo(
    () =>
      teachers
        .filter((t) => t.kind === 'kegiatan' && t.is_active)
        .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    [teachers, search]
  );

  async function handlePick(name: string, kind: 'guru' | 'kegiatan') {
    setSubmitting(true);
    try {
      await onSelect(name, kind, note);
      setSearch('');
      setNote('');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateActivity(e: React.FormEvent) {
    e.preventDefault();
    const clean = newActivityName.trim();
    if (!clean) return;
    setSubmitting(true);
    try {
      const created = await onAddActivity(clean);
      setNewActivityName('');
      await onSelect(created.name, 'kegiatan', note);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-emerald-950/35 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#DCE9E2] bg-white p-4 pb-6 shadow-xl sm:rounded-2xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-[#DCE9E2] sm:hidden" />

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium text-emerald-700 sm:text-xs">
                  Kelas {classNameLabel} · {absentTeacher} ({status})
                </p>
                <h3 className="font-display mt-0.5 text-base font-bold text-[#0F291E] sm:text-lg">
                  Pilih Pengganti atau Kegiatan
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                aria-label="Tutup modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-1.5 rounded-xl bg-[#F1F6F3] p-1">
              <button
                type="button"
                onClick={() => setTab('guru')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all sm:gap-2 sm:px-3 sm:text-sm ${
                  tab === 'guru'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-[#4B6B5C] hover:text-[#0F291E]'
                }`}
              >
                <UserCheck className="h-4 w-4" />
                Guru Pengganti
              </button>
              <button
                type="button"
                onClick={() => setTab('kegiatan')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all sm:gap-2 sm:px-3 sm:text-sm ${
                  tab === 'kegiatan'
                    ? 'bg-white text-violet-700 shadow-xs'
                    : 'text-[#4B6B5C] hover:text-[#0F291E]'
                }`}
              >
                <CalendarHeart className="h-4 w-4" />
                Kegiatan
              </button>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B8A7B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'guru' ? 'Cari nama guru pengganti...' : 'Cari nama kegiatan...'}
                className="w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] py-2 pl-9 pr-3 text-[13px] text-[#0F291E] placeholder:text-[#7E9A8C] focus:border-emerald-500 focus:bg-white focus:outline-none sm:py-2.5 sm:text-sm"
              />
            </div>

            <div className="mt-3 max-h-52 space-y-1.5 overflow-y-auto pr-1 sm:max-h-56 sm:space-y-2">
              {tab === 'guru' ? (
                guruList.length > 0 ? (
                  guruList.map((t) => {
                    const selected = currentSubstitute === t.name;
                    return (
                      <motion.button
                        key={t.id}
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        disabled={submitting}
                        onClick={() => handlePick(t.name, 'guru')}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[13px] font-medium transition-colors sm:px-3.5 sm:text-sm ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                            : 'border-[#E6EFEA] bg-[#F9FCFA] text-[#0F291E] hover:border-emerald-300 hover:bg-emerald-50/60'
                        }`}
                      >
                        <span>{t.name}</span>
                        <span className="text-[11px] font-semibold text-emerald-700 sm:text-xs">Masuk Honor</span>
                      </motion.button>
                    );
                  })
                ) : (
                  <p className="py-6 text-center text-xs text-[#6B8A7B] sm:text-sm">
                    Tidak ada guru yang cocok.
                  </p>
                )
              ) : (
                <>
                  {activityList.map((act) => {
                    const selected = currentSubstitute === act.name;
                    return (
                      <motion.button
                        key={act.id}
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        disabled={submitting}
                        onClick={() => handlePick(act.name, 'kegiatan')}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[13px] font-medium transition-colors sm:px-3.5 sm:text-sm ${
                          selected
                            ? 'border-violet-500 bg-violet-50 text-violet-950'
                            : 'border-[#E6EFEA] bg-[#F9FCFA] text-[#0F291E] hover:border-violet-300 hover:bg-violet-50/60'
                        }`}
                      >
                        <span>{act.name}</span>
                        <span className="text-[11px] font-semibold text-violet-700 sm:text-xs">Non-Honor</span>
                      </motion.button>
                    );
                  })}

                  <form onSubmit={handleCreateActivity} className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={newActivityName}
                      onChange={(e) => setNewActivityName(e.target.value)}
                      placeholder="Tambah kegiatan baru..."
                      className="flex-1 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] placeholder:text-[#7E9A8C] focus:border-violet-500 focus:bg-white focus:outline-none sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={submitting || !newActivityName.trim()}
                      className="flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-50 sm:px-3.5 sm:text-sm"
                    >
                      <Plus className="h-4 w-4" />
                      Tambah
                    </button>
                  </form>
                </>
              )}
            </div>

            <div className="mt-3 border-t border-[#E6EFEA] pt-3">
              <label className="mb-1 block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                Catatan singkat (opsional)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Mis. Tugas kitab / sakit demam..."
                className="w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] placeholder:text-[#7E9A8C] focus:border-emerald-500 focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

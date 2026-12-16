import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Lock,
  Send,
  Settings,
  Users,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import React, { useCallback, useEffect, useState } from 'react';
import { AttendanceTab } from './components/AttendanceTab.tsx';
import { CalendarTab } from './components/CalendarTab.tsx';
import { MasterScheduleTab } from './components/MasterScheduleTab.tsx';
import { ReportsTab } from './components/ReportsTab.tsx';
import { SettingsImportWahaTab } from './components/SettingsImportWahaTab.tsx';
import type {
  AppBootstrapData,
  InstitutionSettings,
  Teacher,
  TeacherKind,
  WahaGroupSettings,
} from './types/attendance.ts';
import { api, setAuthToken, setUnauthorizedHandler } from './utils/api.ts';
import { formatIndonesianDate } from './utils/formatters.ts';

type NavTab = 'absensi' | 'kalender' | 'laporan' | 'jadwal' | 'pengaturan';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'absensi', label: 'Absensi Harian', shortLabel: 'Absensi', icon: ClipboardList },
  { id: 'kalender', label: 'Kalender Bulanan', shortLabel: 'Kalender', icon: CalendarDays },
  { id: 'laporan', label: 'Laporan & WA', shortLabel: 'Laporan', icon: BarChart3 },
  { id: 'jadwal', label: 'Jadwal & Libur', shortLabel: 'Jadwal', icon: Users },
  { id: 'pengaturan', label: 'Pengaturan', shortLabel: 'Atur', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('absensi');
  const [settingsSubTab, setSettingsSubTab] = useState<'instansi' | 'waha' | 'csv'>('instansi');
  const [data, setData] = useState<AppBootstrapData | null>(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authLocked, setAuthLocked] = useState(false);
  const [institutionPreview, setInstitutionPreview] = useState<InstitutionSettings>({
    name: 'Absensi Guru',
    subtitle: 'PP DWK 3, Gebangan',
    logoDataUrl: '',
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [rememberDevice, setRememberDevice] = useState(true);
  const [pinSubmitting, setPinSubmitting] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  const notify = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((cur) => (cur?.msg === msg ? null : cur));
    }, 3200);
  }, []);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const auth = await api.authStatus();
      if (auth.institution) {
        setInstitutionPreview(auth.institution);
      }
      if (auth.pinEnabled && !auth.authenticated) {
        setAuthLocked(true);
        setLoading(false);
        return;
      }
      setAuthLocked(false);
      const boot = await api.bootstrap();
      setData(boot);
      setInstitutionPreview(boot.settings.institution);
      setSelectedDate((prev) => prev || boot.meta.todayWib);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat aplikasi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthLocked(true);
      setData(null);
      setPinError('Sesi berakhir atau PIN telah berubah. Silakan masuk kembali.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const activeInst = data?.settings?.institution || institutionPreview;
    const { name, subtitle, logoDataUrl } = activeInst;
    const fullTitle = subtitle ? `${name} · ${subtitle}` : name;
    document.title = fullTitle;

    const initial = (name.trim().slice(0, 1) || 'A').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'A';
    const fallbackSvg = `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#10B981"/><stop offset="100%" stop-color="#0D9488"/></linearGradient></defs><rect x="2" y="2" width="60" height="60" rx="16" fill="url(#g)"/><text x="32" y="44" text-anchor="middle" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="36" font-weight="800" fill="#FFFFFF">${initial}</text></svg>`
    )}`;
    const iconHref = logoDataUrl || fallbackSvg;

    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((el) => {
      el.href = iconHref;
    });
    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon) {
      appleIcon.href = logoDataUrl || '/apple-touch-icon.png';
    }

    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = fullTitle;
    const twTitle = document.querySelector<HTMLMetaElement>('meta[name="twitter:title"]');
    if (twTitle) twTitle.content = fullTitle;
  }, [data?.settings?.institution, institutionPreview]);

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pinSubmitting || !pinInput.trim()) return;
    setPinError('');
    setPinSubmitting(true);
    try {
      const res = await api.authLogin(pinInput, rememberDevice);
      setAuthToken(res.token, rememberDevice);
      setPinInput('');
      await loadBootstrap();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'PIN salah');
    } finally {
      setPinSubmitting(false);
    }
  }

  if (authLocked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6FAF8] p-4">
        <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#DCE9E2] bg-white shadow-sm">
          {/* Header Logo, Nama App & Instansi */}
          <div className="flex items-center gap-3 border-b border-[#E6EFEA] bg-[#F8FBF9] px-5 py-4 sm:px-6">
            {institutionPreview.logoDataUrl ? (
              <img
                src={institutionPreview.logoDataUrl}
                alt={institutionPreview.name}
                referrerPolicy="no-referrer"
                className="h-11 w-11 shrink-0 rounded-xl border border-[#DCE9E2] bg-white object-cover"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 font-display text-lg font-bold text-white shadow-xs">
                {institutionPreview.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-display truncate text-base font-bold leading-tight text-[#0F291E]">
                {institutionPreview.name}
              </p>
              {institutionPreview.subtitle && (
                <p className="mt-0.5 truncate text-xs font-medium text-[#4B6B5C]">
                  {institutionPreview.subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="p-5 sm:p-6">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="font-display mt-3 text-center text-lg font-bold text-[#0F291E] sm:text-xl">
              Masukkan PIN Admin
            </h1>
            <p className="mt-1 text-center text-xs text-[#4B6B5C]">
              Masukkan PIN Admin untuk membuka akses absensi dan pengiriman WhatsApp.
            </p>
            <form onSubmit={handlePinSubmit} className="mt-4 space-y-3">
              <input
                type="password"
                inputMode="numeric"
                value={pinInput}
                disabled={pinSubmitting}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="PIN Admin..."
                autoFocus
                className="font-mono-nums w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-4 py-2.5 text-center text-base tracking-widest focus:border-emerald-500 focus:bg-white focus:outline-none disabled:opacity-60 sm:text-lg"
              />
              <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs font-medium text-[#355646] select-none">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  disabled={pinSubmitting}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DCE9E2] accent-emerald-600"
                />
                <span>Ingat perangkat ini (tidak perlu PIN ulang)</span>
              </label>
              {pinError && <p className="text-center text-xs font-medium text-rose-600">{pinError}</p>}
              <button
                type="submit"
                disabled={pinSubmitting || !pinInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pinSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  'Masuk'
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6FAF8] p-4 sm:p-6">
        <div className="w-full max-w-md space-y-3 rounded-2xl border border-[#DCE9E2] bg-white p-5 sm:p-6">
          <div className="h-5 w-44 animate-pulse rounded-lg bg-[#E6EFEA]" />
          <div className="h-4 w-56 animate-pulse rounded-lg bg-[#F1F6F3]" />
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="h-20 animate-pulse rounded-xl bg-[#F1F6F3]" />
            <div className="h-20 animate-pulse rounded-xl bg-[#F1F6F3]" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6FAF8] p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-5 sm:p-6 text-center">
          <p className="font-display text-base sm:text-lg font-bold text-[#0F291E]">Terjadi Kendala</p>
          <p className="mt-1 text-xs sm:text-sm text-rose-600">{error || 'Data tidak tersedia'}</p>
          <button
            type="button"
            onClick={loadBootstrap}
            className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  const { institution } = data.settings;
  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F6FAF8] text-[#0F291E] lg:flex">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#DCE9E2] lg:bg-white">
          <div className="flex items-center gap-3 border-b border-[#E6EFEA] px-5 py-4">
            {institution.logoDataUrl ? (
              <img
                src={institution.logoDataUrl}
                alt={institution.name}
                referrerPolicy="no-referrer"
                className="h-10 w-10 shrink-0 rounded-xl border border-[#DCE9E2] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-display font-bold text-lg shadow-xs">
                {institution.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-bold text-[#0F291E]">
                {institution.name}
              </h1>
              <p className="truncate text-xs text-[#4B6B5C]">{institution.subtitle}</p>
            </div>
          </div>

          <nav className="flex-1 space-y-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-[#355646] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#E6EFEA] p-4 text-xs text-[#4B6B5C]">
            <p className="font-medium text-[#0F291E]">Data Tersimpan</p>
            <p className="mt-0.5 tabular-nums">
              {data.attendances.length} sesi · {data.schedules.length} kelas
            </p>
            {data.meta.pinEnabled && (
              <button
                type="button"
                onClick={() => {
                  setAuthToken(null);
                  setPinError('');
                  setAuthLocked(true);
                  setData(null);
                }}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-xs font-semibold text-[#0F291E] whitespace-nowrap hover:bg-[#EDF5F0]"
              >
                <Lock className="h-3.5 w-3.5 text-emerald-700" />
                Kunci Aplikasi
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Header */}
          <header className="no-print sticky top-0 z-30 border-b border-[#DCE9E2] bg-white/95 backdrop-blur-xs">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2 sm:px-4 sm:py-2.5 lg:px-8 lg:py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {institution.logoDataUrl ? (
                  <img
                    src={institution.logoDataUrl}
                    alt={institution.name}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-lg border border-[#DCE9E2] object-cover lg:hidden"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white font-display font-bold text-xs lg:hidden">
                    {institution.name.slice(0, 1).toUpperCase()}
                  </div>
                )}

                {/* Mobile & Tablet Main Header: Nama Apps + Nama Sekolah (2 baris) */}
                <div className="min-w-0 lg:hidden">
                  <p className="font-display truncate text-sm font-bold leading-tight text-[#0F291E] sm:text-base">
                    {institution.name}
                  </p>
                  {institution.subtitle && (
                    <p className="mt-0.5 truncate text-[11px] font-medium leading-tight text-[#4B6B5C]">
                      {institution.subtitle}
                    </p>
                  )}
                </div>

                {/* Desktop Header: Nama Menu + Tanggal */}
                <div className="hidden min-w-0 lg:block">
                  <p className="font-display truncate text-lg font-bold text-[#0F291E]">
                    {activeNavMeta.label}
                  </p>
                  <p className="truncate text-xs text-[#4B6B5C]">
                    {formatIndonesianDate(data.meta.todayWib)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeTab !== 'laporan' ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('laporan')}
                    aria-label="Rekap & Kirim WA"
                    title="Rekap & Kirim WA"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white whitespace-nowrap shadow-xs transition-colors hover:bg-emerald-700 sm:h-auto sm:w-auto sm:gap-2 sm:px-3.5 sm:py-2 sm:text-xs lg:text-sm sm:font-semibold"
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    <span className="hidden sm:inline">Rekap & Kirim WA</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('absensi')}
                    aria-label="Input Absensi"
                    title="Input Absensi"
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white whitespace-nowrap shadow-xs transition-colors hover:bg-emerald-700 sm:h-auto sm:w-auto sm:gap-2 sm:px-3.5 sm:py-2 sm:text-xs lg:text-sm sm:font-semibold"
                  >
                    <ClipboardList className="h-4 w-4 shrink-0" />
                    <span className="hidden sm:inline">Input Absensi</span>
                  </button>
                )}
              </div>
            </div>

            {/* Mobile & Tablet Sub-header: Nama Menu & Tanggal */}
            <div className="flex items-center justify-between gap-2 border-t border-[#EDF4F0] bg-[#F8FBF9] px-3.5 py-1 text-[11px] text-[#4B6B5C] sm:px-4 lg:hidden">
              <p className="truncate font-semibold text-[#234737]">
                {activeNavMeta.label}
              </p>
              <span className="shrink-0 font-mono-nums text-[10px] text-[#5A7A6A]">
                {formatIndonesianDate(data.meta.todayWib, false)}
              </span>
            </div>
          </header>

          {/* Page Viewport */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-3.5 pb-20 sm:px-4 sm:py-5 lg:px-8 lg:pb-10">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {activeTab === 'absensi' && (
                  <AttendanceTab
                    selectedDate={selectedDate || data.meta.todayWib}
                    todayWib={data.meta.todayWib}
                    schedules={data.schedules}
                    teachers={data.teachers}
                    attendances={data.attendances}
                    holidays={data.holidays}
                    weeklyOffDays={data.settings.holidays_config.weeklyOffDays}
                    onChangeDate={setSelectedDate}
                    onGoToSchedule={() => setActiveTab('jadwal')}
                    onGoToReports={() => setActiveTab('laporan')}
                    onNotify={notify}
                    onSaveAttendance={async (payload) => {
                      const saved = await api.upsertAttendance(payload);
                      setData((prev) => {
                        if (!prev) return prev;
                        const exists = prev.attendances.some((a) => a.id === saved.id);
                        const nextList = exists
                          ? prev.attendances.map((a) => (a.id === saved.id ? saved : a))
                          : [saved, ...prev.attendances];
                        return { ...prev, attendances: nextList };
                      });
                    }}
                    onBulkPresent={async (date) => {
                      const res = await api.bulkPresent(date);
                      setData((prev) => {
                        if (!prev) return prev;
                        const otherDates = prev.attendances.filter((a) => a.date !== date);
                        return { ...prev, attendances: [...res.rows, ...otherDates] };
                      });
                    }}
                    onDeleteAttendance={async (id) => {
                      await api.deleteAttendance(id);
                      setData((prev) =>
                        prev ? { ...prev, attendances: prev.attendances.filter((a) => a.id !== id) } : prev
                      );
                    }}
                    onAddActivity={async (name) => {
                      const created = await api.addTeacher(name, 'kegiatan');
                      setData((prev) => {
                        if (!prev) return prev;
                        const exists = prev.teachers.some((t) => t.id === created.id);
                        return {
                          ...prev,
                          teachers: exists ? prev.teachers : [...prev.teachers, created],
                        };
                      });
                      return created;
                    }}
                  />
                )}

                {activeTab === 'kalender' && (
                  <CalendarTab
                    todayWib={data.meta.todayWib}
                    attendances={data.attendances}
                    holidays={data.holidays}
                    weeklyOffDays={data.settings.holidays_config.weeklyOffDays}
                    totalScheduledClasses={data.schedules.length}
                    onJumpToAttendance={(date) => {
                      setSelectedDate(date);
                      setActiveTab('absensi');
                    }}
                  />
                )}

                {activeTab === 'laporan' && (
                  <ReportsTab
                    todayWib={data.meta.todayWib}
                    selectedDate={selectedDate || data.meta.todayWib}
                    schedules={data.schedules}
                    attendances={data.attendances}
                    holidays={data.holidays}
                    weeklyOffDays={data.settings.holidays_config.weeklyOffDays}
                    institution={data.settings.institution}
                    honorNominal={data.settings.honor.nominal}
                    wahaGroup={data.settings.waha}
                    wahaConfigured={data.meta.wahaConfigured}
                    onGoToWahaSettings={() => {
                      setSettingsSubTab('waha');
                      setActiveTab('pengaturan');
                    }}
                    onClearWahaGroup={async () => {
                      const updated = await api.updateSettings('waha', { groupId: '', groupName: '' });
                      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
                    }}
                    onNotify={notify}
                    onUpdateHonor={async (nominal) => {
                      const updated = await api.updateSettings('honor', { nominal });
                      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
                    }}
                    onSendWaha={async (chatId, text) => {
                      await api.wahaSend(chatId, text);
                    }}
                    onSendWahaImage={async (chatId, imageBase64, filename, caption) => {
                      await api.wahaSendImage(chatId, imageBase64, filename, caption);
                    }}
                  />
                )}

                {activeTab === 'jadwal' && (
                  <MasterScheduleTab
                    teachers={data.teachers}
                    classes={data.classes}
                    schedules={data.schedules}
                    holidays={data.holidays}
                    weeklyOffDays={data.settings.holidays_config.weeklyOffDays}
                    onNotify={notify}
                    onAddTeacher={async (name: string, kind: TeacherKind): Promise<Teacher> => {
                      const created = await api.addTeacher(name, kind);
                      setData((prev) => {
                        if (!prev) return prev;
                        const exists = prev.teachers.some((t) => t.id === created.id);
                        return {
                          ...prev,
                          teachers: exists
                            ? prev.teachers.map((t) => (t.id === created.id ? created : t))
                            : [...prev.teachers, created],
                        };
                      });
                      return created;
                    }}
                    onRenameTeacher={async (teacher, name) => {
                      await api.updateTeacher(teacher.id, { name });
                      await loadBootstrap();
                    }}
                    onToggleTeacherActive={async (teacher) => {
                      const updated = await api.updateTeacher(teacher.id, {
                        is_active: !teacher.is_active,
                      });
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              teachers: prev.teachers.map((t) => (t.id === updated.id ? updated : t)),
                            }
                          : prev
                      );
                    }}
                    onDeleteTeacher={async (id) => {
                      await api.deleteTeacher(id);
                      setData((prev) =>
                        prev ? { ...prev, teachers: prev.teachers.filter((t) => t.id !== id) } : prev
                      );
                    }}
                    onAddClass={async (name) => {
                      const created = await api.addClass(name);
                      setData((prev) => {
                        if (!prev) return prev;
                        const exists = prev.classes.some((c) => c.id === created.id);
                        return {
                          ...prev,
                          classes: exists ? prev.classes : [...prev.classes, created],
                        };
                      });
                    }}
                    onRenameClass={async (cls, name) => {
                      await api.renameClass(cls.id, name);
                      await loadBootstrap();
                    }}
                    onDeleteClass={async (id) => {
                      await api.deleteClass(id);
                      setData((prev) =>
                        prev ? { ...prev, classes: prev.classes.filter((c) => c.id !== id) } : prev
                      );
                    }}
                    onSaveSchedule={async (className, teacherName) => {
                      const saved = await api.upsertSchedule(className, teacherName);
                      setData((prev) => {
                        if (!prev) return prev;
                        const exists = prev.schedules.some((s) => s.id === saved.id);
                        return {
                          ...prev,
                          schedules: exists
                            ? prev.schedules.map((s) => (s.id === saved.id ? saved : s))
                            : [...prev.schedules, saved],
                        };
                      });
                    }}
                    onDeleteSchedule={async (id) => {
                      await api.deleteSchedule(id);
                      setData((prev) =>
                        prev ? { ...prev, schedules: prev.schedules.filter((s) => s.id !== id) } : prev
                      );
                    }}
                    onUpdateWeeklyOffDays={async (weeklyOffDays) => {
                      const updated = await api.updateSettings('holidays_config', { weeklyOffDays });
                      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
                    }}
                    onAddHoliday={async (date, title) => {
                      const saved = await api.upsertHoliday(date, title);
                      setData((prev) => {
                        if (!prev) return prev;
                        const exists = prev.holidays.some((h) => h.id === saved.id);
                        const next = exists
                          ? prev.holidays.map((h) => (h.id === saved.id ? saved : h))
                          : [...prev.holidays, saved];
                        next.sort((a, b) => a.date.localeCompare(b.date));
                        return { ...prev, holidays: next };
                      });
                    }}
                    onDeleteHoliday={async (id) => {
                      await api.deleteHoliday(id);
                      setData((prev) =>
                        prev ? { ...prev, holidays: prev.holidays.filter((h) => h.id !== id) } : prev
                      );
                    }}
                  />
                )}

                {activeTab === 'pengaturan' && (
                  <SettingsImportWahaTab
                    bootstrapData={data}
                    initialSubTab={settingsSubTab}
                    onReloadBootstrap={loadBootstrap}
                    onNotify={notify}
                    onUpdateInstitution={async (inst: InstitutionSettings) => {
                      const updated = await api.updateSettings('institution', inst);
                      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
                    }}
                    onUpdateWahaGroup={async (waha: WahaGroupSettings) => {
                      const updated = await api.updateSettings('waha', waha);
                      setData((prev) => (prev ? { ...prev, settings: updated } : prev));
                    }}
                    onUpdatePinSettings={async (enabled, newPin) => {
                      const res = await api.updatePinSettings(enabled, newPin);
                      setAuthToken(res.token ?? null);
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              meta: {
                                ...prev.meta,
                                pinEnabled: res.pinEnabled,
                                hasPin: res.hasPin,
                              },
                            }
                          : prev
                      );
                    }}
                    onLockApp={() => {
                      setAuthToken(null);
                      setPinError('');
                      setAuthLocked(true);
                      setData(null);
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Bottom Navigation */}
        <nav className="no-print fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-[#DCE9E2] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xs lg:hidden">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[50px] flex-col items-center justify-center py-1.5 text-[10px] font-semibold transition-colors ${
                  isActive ? 'text-emerald-700' : 'text-[#5A7A6A]'
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
                <span className="mt-0.5 max-w-full truncate px-0.5">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Toast Banner */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className={`no-print fixed bottom-16 left-3 right-3 z-50 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg sm:left-auto sm:right-4 sm:max-w-sm sm:px-4 sm:py-3 sm:text-sm lg:bottom-6 ${
                toast.tone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-white text-emerald-800'
              }`}
            >
              <CheckCircle2
                className={`h-4 w-4 shrink-0 ${
                  toast.tone === 'error' ? 'text-rose-600' : 'text-emerald-600'
                }`}
              />
              <span className="min-w-0 flex-1">{toast.msg}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

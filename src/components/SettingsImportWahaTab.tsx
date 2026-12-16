import {
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Upload,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type {
  AppBootstrapData,
  InstitutionSettings,
  ParsedCsvSummary,
  WahaGroupItem,
  WahaGroupSettings,
  WahaStatusResponse,
} from '../types/attendance.ts';
import { api } from '../utils/api.ts';
import { exportToCanvaCsv, parseCanvaCsv } from '../utils/csvParser.ts';

type SettingsSubTab = 'instansi' | 'waha' | 'csv';

interface SettingsImportWahaTabProps {
  bootstrapData: AppBootstrapData;
  initialSubTab?: SettingsSubTab;
  onUpdateInstitution: (val: InstitutionSettings) => Promise<void>;
  onUpdateWahaGroup: (val: WahaGroupSettings) => Promise<void>;
  onUpdatePinSettings: (enabled: boolean, newPin?: string) => Promise<void>;
  onLockApp: () => void;
  onReloadBootstrap: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

async function compressLogoFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format gambar tidak valid'));
    el.src = dataUrl;
  });

  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/png', 0.9);
}

export function SettingsImportWahaTab({
  bootstrapData,
  initialSubTab = 'instansi',
  onUpdateInstitution,
  onUpdateWahaGroup,
  onUpdatePinSettings,
  onLockApp,
  onReloadBootstrap,
  onNotify,
}: SettingsImportWahaTabProps) {
  const { settings, meta } = bootstrapData;
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);

  // Institution state
  const [instName, setInstName] = useState(settings.institution.name);
  const [instSubtitle, setInstSubtitle] = useState(settings.institution.subtitle);
  const [logoDataUrl, setLogoDataUrl] = useState(settings.institution.logoDataUrl);
  const [savingInst, setSavingInst] = useState(false);

  // PIN Security state
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [confirmDisablePin, setConfirmDisablePin] = useState(false);

  // CSV Import state
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreview, setCsvPreview] = useState<ParsedCsvSummary | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importing, setImporting] = useState(false);

  // WAHA state
  const [wahaStatus, setWahaStatus] = useState<WahaStatusResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [groups, setGroups] = useState<WahaGroupItem[]>([]);
  const [loadingWaha, setLoadingWaha] = useState(false);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setInstName(settings.institution.name);
    setInstSubtitle(settings.institution.subtitle);
    setLogoDataUrl(settings.institution.logoDataUrl);
  }, [settings.institution]);

  function formatWaConnectionLabel(status: string): string {
    switch (status) {
      case 'WORKING':
        return 'Terhubung';
      case 'SCAN_QR_CODE':
        return 'Menunggu Scan QR';
      case 'STARTING':
        return 'Menyiapkan Koneksi...';
      case 'FAILED':
        return 'Koneksi Gagal';
      default:
        return 'Belum Terhubung';
    }
  }

  async function clearGroupIfDisconnected(st: WahaStatusResponse) {
    if ((!st.configured || st.status !== 'WORKING') && (settings.waha.groupId || settings.waha.groupName)) {
      await onUpdateWahaGroup({ groupId: '', groupName: '' }).catch(() => {});
    }
  }

  async function refreshWahaStatus() {
    setLoadingWaha(true);
    try {
      const st = await api.wahaStatus();
      setWahaStatus(st);
      await clearGroupIfDisconnected(st);
      if (st.status === 'SCAN_QR_CODE') {
        const qr = await api.wahaQr();
        setQrDataUrl(qr.qrDataUrl);
      } else {
        setQrDataUrl(null);
      }
      if (st.status === 'WORKING') {
        const res = await api.wahaGroups().catch(() => ({ groups: [] }));
        setGroups(res.groups);
      } else {
        setGroups([]);
      }
    } finally {
      setLoadingWaha(false);
    }
  }

  useEffect(() => {
    refreshWahaStatus();
  }, []);

  useEffect(() => {
    if (!wahaStatus || (wahaStatus.status !== 'SCAN_QR_CODE' && wahaStatus.status !== 'STARTING')) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const st = await api.wahaStatus();
        setWahaStatus(st);
        if (st.status === 'WORKING') {
          setQrDataUrl(null);
          const res = await api.wahaGroups().catch(() => ({ groups: [] }));
          setGroups(res.groups);
          onNotify('Notif WhatsApp berhasil terhubung!', 'success');
        } else {
          await clearGroupIfDisconnected(st);
          if (st.status === 'SCAN_QR_CODE') {
            const qr = await api.wahaQr();
            setQrDataUrl(qr.qrDataUrl);
          }
        }
      } catch {
        // silent poll failure
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [wahaStatus?.status]);

  function handleCsvFile(file: File) {
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setCsvText(text);
      setCsvPreview(parseCanvaCsv(text));
    };
    reader.readAsText(file);
  }

  function handleExportCsv() {
    const csv = exportToCanvaCsv(bootstrapData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Absensi_Guru_Backup_${meta.todayWib}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Sub-tabs Bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#DCE9E2] bg-white p-1 sm:flex sm:flex-wrap sm:gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('instansi')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm ${
              subTab === 'instansi'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
            }`}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="sm:hidden">Instansi & PIN</span>
            <span className="hidden sm:inline">Identitas & PIN</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('waha')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm ${
              subTab === 'waha'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
            }`}
          >
            <QrCode className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="sm:hidden">Notif WA</span>
            <span className="hidden sm:inline">Notif WA</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('csv')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm ${
              subTab === 'csv'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="sm:hidden">Backup</span>
            <span className="hidden sm:inline">Backup Data</span>
          </button>
        </div>

        <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
          {meta.pinEnabled ? 'Kunci PIN Aktif' : 'Kunci PIN Nonaktif'}
        </p>
      </div>

      {/* Sub-tab 1: Identitas & Logo + Keamanan PIN */}
      {subTab === 'instansi' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-6">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" />
              <div>
                <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                  Identitas & Logo Instansi
                </h2>
                <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                  Tampil di header, kartu gambar rekap WhatsApp, dan header cetak.
                </p>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingInst(true);
                try {
                  await onUpdateInstitution({
                    name: instName.trim() || 'Absensi Guru',
                    subtitle: instSubtitle.trim() || 'PP DWK 3, Gebangan',
                    logoDataUrl,
                  });
                  onNotify('Identitas instansi berhasil disimpan', 'success');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal menyimpan identitas', 'error');
                } finally {
                  setSavingInst(false);
                }
              }}
              className="mt-3.5 space-y-3.5 sm:mt-4 sm:space-y-4"
            >
              <div className="flex items-center gap-3.5 sm:gap-4">
                {logoDataUrl ? (
                  <img
                    src={logoDataUrl}
                    alt="Logo instansi"
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-2xl border border-[#DCE9E2] bg-white object-cover sm:h-16 sm:w-16"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-[#B7D8C5] bg-[#F6FAF8] text-xs font-semibold text-[#4B6B5C] sm:h-16 sm:w-16">
                    Logo
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <label className="cursor-pointer rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-xs font-semibold text-[#0F291E] whitespace-nowrap hover:bg-white sm:px-3.5">
                    Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const compressed = await compressLogoFile(file);
                          setLogoDataUrl(compressed);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal memproses logo', 'error');
                        }
                      }}
                    />
                  </label>
                  {logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoDataUrl('')}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 whitespace-nowrap hover:bg-rose-100"
                    >
                      Hapus Logo
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                  Nama Aplikasi / Instansi
                </label>
                <input
                  type="text"
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none sm:px-3.5 sm:py-2.5 sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                  Nama Sekolah / Alamat Pondok
                </label>
                <input
                  type="text"
                  value={instSubtitle}
                  onChange={(e) => setInstSubtitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none sm:px-3.5 sm:py-2.5 sm:text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingInst}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
              >
                {savingInst ? 'Menyimpan...' : 'Simpan Identitas Instansi'}
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 lg:col-span-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" />
                <div>
                  <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                    Keamanan & PIN Admin
                  </h2>
                  <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                    Atur dan aktifkan kunci PIN langsung dari sini tanpa perlu file .env.
                  </p>
                </div>
              </div>

              {meta.pinEnabled && (
                <button
                  type="button"
                  onClick={onLockApp}
                  className="flex items-center gap-1.5 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-1.5 text-xs font-semibold text-[#0F291E] whitespace-nowrap hover:bg-[#EDF5F0]"
                >
                  <Lock className="h-3.5 w-3.5 text-emerald-700" />
                  Kunci Sekarang
                </button>
              )}
            </div>

            <div
              className={`mt-3.5 flex items-start gap-2.5 rounded-xl border p-3 text-xs sm:mt-4 ${
                meta.pinEnabled
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-[#DCE9E2] bg-[#F8FBF9] text-[#355646]'
              }`}
            >
              {meta.pinEnabled ? (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-[#6B8A7B]" />
              )}
              <div>
                <p className="font-semibold">
                  {meta.pinEnabled ? 'Kunci PIN Sedang Aktif' : 'Kunci PIN Belum Diaktifkan'}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                  {meta.pinEnabled
                    ? 'Semua akses data absensi, jadwal, dan pengaturan dilindungi dengan PIN Admin.'
                    : meta.hasPin
                      ? 'PIN sudah pernah disimpan sebelumnya. Anda dapat langsung mengaktifkannya kembali atau mengganti dengan PIN baru.'
                      : 'Buat PIN minimal 4 karakter untuk mengunci aplikasi saat dibuka di browser atau perangkat lain.'}
                </p>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmedPin = newPin.trim();
                const trimmedConfirm = confirmPin.trim();

                if (!meta.hasPin && !trimmedPin) {
                  onNotify('Masukkan PIN baru minimal 4 karakter.', 'error');
                  return;
                }
                if (trimmedPin) {
                  if (trimmedPin.length < 4 || trimmedPin.length > 12) {
                    onNotify('PIN harus terdiri dari 4 hingga 12 karakter.', 'error');
                    return;
                  }
                  if (trimmedPin !== trimmedConfirm) {
                    onNotify('Konfirmasi PIN tidak sama.', 'error');
                    return;
                  }
                }

                setSavingPin(true);
                try {
                  await onUpdatePinSettings(true, trimmedPin || undefined);
                  setNewPin('');
                  setConfirmPin('');
                  setConfirmDisablePin(false);
                  onNotify(
                    meta.pinEnabled && trimmedPin
                      ? 'PIN Admin berhasil diperbarui'
                      : 'Kunci PIN Admin langsung diaktifkan',
                    'success'
                  );
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal menyimpan PIN Admin', 'error');
                } finally {
                  setSavingPin(false);
                }
              }}
              className="mt-3.5 space-y-3 sm:mt-4 sm:space-y-3.5"
            >
              <div>
                <label className="block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                  {meta.hasPin ? 'PIN Baru (4–12 karakter)' : 'Buat PIN Admin (4–12 karakter)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder={meta.hasPin ? 'Kosongkan jika pakai PIN tersimpan' : 'Contoh: 123456'}
                  className="font-mono-nums mt-1 w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] tracking-widest text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none sm:px-3.5 sm:py-2.5 sm:text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                  Konfirmasi PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="Ketik ulang PIN baru"
                  disabled={!newPin.trim()}
                  className="font-mono-nums mt-1 w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-[13px] tracking-widest text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none disabled:opacity-60 sm:px-3.5 sm:py-2.5 sm:text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingPin}
                  className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 disabled:opacity-60 sm:text-sm"
                >
                  {savingPin
                    ? 'Menyimpan...'
                    : meta.pinEnabled
                      ? newPin.trim()
                        ? 'Simpan & Ganti PIN'
                        : 'PIN Sudah Aktif'
                      : 'Aktifkan PIN Sekarang'}
                </button>

                {meta.pinEnabled && !confirmDisablePin && (
                  <button
                    type="button"
                    disabled={savingPin}
                    onClick={() => setConfirmDisablePin(true)}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 whitespace-nowrap hover:bg-rose-100 disabled:opacity-60 sm:text-sm"
                  >
                    Nonaktifkan PIN
                  </button>
                )}

                {meta.pinEnabled && confirmDisablePin && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingPin}
                      onClick={async () => {
                        setSavingPin(true);
                        try {
                          await onUpdatePinSettings(false);
                          setConfirmDisablePin(false);
                          onNotify('Kunci PIN Admin dinonaktifkan', 'success');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal menonaktifkan PIN', 'error');
                        } finally {
                          setSavingPin(false);
                        }
                      }}
                      className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-rose-700"
                    >
                      Yakin Nonaktifkan?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDisablePin(false)}
                      className="rounded-xl border border-[#DCE9E2] bg-white px-2.5 py-2 text-xs font-semibold text-[#4B6B5C] whitespace-nowrap hover:bg-[#F8FBF9]"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Notif WA Integration */}
      {subTab === 'waha' && (
        <div className="max-w-2xl rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-violet-600 sm:h-5 sm:w-5" />
              <div>
                <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                  Pengaturan Notif WA
                </h2>
                <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                  Hubungkan nomor WhatsApp pengirim lewat scan QR dan pilih grup tujuan rekap.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={refreshWahaStatus}
              disabled={loadingWaha}
              className="flex items-center gap-1.5 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-1.5 text-xs font-semibold text-[#0F291E] hover:bg-white sm:py-2"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingWaha ? 'animate-spin' : ''}`} />
              Cek Status
            </button>
          </div>

          {!wahaStatus?.configured ? (
            <div className="mt-3.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 sm:mt-4 sm:p-4 sm:text-sm">
              <p className="font-semibold">Notif WA belum aktif di server</p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-900 sm:text-xs">
                Layanan pengirim pesan WhatsApp belum dikonfigurasi pada pengaturan server. Anda tetap dapat mengunduh gambar PNG atau menyalin teks laporan secara manual.
              </p>
            </div>
          ) : (
            <div className="mt-3.5 space-y-3.5 sm:mt-4 sm:space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6EFEA] bg-[#F8FBF9] p-3 sm:p-3.5">
                <div className="text-[13px] sm:text-sm">
                  <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                    Sesi Notif WA: <strong className="text-[#0F291E]">{wahaStatus.session}</strong>
                  </p>
                  <p className="mt-0.5 font-semibold text-[#0F291E]">
                    Status:{' '}
                    <span
                      className={
                        wahaStatus.status === 'WORKING'
                          ? 'text-emerald-700'
                          : wahaStatus.status === 'SCAN_QR_CODE' || wahaStatus.status === 'STARTING'
                            ? 'text-amber-600'
                            : 'text-rose-600'
                      }
                    >
                      {formatWaConnectionLabel(wahaStatus.status)}
                    </span>
                    {wahaStatus.me?.pushName ? ` (${wahaStatus.me.pushName})` : ''}
                  </p>
                  {wahaStatus.error && <p className="mt-1 text-xs text-rose-600">{wahaStatus.error}</p>}
                </div>

                <div className="flex gap-2">
                  {wahaStatus.status !== 'WORKING' ? (
                    <button
                      type="button"
                      onClick={async () => {
                        setLoadingWaha(true);
                        try {
                          const st = await api.wahaStart();
                          setWahaStatus(st);
                          const qr = await api.wahaQr();
                          setQrDataUrl(qr.qrDataUrl);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal memulai koneksi Notif WA', 'error');
                        } finally {
                          setLoadingWaha(false);
                        }
                      }}
                      className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 sm:px-4"
                    >
                      Mulai & Tampilkan QR
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        setLoadingWaha(true);
                        try {
                          const st = await api.wahaLogout();
                          setWahaStatus(st);
                          setQrDataUrl(null);
                          setGroups([]);
                          await onUpdateWahaGroup({ groupId: '', groupName: '' });
                          onNotify('Koneksi Notif WA diputuskan dan grup tujuan direset', 'success');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal memutuskan koneksi WA', 'error');
                        } finally {
                          setLoadingWaha(false);
                        }
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 whitespace-nowrap hover:bg-rose-100 sm:px-3.5"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Putuskan WA
                    </button>
                  )}
                </div>
              </div>

              {qrDataUrl && (
                <div className="flex flex-col items-center rounded-xl border border-[#DCE9E2] bg-white p-4 text-center sm:p-5">
                  <img
                    src={qrDataUrl}
                    alt="QR Code Notif WA"
                    className="h-44 w-44 rounded-xl border border-[#E6EFEA] sm:h-56 sm:w-56"
                  />
                  <p className="mt-3 text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                    Buka WhatsApp di HP → Perangkat Tertaut → Tautkan Perangkat, lalu scan QR ini.
                  </p>
                </div>
              )}

              {wahaStatus.status === 'WORKING' && (
                <div className="rounded-xl border border-[#E6EFEA] bg-[#F8FBF9] p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0F291E] sm:text-sm">Pilih Grup Tujuan Rekap</p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await api.wahaGroups();
                          setGroups(res.groups);
                          onNotify(`Ditemukan ${res.groups.length} grup WhatsApp`, 'success');
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal memuat grup', 'error');
                        }
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Muat Ulang Daftar Grup
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-col gap-2 sm:mt-3 sm:flex-row">
                    <select
                      value={settings.waha.groupId}
                      onChange={async (e) => {
                        const chosen = groups.find((g) => g.id === e.target.value);
                        await onUpdateWahaGroup({
                          groupId: e.target.value,
                          groupName: chosen?.name || e.target.value,
                        });
                        onNotify('Grup WhatsApp tujuan disimpan', 'success');
                      }}
                      className="flex-1 rounded-xl border border-[#DCE9E2] bg-white px-3 py-2 text-[13px] text-[#0F291E] focus:border-emerald-500 focus:outline-none sm:text-sm"
                    >
                      <option value="">-- Pilih Grup WhatsApp --</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {settings.waha.groupId && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Grup aktif: {settings.waha.groupName || settings.waha.groupId}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 3: Backup & Pulihkan */}
      {subTab === 'csv' && (
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" />
              <div>
                <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                  Backup & Pulihkan Data
                </h2>
                <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                  Unduh cadangan data absensi & jadwal atau pulihkan dari file backup kapan saja.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-1.5 rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-xs font-semibold text-[#0F291E] whitespace-nowrap hover:bg-white sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              Unduh Backup Data
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-4 sm:mt-4 sm:gap-5 lg:grid-cols-12">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#B7D8C5] bg-[#F8FBF9] p-4 text-center transition-colors hover:border-emerald-500 hover:bg-emerald-50/40 sm:p-6 lg:col-span-5">
              <Upload className="h-7 w-7 text-emerald-600 sm:h-8 sm:w-8" />
              <p className="mt-2 text-xs font-semibold text-[#0F291E] sm:text-sm">
                {csvFileName ? `File dipilih: ${csvFileName}` : 'Pilih File Backup (.csv)'}
              </p>
              <p className="mt-1 text-[11px] text-[#4B6B5C] sm:text-xs">
                Otomatis membersihkan duplikat dan memisahkan Kegiatan Non-Honor
              </p>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleCsvFile(file);
                }}
              />
            </label>

            <div className="rounded-2xl border border-[#E6EFEA] bg-[#F9FCFA] p-3.5 sm:p-4 lg:col-span-7">
              {!csvPreview ? (
                <div className="flex h-full items-center justify-center py-6 text-center text-xs text-[#6B8A7B] sm:py-8 sm:text-sm">
                  Pilih file backup di atas untuk melihat pratinjau data sebelum dipulihkan.
                </div>
              ) : (
                <div className="space-y-3.5 sm:space-y-4">
                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4 sm:gap-3 sm:text-sm">
                    <div>
                      <p className="text-[11px] text-[#4B6B5C] sm:text-xs">Guru / Kegiatan</p>
                      <p className="font-mono-nums font-bold text-[#0F291E]">
                        {csvPreview.stats.teacherCount} / {csvPreview.stats.activityCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#4B6B5C] sm:text-xs">Kelas / Jadwal</p>
                      <p className="font-mono-nums font-bold text-[#0F291E]">
                        {csvPreview.stats.classCount} / {csvPreview.stats.scheduleCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#4B6B5C] sm:text-xs">Absensi Valid</p>
                      <p className="font-mono-nums font-bold text-emerald-700">
                        {csvPreview.stats.attendanceCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#4B6B5C] sm:text-xs">Duplikat Dibersihkan</p>
                      <p className="font-mono-nums font-bold text-amber-600">
                        {csvPreview.stats.duplicatesRemoved}
                      </p>
                    </div>
                  </div>

                  {csvPreview.stats.autoDetectedTeachers.length > 0 && (
                    <p className="text-[11px] text-[#4B6B5C] sm:text-xs">
                      Guru terdeteksi otomatis dari riwayat:{' '}
                      <strong className="text-[#0F291E]">
                        {csvPreview.stats.autoDetectedTeachers.join(', ')}
                      </strong>
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6EFEA] pt-3">
                    <div className="flex gap-3 text-xs font-medium text-[#0F291E]">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="import-mode"
                          checked={importMode === 'merge'}
                          onChange={() => setImportMode('merge')}
                          className="accent-emerald-600"
                        />
                        Gabung (Merge)
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="import-mode"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                          className="accent-rose-600"
                        />
                        Timpa Semua (Replace)
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={importing}
                      onClick={async () => {
                        setImporting(true);
                        try {
                          const res = await api.importCsv(csvText, importMode);
                          await onReloadBootstrap();
                          setCsvPreview(null);
                          setCsvFileName('');
                          setCsvText('');
                          onNotify(
                            `Pemulihan berhasil: ${res.summary.importedAttendances} absensi, ${res.summary.importedTeachers} guru/kegiatan`,
                            'success'
                          );
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Gagal memulihkan data backup', 'error');
                        } finally {
                          setImporting(false);
                        }
                      }}
                      className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 disabled:opacity-60 sm:px-4 sm:text-sm"
                    >
                      {importing ? 'Memulihkan...' : 'Pulihkan Data Backup'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

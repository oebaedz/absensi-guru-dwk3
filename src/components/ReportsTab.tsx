import {
  CalendarHeart,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  ImageOff,
  Palmtree,
  Printer,
  Send,
  UserCheck,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type {
  AttendanceRecord,
  HolidayRecord,
  InstitutionSettings,
  Schedule,
  WahaGroupSettings,
} from '../types/attendance.ts';
import { api } from '../utils/api.ts';
import {
  buildDailyRecapText,
  buildMonthlyRecapText,
  buildWeeklyRecapText,
  formatIndonesianDate,
  formatIndonesianMonth,
  formatRupiah,
  isHolidayDate,
  shiftIsoDate,
} from '../utils/formatters.ts';
import { renderDailyRecapImage, renderTableRecapImage } from '../utils/recapImageRenderer.ts';
import { DatePickerField } from './DatePickerField.tsx';

interface ReportsTabProps {
  todayWib: string;
  selectedDate: string;
  schedules: Schedule[];
  attendances: AttendanceRecord[];
  holidays: HolidayRecord[];
  weeklyOffDays: number[];
  institution: InstitutionSettings;
  honorNominal: number;
  wahaGroup: WahaGroupSettings;
  wahaConfigured: boolean;
  onUpdateHonor: (nominal: number) => Promise<void>;
  onSendWaha: (chatId: string, text: string) => Promise<void>;
  onSendWahaImage: (
    chatId: string,
    imageBase64: string,
    filename: string,
    caption: string
  ) => Promise<void>;
  onGoToWahaSettings: () => void;
  onClearWahaGroup?: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type ReportMode = 'harian' | 'mingguan' | 'bulanan' | 'honor';
type WaFormat = 'image' | 'text';

const fmtCount = (n: number) => (n === 0 ? '-' : String(n));

function shiftMonthStr(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

function summarizePeriodRecords(
  filtered: AttendanceRecord[],
  rows: Array<{ name: string; H: number; S: number; I: number; A: number; total: number; pct: number }>
) {
  const totalWH = rows.reduce((acc, r) => acc + r.total, 0);
  const totalH = rows.reduce((acc, r) => acc + r.H, 0);
  const totalS = rows.reduce((acc, r) => acc + r.S, 0);
  const totalI = rows.reduce((acc, r) => acc + r.I, 0);
  const totalA = rows.reduce((acc, r) => acc + r.A, 0);
  const pct = totalWH > 0 ? Math.round((totalH / totalWH) * 100) : 0;

  const perfectTeachers = rows.filter((r) => r.total > 0 && r.pct === 100).map((r) => r.name);

  const subCounts = new Map<string, number>();
  for (const r of filtered) {
    if (r.substitute && r.substitute_kind !== 'kegiatan') {
      subCounts.set(r.substitute, (subCounts.get(r.substitute) || 0) + 1);
    }
  }
  const topSubs = Array.from(subCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'))
    .slice(0, 3)
    .map(([name, count]) => ({ name, count }));

  const highlights: string[] = [];
  if (perfectTeachers.length > 0) {
    const previewNames =
      perfectTeachers.length <= 4
        ? perfectTeachers.join(', ')
        : `${perfectTeachers.slice(0, 4).join(', ')}, +${perfectTeachers.length - 4} lainnya`;
    highlights.push(`Hadir 100% (${perfectTeachers.length} guru): ${previewNames}`);
  }
  if (topSubs.length > 0) {
    highlights.push(
      `Pengganti Teraktif: ${topSubs.map((s) => `${s.name} (${s.count}x)`).join(' · ')}`
    );
  }

  return {
    totalWH,
    totalH,
    totalS,
    totalI,
    totalA,
    pct,
    perfectTeachers,
    topSubs,
    highlights,
  };
}

export function ReportsTab({
  todayWib,
  selectedDate,
  schedules,
  attendances,
  holidays,
  weeklyOffDays,
  institution,
  honorNominal,
  wahaGroup,
  wahaConfigured,
  onUpdateHonor,
  onSendWaha,
  onSendWahaImage,
  onGoToWahaSettings,
  onClearWahaGroup,
  onNotify,
}: ReportsTabProps) {
  const [mode, setMode] = useState<ReportMode>('harian');
  const [waFormat, setWaFormat] = useState<WaFormat>('image');
  const [dailyDate, setDailyDate] = useState(selectedDate || todayWib);
  const [weekEnd, setWeekEnd] = useState(selectedDate || todayWib);
  const [month, setMonth] = useState((selectedDate || todayWib).slice(0, 7));
  const [includeHonorInMonthlyWa, setIncludeHonorInMonthlyWa] = useState(true);
  const [honorInput, setHonorInput] = useState(String(honorNominal));
  const [waDraft, setWaDraft] = useState('');
  const [waCaption, setWaCaption] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState<string>('');
  const [renderingImage, setRenderingImage] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);

  const weekStart = useMemo(() => shiftIsoDate(weekEnd, -6), [weekEnd]);

  useEffect(() => {
    setHonorInput(String(honorNominal));
  }, [honorNominal]);

  useEffect(() => {
    if (!wahaGroup.groupId && !wahaGroup.groupName) return;
    let cancelled = false;
    (async () => {
      try {
        const st = await api.wahaStatus();
        if (!cancelled && (!st.configured || st.status !== 'WORKING')) {
          await onClearWahaGroup?.();
        }
      } catch {
        // ignore network check failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wahaGroup.groupId, wahaGroup.groupName]);

  const dailyRecords = useMemo(
    () =>
      attendances
        .filter((a) => a.date === dailyDate)
        .sort((a, b) => a.class_name.localeCompare(b.class_name, 'id')),
    [attendances, dailyDate]
  );

  const dailyHoliday = useMemo(
    () => isHolidayDate(dailyDate, holidays, weeklyOffDays),
    [dailyDate, holidays, weeklyOffDays]
  );

  const dailySummary = useMemo(() => {
    const scheduledCount = schedules.length;
    const totalCount = Math.max(scheduledCount, dailyRecords.length);
    const recordedCount = dailyRecords.length;
    const unfilledCount = Math.max(0, totalCount - recordedCount);
    const hadir = dailyRecords.filter((r) => r.status === 'Hadir').length;
    const sakit = dailyRecords.filter((r) => r.status === 'Sakit').length;
    const izin = dailyRecords.filter((r) => r.status === 'Izin').length;
    const alpha = dailyRecords.filter((r) => r.status === 'Alpha').length;
    const denom = Math.max(totalCount, 1);
    const pct = totalCount > 0 ? Math.round((hadir / denom) * 100) : 0;

    // 7-day prior baseline
    let trendText = scheduledCount > 0 ? `${recordedCount}/${scheduledCount} kelas terisi` : '';
    let trendTone: 'up' | 'down' | 'neutral' = 'neutral';
    if (recordedCount > 0 && attendances.length > 0) {
      const startIso = shiftIsoDate(dailyDate, -7);
      const endIso = shiftIsoDate(dailyDate, -1);
      const prev = attendances.filter((a) => a.date >= startIso && a.date <= endIso);
      if (prev.length > 0) {
        const prevHadir = prev.filter((a) => a.status === 'Hadir').length;
        const prevPct = Math.round((prevHadir / prev.length) * 100);
        const diff = pct - prevPct;
        if (diff > 0) {
          trendText = `+${diff}% vs rata-rata 7 hari (${prevPct}%)`;
          trendTone = 'up';
        } else if (diff < 0) {
          trendText = `${diff}% vs rata-rata 7 hari (${prevPct}%)`;
          trendTone = 'down';
        } else {
          trendText = `Sama dengan rata-rata 7 hari (${prevPct}%)`;
          trendTone = 'up';
        }
      }
    }

    const absent = dailyRecords.filter((r) => r.status !== 'Hadir');
    const subGuru = absent.filter((r) => r.substitute_kind !== 'kegiatan' && Boolean(r.substitute)).length;
    const subActivity = absent.filter((r) => r.substitute_kind === 'kegiatan' && Boolean(r.substitute)).length;
    const unhandled = absent.filter((r) => !r.substitute).length;

    return {
      totalCount,
      recordedCount,
      unfilledCount,
      hadir,
      sakit,
      izin,
      alpha,
      pct,
      trendText,
      trendTone,
      absentCount: absent.length,
      subGuru,
      subActivity,
      unhandled,
    };
  }, [schedules.length, dailyRecords, attendances, dailyDate]);

  const weeklyRows = useMemo(() => {
    const filtered = attendances.filter((a) => a.date >= weekStart && a.date <= weekEnd);
    const map = new Map<string, { H: number; S: number; I: number; A: number }>();
    for (const r of filtered) {
      const cur = map.get(r.teacher_name) || { H: 0, S: 0, I: 0, A: 0 };
      if (r.status === 'Hadir') cur.H++;
      else if (r.status === 'Sakit') cur.S++;
      else if (r.status === 'Izin') cur.I++;
      else cur.A++;
      map.set(r.teacher_name, cur);
    }
    return Array.from(map.entries())
      .map(([name, counts]) => {
        const total = counts.H + counts.S + counts.I + counts.A;
        const pct = total > 0 ? Math.round((counts.H / total) * 100) : 0;
        return { name, ...counts, total, pct };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [attendances, weekStart, weekEnd]);

  const weeklyStats = useMemo(() => {
    const filtered = attendances.filter((a) => a.date >= weekStart && a.date <= weekEnd);
    return summarizePeriodRecords(filtered, weeklyRows);
  }, [attendances, weekStart, weekEnd, weeklyRows]);

  const monthlyRows = useMemo(() => {
    const filtered = attendances.filter((a) => a.date.startsWith(month));
    const map = new Map<string, { H: number; S: number; I: number; A: number }>();
    for (const r of filtered) {
      const cur = map.get(r.teacher_name) || { H: 0, S: 0, I: 0, A: 0 };
      if (r.status === 'Hadir') cur.H++;
      else if (r.status === 'Sakit') cur.S++;
      else if (r.status === 'Izin') cur.I++;
      else cur.A++;
      map.set(r.teacher_name, cur);
    }
    return Array.from(map.entries())
      .map(([name, counts]) => {
        const total = counts.H + counts.S + counts.I + counts.A;
        const pct = total > 0 ? Math.round((counts.H / total) * 100) : 0;
        return { name, ...counts, total, pct };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [attendances, month]);

  const monthlyStats = useMemo(() => {
    const filtered = attendances.filter((a) => a.date.startsWith(month));
    return summarizePeriodRecords(filtered, monthlyRows);
  }, [attendances, month, monthlyRows]);

  const honorSummary = useMemo(() => {
    const monthAtt = attendances.filter((a) => a.date.startsWith(month) && a.substitute);
    const teacherSubs = new Map<string, number>();
    const activitySubs = new Map<string, number>();

    for (const r of monthAtt) {
      if (r.substitute_kind === 'kegiatan') {
        activitySubs.set(r.substitute, (activitySubs.get(r.substitute) || 0) + 1);
      } else {
        teacherSubs.set(r.substitute, (teacherSubs.get(r.substitute) || 0) + 1);
      }
    }

    const paidList = Array.from(teacherSubs.entries())
      .map(([name, count]) => ({ name, count, totalPay: count * honorNominal }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'id'));

    const activityList = Array.from(activitySubs.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    const totalSessions = paidList.reduce((acc, i) => acc + i.count, 0);
    const totalBudget = paidList.reduce((acc, i) => acc + i.totalPay, 0);

    return { paidList, activityList, totalSessions, totalBudget };
  }, [attendances, month, honorNominal]);

  // Regenerate WhatsApp text draft & caption
  useEffect(() => {
    if (mode === 'harian') {
      setWaDraft(
        buildDailyRecapText({
          date: dailyDate,
          records: dailyRecords,
          institution,
          holidayReason: dailyHoliday.isHoliday ? dailyHoliday.reason : undefined,
        })
      );
      setWaCaption(`Rekap Absensi Harian — ${formatIndonesianDate(dailyDate)}`);
    } else if (mode === 'mingguan') {
      setWaDraft(
        buildWeeklyRecapText({
          startDate: weekStart,
          endDate: weekEnd,
          records: attendances,
          institution,
        })
      );
      setWaCaption(
        `Rekap Absensi Mingguan (${formatIndonesianDate(weekStart, false)} – ${formatIndonesianDate(weekEnd, false)})`
      );
    } else {
      setWaDraft(
        buildMonthlyRecapText({
          month,
          records: attendances,
          institution,
          honorNominal,
          includeHonor: mode === 'honor' ? true : includeHonorInMonthlyWa,
        })
      );
      setWaCaption(
        mode === 'honor'
          ? `Rekap Honor Pengganti — ${formatIndonesianMonth(month)}`
          : `Rekap Absensi Bulanan — ${formatIndonesianMonth(month)}`
      );
    }
  }, [
    mode,
    dailyDate,
    dailyRecords,
    dailyHoliday,
    weekStart,
    weekEnd,
    month,
    attendances,
    institution,
    honorNominal,
    includeHonorInMonthlyWa,
  ]);

  const emptyImageReason = useMemo(() => {
    if (mode === 'harian' && dailyRecords.length === 0) {
      return dailyHoliday.isHoliday
        ? `Tanggal ini tercatat libur (${dailyHoliday.reason}). Gambar rekap tidak dibuat agar tidak salah kirim ke grup.`
        : 'Belum ada data absensi pada tanggal ini. Isi absensi terlebih dahulu agar gambar rekap dapat dibuat dan dikirim.';
    }
    if (mode === 'mingguan' && weeklyRows.length === 0) {
      return 'Belum ada data absensi dalam rentang minggu ini. Gambar rekap belum tersedia untuk dikirim.';
    }
    if (mode === 'bulanan' && monthlyRows.length === 0) {
      return 'Belum ada data absensi pada bulan ini. Gambar rekap belum tersedia untuk dikirim.';
    }
    if (mode === 'honor' && honorSummary.paidList.length === 0) {
      return 'Belum ada guru pengganti berbayar pada bulan ini. Gambar rekap honor belum tersedia untuk dikirim.';
    }
    return null;
  }, [
    mode,
    dailyRecords.length,
    dailyHoliday.isHoliday,
    dailyHoliday.reason,
    weeklyRows.length,
    monthlyRows.length,
    honorSummary.paidList.length,
  ]);

  // Render PNG preview when in image mode or data changes
  useEffect(() => {
    if (waFormat !== 'image') return;
    if (emptyImageReason) {
      setPreviewImageUrl('');
      setRenderingImage(false);
      return;
    }
    let cancelled = false;
    setRenderingImage(true);

    (async () => {
      try {
        let dataUrl = '';
        if (mode === 'harian') {
          dataUrl = await renderDailyRecapImage({
            date: dailyDate,
            records: dailyRecords,
            schedules,
            allAttendances: attendances,
            institution,
            holidayReason: dailyHoliday.isHoliday ? dailyHoliday.reason : undefined,
          });
        } else if (mode === 'mingguan') {
          dataUrl = await renderTableRecapImage({
            title: 'Rekap Absensi Mingguan',
            subtitle: `${formatIndonesianDate(weekStart, false)} – ${formatIndonesianDate(weekEnd, false)}`,
            institution,
            kpis: [
              { label: 'Wajib Hadir (WH)', value: String(weeklyStats.totalWH) },
              { label: 'Hadir', value: `${weeklyStats.totalH} (${weeklyStats.pct}%)`, accent: '#059669' },
              {
                label: 'Sakit / Izin / Alpha',
                value: `${weeklyStats.totalS} / ${weeklyStats.totalI} / ${weeklyStats.totalA}`,
                accent: '#D97706',
              },
              { label: 'Hadir 100%', value: `${weeklyStats.perfectTeachers.length} guru`, accent: '#059669' },
            ],
            highlights: weeklyStats.highlights,
            columns: ['Guru', 'WH', 'H', 'S', 'I', 'A', '%'],
            rows: weeklyRows.map((r) => [
              r.name,
              fmtCount(r.total),
              fmtCount(r.H),
              fmtCount(r.S),
              fmtCount(r.I),
              fmtCount(r.A),
              `${r.pct}%`,
            ]),
          });
        } else if (mode === 'bulanan') {
          dataUrl = await renderTableRecapImage({
            title: 'Rekap Absensi Bulanan',
            subtitle: formatIndonesianMonth(month),
            institution,
            kpis: [
              { label: 'Wajib Hadir (WH)', value: String(monthlyStats.totalWH) },
              { label: 'Hadir', value: `${monthlyStats.totalH} (${monthlyStats.pct}%)`, accent: '#059669' },
              {
                label: 'Sakit / Izin / Alpha',
                value: `${monthlyStats.totalS} / ${monthlyStats.totalI} / ${monthlyStats.totalA}`,
                accent: '#D97706',
              },
              { label: 'Hadir 100%', value: `${monthlyStats.perfectTeachers.length} guru`, accent: '#059669' },
            ],
            highlights: monthlyStats.highlights,
            columns: ['Guru', 'WH', 'H', 'S', 'I', 'A', '%'],
            rows: monthlyRows.map((r) => [
              r.name,
              fmtCount(r.total),
              fmtCount(r.H),
              fmtCount(r.S),
              fmtCount(r.I),
              fmtCount(r.A),
              `${r.pct}%`,
            ]),
          });
        } else {
          dataUrl = await renderTableRecapImage({
            title: 'Rekap Honor Guru Pengganti',
            subtitle: `${formatIndonesianMonth(month)} · Tarif ${formatRupiah(honorNominal)}/sesi`,
            institution,
            kpis: [
              { label: 'Total Penggantian', value: `${honorSummary.totalSessions}x` },
              { label: 'Penerima Honor', value: `${honorSummary.paidList.length} guru` },
              { label: 'Total Honor', value: formatRupiah(honorSummary.totalBudget), accent: '#059669' },
            ],
            columns: ['Guru Pengganti', 'Jml Menggantikan', 'Total Honor'],
            rows: honorSummary.paidList.map((r) => [
              r.name,
              `${r.count}x`,
              formatRupiah(r.totalPay),
            ]),
          });
        }
        if (!cancelled) setPreviewImageUrl(dataUrl);
      } catch {
        if (!cancelled) setPreviewImageUrl('');
      } finally {
        if (!cancelled) setRenderingImage(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    waFormat,
    mode,
    dailyDate,
    dailyRecords,
    dailyHoliday,
    schedules,
    institution,
    weekStart,
    weekEnd,
    weeklyRows,
    weeklyStats,
    month,
    monthlyRows,
    monthlyStats,
    honorNominal,
    honorSummary,
    emptyImageReason,
  ]);

  async function handleCopyWa() {
    try {
      await navigator.clipboard.writeText(waDraft);
      setCopied(true);
      onNotify('Teks rekap WhatsApp disalin ke clipboard', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Gagal menyalin teks ke clipboard', 'error');
    }
  }

  function handleDownloadPng() {
    if (!previewImageUrl) return;
    const link = document.createElement('a');
    link.href = previewImageUrl;
    const suffix = mode === 'harian' ? dailyDate : mode === 'mingguan' ? weekEnd : month;
    link.download = `rekap-${mode}-${suffix}.png`;
    link.click();
  }

  async function handleSendToGroup() {
    if (waFormat === 'image' && emptyImageReason) {
      onNotify('Data rekap masih kosong, gambar tidak dapat dikirim.', 'error');
      return;
    }
    if (!wahaGroup.groupId) {
      onNotify('Hubungkan Notif WA dan pilih grup tujuan terlebih dahulu di Pengaturan', 'error');
      onGoToWahaSettings();
      return;
    }
    setSendingWa(true);
    try {
      if (waFormat === 'image') {
        if (!previewImageUrl) {
          throw new Error('Gambar rekap belum siap');
        }
        const suffix = mode === 'harian' ? dailyDate : mode === 'mingguan' ? weekEnd : month;
        await onSendWahaImage(
          wahaGroup.groupId,
          previewImageUrl,
          `rekap-${mode}-${suffix}.png`,
          waCaption
        );
        onNotify(`Gambar rekap berhasil dikirim ke grup "${wahaGroup.groupName || wahaGroup.groupId}"`, 'success');
      } else {
        await onSendWaha(wahaGroup.groupId, waDraft);
        onNotify(`Teks rekap berhasil dikirim ke grup "${wahaGroup.groupName || wahaGroup.groupId}"`, 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan WhatsApp', 'error');
    } finally {
      setSendingWa(false);
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Sub-tabs & Print */}
      <div className="no-print flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#DCE9E2] bg-white p-1 sm:flex sm:flex-wrap sm:gap-1.5">
          {[
            { id: 'harian', label: 'Harian', shortLabel: 'Harian' },
            { id: 'mingguan', label: 'Mingguan', shortLabel: 'Minggu' },
            { id: 'bulanan', label: 'Bulanan', shortLabel: 'Bulan' },
            { id: 'honor', label: 'Honor Pengganti', shortLabel: 'Honor' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id as ReportMode)}
              className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold whitespace-nowrap transition-colors sm:px-3.5 sm:py-2 sm:text-sm ${
                mode === tab.id
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-[#4B6B5C] hover:bg-[#F1F6F3] hover:text-[#0F291E]'
              }`}
            >
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center justify-center gap-2 self-end rounded-xl border border-[#DCE9E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F291E] transition-colors hover:bg-[#F1F6F3] sm:self-auto sm:px-4 sm:py-2 sm:text-sm"
        >
          <Printer className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          Cetak Laporan
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-12 xl:items-start">
        {/* Report Table Column */}
        <div className="rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 xl:col-span-7">
          {/* Print Institution Letterhead */}
          <div className="mb-4 hidden items-center gap-3 border-b-2 border-[#0F291E] pb-3 print:flex">
            {institution.logoDataUrl ? (
              <img
                src={institution.logoDataUrl}
                alt={institution.name}
                className="h-12 w-12 rounded-xl border border-[#DCE9E2] object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 font-display text-lg font-bold text-white">
                {institution.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <p className="font-display text-lg font-extrabold text-[#0F291E]">{institution.name}</p>
              <p className="text-xs font-medium text-[#4B6B5C]">{institution.subtitle}</p>
            </div>
          </div>

          {mode === 'harian' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E6EFEA] pb-3.5 sm:gap-3 sm:pb-4">
                <div>
                  <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Laporan Harian</p>
                  <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-xl">
                    {formatIndonesianDate(dailyDate)}
                  </h2>
                </div>
                <div className="no-print flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] p-1">
                    <button
                      type="button"
                      onClick={() => setDailyDate(shiftIsoDate(dailyDate, -1))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E] sm:p-1.5"
                      aria-label="Hari sebelumnya"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <DatePickerField
                      value={dailyDate}
                      onChange={(val) => val && setDailyDate(val)}
                      ariaLabel="Tanggal laporan harian"
                      className="px-2 py-1"
                    />
                    <button
                      type="button"
                      onClick={() => setDailyDate(shiftIsoDate(dailyDate, 1))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E] sm:p-1.5"
                      aria-label="Hari berikutnya"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                  {dailyDate !== todayWib && (
                    <button
                      type="button"
                      onClick={() => setDailyDate(todayWib)}
                      className="rounded-xl border border-[#DCE9E2] bg-white px-2.5 py-2 text-xs font-semibold text-[#0F291E] hover:bg-[#F1F6F3]"
                    >
                      Hari Ini
                    </button>
                  )}
                </div>
              </div>

              {dailyRecords.length > 0 && (() => {
                const r = 34;
                const circ = 2 * Math.PI * r;
                const segs = [
                  { key: 'Hadir', value: dailySummary.hadir, color: '#059669' },
                  { key: 'Sakit', value: dailySummary.sakit, color: '#F59E0B' },
                  { key: 'Izin', value: dailySummary.izin, color: '#0284C7' },
                  { key: 'Alpha', value: dailySummary.alpha, color: '#E11D48' },
                  { key: 'Belum', value: dailySummary.unfilledCount, color: '#E2E8F0' },
                ].filter((s) => s.value > 0);
                const segSum = segs.reduce((acc, s) => acc + s.value, 0) || 1;
                let offset = 0;

                return (
                  <div className="mt-3.5 border-b border-[#E6EFEA] pb-3.5 sm:mt-4 sm:pb-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
                      {/* Donut Chart */}
                      <div className="flex items-center gap-3.5">
                        <div className="relative h-20 w-20 shrink-0 sm:h-24 sm:w-24">
                          <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90">
                            <circle
                              cx="44"
                              cy="44"
                              r={r}
                              fill="none"
                              stroke="#E8F2EC"
                              strokeWidth="12"
                            />
                            {segs.map((seg) => {
                              const dash = (seg.value / segSum) * circ;
                              const curOffset = offset;
                              offset += dash;
                              return (
                                <circle
                                  key={seg.key}
                                  cx="44"
                                  cy="44"
                                  r={r}
                                  fill="none"
                                  stroke={seg.color}
                                  strokeWidth="12"
                                  strokeDasharray={`${dash} ${circ - dash}`}
                                  strokeDashoffset={-curOffset}
                                />
                              );
                            })}
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="font-display text-base font-extrabold leading-none text-[#0F291E] tabular-nums sm:text-lg">
                              {dailySummary.pct}%
                            </span>
                            <span className="mt-0.5 text-[10px] font-semibold text-[#4B6B5C]">
                              Hadir
                            </span>
                          </div>
                        </div>

                        <div className="sm:hidden">
                          <p className="text-xs font-bold text-[#0F291E]">Ringkasan Kehadiran</p>
                          {dailySummary.trendText && (
                            <p
                              className={`mt-0.5 text-[11px] font-semibold ${
                                dailySummary.trendTone === 'up'
                                  ? 'text-emerald-700'
                                  : dailySummary.trendTone === 'down'
                                    ? 'text-amber-600'
                                    : 'text-[#4B6B5C]'
                              }`}
                            >
                              {dailySummary.trendText}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right Breakdown */}
                      <div className="min-w-0 flex-1">
                        <div className="hidden items-center justify-between gap-2 sm:flex">
                          <p className="text-xs font-bold text-[#0F291E]">
                            Persentase Kehadiran Guru
                          </p>
                          {dailySummary.trendText && (
                            <p
                              className={`text-xs font-semibold tabular-nums ${
                                dailySummary.trendTone === 'up'
                                  ? 'text-emerald-700'
                                  : dailySummary.trendTone === 'down'
                                    ? 'text-amber-600'
                                    : 'text-[#4B6B5C]'
                              }`}
                            >
                              {dailySummary.trendText}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-4 gap-2 sm:mt-2.5">
                          {[
                            { label: 'Hadir', count: dailySummary.hadir, bar: 'bg-emerald-600' },
                            { label: 'Sakit', count: dailySummary.sakit, bar: 'bg-amber-500' },
                            { label: 'Izin', count: dailySummary.izin, bar: 'bg-sky-600' },
                            { label: 'Alpha', count: dailySummary.alpha, bar: 'bg-rose-600' },
                          ].map((st) => {
                            const stPct =
                              dailySummary.totalCount > 0
                                ? Math.round((st.count / Math.max(dailySummary.totalCount, 1)) * 100)
                                : 0;
                            return (
                              <div key={st.label}>
                                <div className="flex items-center gap-1.5">
                                  <span className={`h-1 w-3 rounded-full ${st.bar}`} />
                                  <span className="text-[11px] font-medium text-[#4B6B5C]">
                                    {st.label}
                                  </span>
                                </div>
                                <p className="mt-0.5 font-display text-sm font-bold text-[#0F291E] tabular-nums sm:text-base">
                                  {fmtCount(st.count)}
                                  {st.count > 0 && (
                                    <span className="ml-1 text-[10px] font-semibold text-[#6B8A7B] sm:text-[11px]">
                                      ({stPct}%)
                                    </span>
                                  )}
                                </p>
                              </div>
                            );
                          })}
                        </div>

                        <p className="mt-2 border-t border-[#F1F6F3] pt-1.5 text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                          {dailySummary.absentCount === 0
                            ? dailySummary.unfilledCount === 0
                              ? `Seluruh ${dailySummary.totalCount} kelas berjalan normal bersama guru utama.`
                              : `${dailySummary.hadir} kelas sudah terisi Hadir · ${dailySummary.unfilledCount} kelas belum diisi.`
                            : `Berhalangan (${dailySummary.absentCount} kelas): ${[
                                dailySummary.subGuru > 0
                                  ? `${dailySummary.subGuru} diganti guru`
                                  : null,
                                dailySummary.subActivity > 0
                                  ? `${dailySummary.subActivity} kegiatan`
                                  : null,
                                dailySummary.unhandled > 0
                                  ? `${dailySummary.unhandled} belum ada pengganti`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}`}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {dailyRecords.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B8A7B] sm:py-10 sm:text-sm">
                  {dailyHoliday.isHoliday
                    ? `Hari Libur: ${dailyHoliday.reason}`
                    : 'Belum ada data absensi untuk tanggal ini.'}
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto sm:mt-4">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E6EFEA] text-[11px] font-semibold text-[#4B6B5C] sm:text-xs">
                        <th className="py-2 pr-2 sm:py-2.5 sm:pr-3">Kelas</th>
                        <th className="py-2 pr-2 sm:py-2.5 sm:pr-3">Guru</th>
                        <th className="py-2 pr-2 sm:py-2.5 sm:pr-3">Status</th>
                        <th className="py-2 sm:py-2.5">Pengganti / Kegiatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F6F3]">
                      {dailyRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 pr-2 font-semibold text-[#0F291E] whitespace-nowrap sm:py-2.5 sm:pr-3">
                            {r.class_name}
                          </td>
                          <td className="py-2 pr-2 text-[#0F291E] sm:py-2.5 sm:pr-3">{r.teacher_name}</td>
                          <td className="py-2 pr-2 whitespace-nowrap sm:py-2.5 sm:pr-3">
                            <span
                              className={`font-semibold ${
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
                          </td>
                          <td className="py-2 text-[#4B6B5C] sm:py-2.5">
                            {r.substitute
                              ? `${r.substitute_kind === 'kegiatan' ? '[Kegiatan] ' : ''}${r.substitute}`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {mode === 'mingguan' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E6EFEA] pb-3.5 sm:gap-3 sm:pb-4">
                <div>
                  <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Rekap Mingguan (7 Hari)</p>
                  <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-xl">
                    {formatIndonesianDate(weekStart, false)} – {formatIndonesianDate(weekEnd, false)}
                  </h2>
                </div>
                <div className="no-print flex items-center rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] p-1">
                  <button
                    type="button"
                    onClick={() => setWeekEnd(shiftIsoDate(weekEnd, -7))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E]"
                    aria-label="Minggu sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <DatePickerField
                    value={weekEnd}
                    onChange={(val) => val && setWeekEnd(val)}
                    ariaLabel="Tanggal akhir minggu"
                    className="px-2 py-1"
                  />
                  <button
                    type="button"
                    onClick={() => setWeekEnd(shiftIsoDate(weekEnd, 7))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E]"
                    aria-label="Minggu berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {weeklyRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B8A7B] sm:py-10 sm:text-sm">
                  Belum ada data absensi dalam 7 hari tersebut.
                </p>
              ) : (
                <>
                  {/* Period Summary Stats */}
                  <div className="mt-3 space-y-2 border-b border-[#E6EFEA] pb-3 sm:mt-4 sm:pb-3.5">
                    <div className="grid grid-cols-4 gap-2 text-xs">
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Kehadiran</p>
                        <p className="font-display text-sm font-bold text-emerald-700 tabular-nums sm:text-base">
                          {weeklyStats.pct}%
                          <span className="ml-1 text-[11px] font-medium text-[#6B8A7B]">
                            ({weeklyStats.totalH}/{weeklyStats.totalWH})
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Sakit</p>
                        <p className="font-display text-sm font-bold text-amber-600 tabular-nums sm:text-base">
                          {fmtCount(weeklyStats.totalS)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Izin</p>
                        <p className="font-display text-sm font-bold text-sky-700 tabular-nums sm:text-base">
                          {fmtCount(weeklyStats.totalI)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Alpha</p>
                        <p className="font-display text-sm font-bold text-rose-600 tabular-nums sm:text-base">
                          {fmtCount(weeklyStats.totalA)}
                        </p>
                      </div>
                    </div>

                    {weeklyStats.highlights.length > 0 && (
                      <div className="space-y-0.5 text-[11px] text-[#4B6B5C] sm:text-xs">
                        {weeklyStats.highlights.map((hl) => (
                          <p key={hl} className="truncate font-medium text-[#234737]">
                            {hl}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 overflow-x-auto sm:mt-4">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#E6EFEA] text-[11px] font-semibold text-[#4B6B5C] sm:text-xs">
                          <th className="py-2 pr-2 sm:py-2.5 sm:pr-3">Guru</th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Wajib Hadir">
                            WH
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Hadir">
                            H
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Sakit">
                            S
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Izin">
                            I
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Alpha">
                            A
                          </th>
                          <th className="py-2 pl-1.5 text-right whitespace-nowrap sm:py-2.5 sm:pl-2">% Hadir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F6F3] tabular-nums">
                        {weeklyRows.map((row) => (
                          <tr key={row.name}>
                            <td className="py-2 pr-2 font-semibold text-[#0F291E] sm:py-2.5 sm:pr-3">
                              {row.name}
                            </td>
                            <td className="py-2 px-1.5 text-right font-semibold text-[#4B6B5C] sm:py-2.5 sm:px-2">
                              {fmtCount(row.total)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.H > 0 ? 'font-semibold text-emerald-700' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.H)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.S > 0 ? 'font-medium text-amber-600' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.S)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.I > 0 ? 'font-medium text-sky-700' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.I)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.A > 0 ? 'font-medium text-rose-600' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.A)}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-semibold text-[#0F291E] sm:py-2.5 sm:pl-2">
                              {row.pct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2.5 text-[11px] text-[#6B8A7B]">
                      WH: Wajib Hadir · H: Hadir · S: Sakit · I: Izin · A: Alpha
                    </p>
                  </div>
                </>
              )}
            </>
          )}

          {mode === 'bulanan' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E6EFEA] pb-3.5 sm:gap-3 sm:pb-4">
                <div>
                  <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Rekap Bulanan</p>
                  <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-xl">
                    {formatIndonesianMonth(month)}
                  </h2>
                </div>
                <div className="no-print flex items-center rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] p-1">
                  <button
                    type="button"
                    onClick={() => setMonth(shiftMonthStr(month, -1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E]"
                    aria-label="Bulan sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => e.target.value && setMonth(e.target.value)}
                    className="min-w-0 bg-transparent px-1.5 py-1 text-xs font-semibold font-mono-nums text-[#0F291E] focus:outline-none sm:px-2 sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setMonth(shiftMonthStr(month, 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E]"
                    aria-label="Bulan berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {monthlyRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#6B8A7B] sm:py-10 sm:text-sm">
                  Belum ada data absensi pada bulan ini.
                </p>
              ) : (
                <>
                  {/* Period Summary Stats */}
                  <div className="mt-3 space-y-2 border-b border-[#E6EFEA] pb-3 sm:mt-4 sm:pb-3.5">
                    <div className="grid grid-cols-4 gap-2 text-xs">
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Kehadiran</p>
                        <p className="font-display text-sm font-bold text-emerald-700 tabular-nums sm:text-base">
                          {monthlyStats.pct}%
                          <span className="ml-1 text-[11px] font-medium text-[#6B8A7B]">
                            ({monthlyStats.totalH}/{monthlyStats.totalWH})
                          </span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Sakit</p>
                        <p className="font-display text-sm font-bold text-amber-600 tabular-nums sm:text-base">
                          {fmtCount(monthlyStats.totalS)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Izin</p>
                        <p className="font-display text-sm font-bold text-sky-700 tabular-nums sm:text-base">
                          {fmtCount(monthlyStats.totalI)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#4B6B5C]">Alpha</p>
                        <p className="font-display text-sm font-bold text-rose-600 tabular-nums sm:text-base">
                          {fmtCount(monthlyStats.totalA)}
                        </p>
                      </div>
                    </div>

                    {monthlyStats.highlights.length > 0 && (
                      <div className="space-y-0.5 text-[11px] text-[#4B6B5C] sm:text-xs">
                        {monthlyStats.highlights.map((hl) => (
                          <p key={hl} className="truncate font-medium text-[#234737]">
                            {hl}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 overflow-x-auto sm:mt-4">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-[#E6EFEA] text-[11px] font-semibold text-[#4B6B5C] sm:text-xs">
                          <th className="py-2 pr-2 sm:py-2.5 sm:pr-3">Guru</th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Wajib Hadir">
                            WH
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Hadir">
                            H
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Sakit">
                            S
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Izin">
                            I
                          </th>
                          <th className="py-2 px-1.5 text-right whitespace-nowrap sm:py-2.5 sm:px-2" title="Alpha">
                            A
                          </th>
                          <th className="py-2 pl-1.5 text-right whitespace-nowrap sm:py-2.5 sm:pl-2">% Hadir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F6F3] tabular-nums">
                        {monthlyRows.map((row) => (
                          <tr key={row.name}>
                            <td className="py-2 pr-2 font-semibold text-[#0F291E] sm:py-2.5 sm:pr-3">
                              {row.name}
                            </td>
                            <td className="py-2 px-1.5 text-right font-semibold text-[#4B6B5C] sm:py-2.5 sm:px-2">
                              {fmtCount(row.total)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.H > 0 ? 'font-semibold text-emerald-700' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.H)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.S > 0 ? 'font-medium text-amber-600' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.S)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.I > 0 ? 'font-medium text-sky-700' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.I)}
                            </td>
                            <td
                              className={`py-2 px-1.5 text-right sm:py-2.5 sm:px-2 ${
                                row.A > 0 ? 'font-medium text-rose-600' : 'text-[#8EA89A]'
                              }`}
                            >
                              {fmtCount(row.A)}
                            </td>
                            <td className="py-2 pl-1.5 text-right font-semibold text-[#0F291E] sm:py-2.5 sm:pl-2">
                              {row.pct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2.5 text-[11px] text-[#6B8A7B]">
                      WH: Wajib Hadir · H: Hadir · S: Sakit · I: Izin · A: Alpha
                    </p>
                  </div>
                </>
              )}
            </>
          )}

          {mode === 'honor' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E6EFEA] pb-3.5 sm:gap-3 sm:pb-4">
                <div>
                  <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                    Honor Guru Pengganti · Non-Kegiatan
                  </p>
                  <h2 className="font-display text-base font-bold text-[#0F291E] sm:text-xl">
                    {formatIndonesianMonth(month)}
                  </h2>
                </div>
                <div className="no-print flex items-center rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] p-1">
                  <button
                    type="button"
                    onClick={() => setMonth(shiftMonthStr(month, -1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E]"
                    aria-label="Bulan sebelumnya"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => e.target.value && setMonth(e.target.value)}
                    className="min-w-0 bg-transparent px-1.5 py-1 text-xs font-semibold font-mono-nums text-[#0F291E] focus:outline-none sm:px-2 sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setMonth(shiftMonthStr(month, 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B6B5C] transition-colors hover:bg-white hover:text-[#0F291E]"
                    aria-label="Bulan berikutnya"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="no-print mt-3.5 flex flex-col gap-3 rounded-xl border border-[#E6EFEA] bg-[#F8FBF9] p-3 sm:mt-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:p-3.5">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const parsed = Math.max(0, Number(honorInput) || 0);
                    await onUpdateHonor(parsed);
                    onNotify('Nominal honor per sesi disimpan', 'success');
                  }}
                  className="flex w-full items-end gap-2 sm:w-auto"
                >
                  <div className="flex-1 sm:flex-initial">
                    <label className="block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                      Tarif per Sesi Mengajar (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={honorInput}
                      onChange={(e) => setHonorInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE9E2] bg-white px-3 py-2 text-xs font-semibold font-mono-nums focus:border-emerald-500 focus:outline-none sm:w-40 sm:text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-emerald-700 sm:px-3.5 sm:text-sm"
                  >
                    Simpan Tarif
                  </button>
                </form>

                <div className="flex items-center justify-between border-t border-[#E6EFEA] pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
                  <p className="text-[11px] text-[#4B6B5C] sm:text-xs">Total Honor Bulan Ini</p>
                  <p className="font-display text-base font-bold text-emerald-700 tabular-nums sm:text-xl">
                    {formatRupiah(honorSummary.totalBudget)}
                  </p>
                </div>
              </div>

              {honorSummary.paidList.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B8A7B] sm:py-8 sm:text-sm">
                  Belum ada guru pengganti berbayar tercatat pada bulan ini.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto sm:mt-4">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-[#E6EFEA] text-[11px] font-semibold text-[#4B6B5C] sm:text-xs">
                        <th className="py-2 pr-2 sm:py-2.5 sm:pr-3">Guru Pengganti</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap sm:py-2.5 sm:px-3">Jml</th>
                        <th className="py-2 pl-2 text-right whitespace-nowrap sm:py-2.5 sm:pl-3">Total Honor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F6F3] tabular-nums">
                      {honorSummary.paidList.map((row) => (
                        <tr key={row.name}>
                          <td className="py-2 pr-2 font-semibold text-[#0F291E] sm:py-2.5 sm:pr-3">
                            <span className="inline-flex items-center gap-1.5 sm:gap-2">
                              <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 sm:h-4 sm:w-4" />
                              {row.name}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-right font-semibold text-[#0F291E] sm:py-2.5 sm:px-3">
                            {row.count}x
                          </td>
                          <td className="py-2 pl-2 text-right font-bold text-emerald-700 sm:py-2.5 sm:pl-3">
                            {formatRupiah(row.totalPay)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {honorSummary.activityList.length > 0 && (
                <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50/70 p-3 text-[11px] text-violet-950 sm:mt-5 sm:p-3.5 sm:text-xs">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <CalendarHeart className="h-4 w-4 text-violet-600" />
                    Kegiatan Non-Honor (otomatis tidak masuk perhitungan honor):
                  </p>
                  <p className="mt-1 text-violet-800">
                    {honorSummary.activityList.map((a) => `${a.name} (${a.count}x)`).join(' · ')}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* WhatsApp Recap Sender Column */}
        <div className="no-print rounded-2xl border border-[#DCE9E2] bg-white p-3.5 sm:p-5 xl:col-span-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium text-[#4B6B5C] sm:text-xs">Kirim Rekap Grup WhatsApp</p>
              <h3 className="font-display text-base font-bold text-[#0F291E] sm:text-lg">
                {mode === 'harian'
                  ? 'Rekap Harian'
                  : mode === 'mingguan'
                    ? 'Rekap Mingguan'
                    : mode === 'bulanan'
                      ? 'Rekap Bulanan'
                      : 'Rekap Honor'}
              </h3>
            </div>

            <div className="flex gap-1 rounded-xl bg-[#F1F6F3] p-1">
              <button
                type="button"
                onClick={() => setWaFormat('image')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:text-xs ${
                  waFormat === 'image' ? 'bg-white text-emerald-700 shadow-xs' : 'text-[#4B6B5C]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Gambar
              </button>
              <button
                type="button"
                onClick={() => setWaFormat('text')}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors sm:gap-1.5 sm:text-xs ${
                  waFormat === 'text' ? 'bg-white text-emerald-700 shadow-xs' : 'text-[#4B6B5C]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Teks
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#E6EFEA] bg-[#F8FBF9] px-3 py-2 text-[11px] text-[#4B6B5C] sm:text-xs">
            <span className="truncate">
              Grup:{' '}
              <strong className="text-[#0F291E]">
                {wahaConfigured
                  ? wahaGroup.groupName || wahaGroup.groupId || 'Belum dipilih'
                  : 'Belum terhubung'}
              </strong>
            </span>
            <button
              type="button"
              onClick={onGoToWahaSettings}
              className="shrink-0 font-semibold text-emerald-700 hover:underline"
            >
              Atur Notif WA
            </button>
          </div>

          {waFormat === 'image' ? (
            <div className="mt-3 space-y-3">
              {emptyImageReason ? (
                <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-[#CBE0D5] bg-[#F6FAF8] px-5 py-7 text-center sm:min-h-[260px]">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#DCE9E2] bg-white text-[#5A7A6A]">
                    {mode === 'harian' && dailyHoliday.isHoliday ? (
                      <Palmtree className="h-5 w-5 text-sky-600" />
                    ) : (
                      <ImageOff className="h-5 w-5" />
                    )}
                  </div>
                  <p className="font-display mt-3 text-sm font-bold text-[#0F291E] sm:text-base">
                    {mode === 'harian' && dailyHoliday.isHoliday
                      ? 'Hari Libur · Gambar Tidak Dibuat'
                      : 'Belum Ada Data untuk Rekap Gambar'}
                  </p>
                  <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#4B6B5C]">
                    {emptyImageReason}
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-hidden rounded-xl border border-[#DCE9E2] bg-[#F6FAF8] p-2">
                    {renderingImage ? (
                      <div className="flex h-52 items-center justify-center text-xs font-medium text-[#4B6B5C] sm:h-64">
                        Menyiapkan pratinjau gambar...
                      </div>
                    ) : previewImageUrl ? (
                      <img
                        src={previewImageUrl}
                        alt="Pratinjau gambar rekap absensi"
                        className="max-h-[19rem] w-full rounded-lg object-contain sm:max-h-[26rem]"
                      />
                    ) : (
                      <div className="flex h-36 items-center justify-center text-xs text-[#6B8A7B]">
                        Pratinjau gambar belum tersedia.
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#4B6B5C] sm:text-xs">
                      Caption Gambar (opsional)
                    </label>
                    <input
                      type="text"
                      value={waCaption}
                      onChange={(e) => setWaCaption(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] px-3 py-2 text-xs text-[#0F291E] focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!previewImageUrl || Boolean(emptyImageReason)}
                  onClick={handleDownloadPng}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE9E2] bg-white px-3 py-2 text-xs font-semibold text-[#0F291E] whitespace-nowrap hover:bg-[#F1F6F3] disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5 sm:py-2.5 sm:text-sm"
                >
                  <Download className="h-4 w-4" />
                  Unduh PNG
                </button>

                <button
                  type="button"
                  disabled={sendingWa || !previewImageUrl || Boolean(emptyImageReason)}
                  onClick={handleSendToGroup}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"
                >
                  <Send className="h-4 w-4" />
                  {sendingWa ? 'Mengirim...' : 'Kirim Gambar WA'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {(mode === 'bulanan' || mode === 'honor') && (
                <label className="flex items-center gap-2 text-xs font-medium text-[#0F291E]">
                  <input
                    type="checkbox"
                    checked={includeHonorInMonthlyWa}
                    onChange={(e) => setIncludeHonorInMonthlyWa(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-600"
                  />
                  Sertakan rincian honor guru pengganti di pesan WA
                </label>
              )}

              <textarea
                rows={10}
                value={waDraft}
                onChange={(e) => setWaDraft(e.target.value)}
                className="w-full rounded-xl border border-[#DCE9E2] bg-[#F8FBF9] p-3 text-xs leading-relaxed text-[#0F291E] font-mono-nums focus:border-emerald-500 focus:bg-white focus:outline-none"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyWa}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE9E2] bg-white px-3 py-2 text-xs font-semibold text-[#0F291E] hover:bg-[#F1F6F3] sm:px-3.5 sm:py-2.5 sm:text-sm"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Tersalin' : 'Salin Teks'}
                </button>

                <button
                  type="button"
                  disabled={sendingWa}
                  onClick={handleSendToGroup}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"
                >
                  <Send className="h-4 w-4" />
                  {sendingWa ? 'Mengirim...' : 'Kirim Teks WA'}
                </button>
              </div>
            </div>
          )}

          {!wahaConfigured && (
            <p className="mt-2.5 text-[11px] text-amber-700 sm:text-xs">
              Notif WA belum aktif di server. Anda tetap dapat mengunduh PNG atau menyalin teks di atas.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

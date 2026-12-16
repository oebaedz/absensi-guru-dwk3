import type { AttendanceRecord, HolidayRecord, InstitutionSettings } from '../types/attendance.ts';

export const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', "Jum'at", 'Sabtu'];

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function getDayOfWeekFromIso(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatDateDdMmYyyy(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export function formatIndonesianDate(dateStr: string, withWeekday = true): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const monthName = MONTH_NAMES_ID[m - 1] ?? String(m).padStart(2, '0');
  const formatted = `${String(d).padStart(2, '0')} ${monthName} ${y}`;
  if (!withWeekday) return formatted;
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  const dayName = DAY_NAMES_ID[dateObj.getUTCDay()];
  return `${dayName}, ${formatted}`;
}

export function formatIndonesianMonth(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  const monthName = MONTH_NAMES_ID[m - 1];
  return monthName ? `${monthName} ${y}` : monthStr;
}

export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function isHolidayDate(
  dateStr: string,
  holidays: HolidayRecord[],
  weeklyOffDays: number[]
): { isHoliday: boolean; reason: string; kind: 'weekly' | 'khusus' | null } {
  const custom = holidays.find((h) => h.date === dateStr);
  if (custom) {
    return { isHoliday: true, reason: custom.title, kind: 'khusus' };
  }
  const dow = getDayOfWeekFromIso(dateStr);
  if (weeklyOffDays.includes(dow)) {
    return { isHoliday: true, reason: `Libur Rutin (${DAY_NAMES_ID[dow]})`, kind: 'weekly' };
  }
  return { isHoliday: false, reason: '', kind: null };
}

export function buildDailyRecapText(params: {
  date: string;
  records: AttendanceRecord[];
  institution: InstitutionSettings;
  holidayReason?: string;
}): string {
  const { date, records, institution, holidayReason } = params;
  const header = `*REKAP ABSENSI HARIAN GURU*\n*${institution.name}* · ${institution.subtitle}\nTanggal: ${formatIndonesianDate(date)}`;

  if (records.length === 0) {
    if (holidayReason) {
      return `${header}\n\nStatus Hari Ini: *${holidayReason}*`;
    }
    return `${header}\n\nBelum ada data absensi tercatat untuk tanggal ini.`;
  }

  const hadir = records.filter((r) => r.status === 'Hadir');
  const sakit = records.filter((r) => r.status === 'Sakit');
  const izin = records.filter((r) => r.status === 'Izin');
  const alpha = records.filter((r) => r.status === 'Alpha');
  const pct = Math.round((hadir.length / records.length) * 100);

  const lines: string[] = [
    header,
    '',
    `Ringkasan (${records.length} kelas · ${pct}% Hadir):`,
    `- Hadir: ${hadir.length}`,
    `- Izin: ${izin.length}`,
    `- Sakit: ${sakit.length}`,
    `- Alpha: ${alpha.length}`,
  ];

  const absent = records.filter((r) => r.status !== 'Hadir');
  if (absent.length > 0) {
    lines.push('', '*Rincian Guru Berhalangan:*');
    for (const item of absent) {
      const subLabel =
        item.substitute_kind === 'kegiatan'
          ? `Kegiatan: ${item.substitute || '-'}`
          : `Pengganti: ${item.substitute || '-'}`;
      lines.push(`- Kelas ${item.class_name} (${item.teacher_name}): *${item.status}* -> ${subLabel}`);
    }
  } else {
    lines.push('', 'Alhamdulillah, seluruh guru hadir mengajar hari ini.');
  }

  return lines.join('\n');
}

export function buildWeeklyRecapText(params: {
  startDate: string;
  endDate: string;
  records: AttendanceRecord[];
  institution: InstitutionSettings;
}): string {
  const { startDate, endDate, records, institution } = params;
  const header = `*REKAP ABSENSI MINGGUAN GURU*\n*${institution.name}* · ${institution.subtitle}\nPeriode: ${formatIndonesianDate(startDate, false)} s/d ${formatIndonesianDate(endDate, false)}`;

  const filtered = records.filter((r) => r.date >= startDate && r.date <= endDate);
  if (filtered.length === 0) {
    return `${header}\n\nBelum ada data absensi pada rentang minggu ini.`;
  }

  const total = filtered.length;
  const hadirCount = filtered.filter((r) => r.status === 'Hadir').length;
  const pct = Math.round((hadirCount / total) * 100);

  const byTeacher = new Map<string, { H: number; S: number; I: number; A: number }>();
  const subCounts = new Map<string, number>();

  for (const r of filtered) {
    const cur = byTeacher.get(r.teacher_name) || { H: 0, S: 0, I: 0, A: 0 };
    if (r.status === 'Hadir') cur.H++;
    else if (r.status === 'Sakit') cur.S++;
    else if (r.status === 'Izin') cur.I++;
    else cur.A++;
    byTeacher.set(r.teacher_name, cur);

    if (r.substitute && r.substitute_kind !== 'kegiatan') {
      subCounts.set(r.substitute, (subCounts.get(r.substitute) || 0) + 1);
    }
  }

  const lines: string[] = [
    header,
    '',
    `Total Pertemuan: ${total} sesi (${pct}% Hadir)`,
    '',
    '*Kehadiran Per Guru:*',
  ];

  Array.from(byTeacher.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'id'))
    .forEach(([name, st]) => {
      const tTotal = st.H + st.S + st.I + st.A;
      const tPct = tTotal ? Math.round((st.H / tTotal) * 100) : 0;
      lines.push(`- ${name}: WH:${tTotal} H:${st.H} S:${st.S} I:${st.I} A:${st.A} (${tPct}%)`);
    });

  if (subCounts.size > 0) {
    lines.push('', '*Guru Pengganti Aktif:*');
    Array.from(subCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, count]) => {
        lines.push(`- ${name}: ${count}x menggantikan`);
      });
  }

  return lines.join('\n');
}

export function buildMonthlyRecapText(params: {
  month: string; // YYYY-MM
  records: AttendanceRecord[];
  institution: InstitutionSettings;
  honorNominal: number;
  includeHonor: boolean;
}): string {
  const { month, records, institution, honorNominal, includeHonor } = params;
  const header = `*REKAP ABSENSI BULANAN GURU*\n*${institution.name}* · ${institution.subtitle}\nBulan: ${formatIndonesianMonth(month)}`;

  const filtered = records.filter((r) => r.date.startsWith(month));
  if (filtered.length === 0) {
    return `${header}\n\nBelum ada data absensi pada bulan ini.`;
  }

  const hadirCount = filtered.filter((r) => r.status === 'Hadir').length;
  const pct = Math.round((hadirCount / filtered.length) * 100);

  const byTeacher = new Map<string, { H: number; S: number; I: number; A: number }>();
  const subCounts = new Map<string, number>();

  for (const r of filtered) {
    const cur = byTeacher.get(r.teacher_name) || { H: 0, S: 0, I: 0, A: 0 };
    if (r.status === 'Hadir') cur.H++;
    else if (r.status === 'Sakit') cur.S++;
    else if (r.status === 'Izin') cur.I++;
    else cur.A++;
    byTeacher.set(r.teacher_name, cur);

    if (r.substitute && r.substitute_kind !== 'kegiatan') {
      subCounts.set(r.substitute, (subCounts.get(r.substitute) || 0) + 1);
    }
  }

  const lines: string[] = [
    header,
    '',
    `Total Tercatat: ${filtered.length} sesi (${pct}% Hadir)`,
    '',
    '*Rekap Kehadiran Guru:*',
  ];

  Array.from(byTeacher.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'id'))
    .forEach(([name, st]) => {
      const tTotal = st.H + st.S + st.I + st.A;
      const tPct = tTotal ? Math.round((st.H / tTotal) * 100) : 0;
      lines.push(`- ${name}: WH:${tTotal} H:${st.H} S:${st.S} I:${st.I} A:${st.A} (${tPct}%)`);
    });

  if (includeHonor && subCounts.size > 0) {
    lines.push('', `*Honor Guru Pengganti (${formatRupiah(honorNominal)}/sesi):*`);
    let grandTotal = 0;
    Array.from(subCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, count]) => {
        const pay = count * honorNominal;
        grandTotal += pay;
        lines.push(`- ${name}: ${count}x -> ${formatRupiah(pay)}`);
      });
    lines.push(`Total Honor Pengganti: *${formatRupiah(grandTotal)}*`);
  }

  return lines.join('\n');
}

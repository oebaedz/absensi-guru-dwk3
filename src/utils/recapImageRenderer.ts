import type { AttendanceRecord, AttendanceStatus, InstitutionSettings, Schedule } from '../types/attendance.ts';
import { formatIndonesianDate } from './formatters.ts';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

async function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function drawInstitutionHeader(
  ctx: CanvasRenderingContext2D,
  institution: InstitutionSettings,
  title: string,
  subtitleLine: string,
  x: number,
  y: number,
  w: number
) {
  // Header card
  drawRoundedRect(ctx, x, y, w, 108, 20);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DCE9E2';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Logo or Initial badge
  const logoImg = await loadImageSafe(institution.logoDataUrl);
  const logoX = x + 22;
  const logoY = y + 22;
  const logoSize = 64;

  ctx.save();
  drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 16);
  ctx.clip();
  if (logoImg) {
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
  } else {
    const grad = ctx.createLinearGradient(logoX, logoY, logoX + logoSize, logoY + logoSize);
    grad.addColorStop(0, '#10B981');
    grad.addColorStop(1, '#0D9488');
    ctx.fillStyle = grad;
    ctx.fillRect(logoX, logoY, logoSize, logoSize);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(institution.name.slice(0, 1).toUpperCase(), logoX + logoSize / 2, logoY + logoSize / 2 + 1);
  }
  ctx.restore();

  // Text block
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#4B6B5C';
  ctx.font = '600 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    truncateText(ctx, `${institution.name} · ${institution.subtitle}`, w - 130),
    logoX + logoSize + 18,
    y + 38
  );

  ctx.fillStyle = '#0F291E';
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, title, w - 130), logoX + logoSize + 18, y + 66);

  ctx.fillStyle = '#059669';
  ctx.font = '600 15px "DM Sans", system-ui, sans-serif';
  ctx.fillText(truncateText(ctx, subtitleLine, w - 130), logoX + logoSize + 18, y + 90);
}

const STATUS_STYLE: Record<AttendanceStatus, { bg: string; fg: string; border: string }> = {
  Hadir: { bg: '#059669', fg: '#FFFFFF', border: '#059669' },
  Sakit: { bg: '#F59E0B', fg: '#FFFFFF', border: '#F59E0B' },
  Izin: { bg: '#0284C7', fg: '#FFFFFF', border: '#0284C7' },
  Alpha: { bg: '#E11D48', fg: '#FFFFFF', border: '#E11D48' },
};

export async function renderDailyRecapImage(params: {
  date: string;
  records: AttendanceRecord[];
  schedules: Schedule[];
  allAttendances?: AttendanceRecord[];
  institution: InstitutionSettings;
  holidayReason?: string;
}): Promise<string> {
  const { date, records, schedules, allAttendances, institution, holidayReason } = params;

  // Build unified card items matching AttendanceTab
  const recordByClass = new Map<string, AttendanceRecord>();
  for (const r of records) recordByClass.set(r.class_name, r);

  const classNames = new Set<string>([
    ...schedules.map((s) => s.class_name),
    ...records.map((r) => r.class_name),
  ]);
  const sortedClasses = Array.from(classNames).sort((a, b) => a.localeCompare(b, 'id'));
  const scheduleByClass = new Map<string, Schedule>();
  for (const s of schedules) scheduleByClass.set(s.class_name, s);

  const items = sortedClasses.map((cls) => {
    const rec = recordByClass.get(cls);
    const sch = scheduleByClass.get(cls);
    return {
      class_name: cls,
      teacher_name: rec?.teacher_name || sch?.teacher_name || '-',
      status: rec?.status || null,
      substitute: rec?.substitute || '',
      substitute_kind: rec?.substitute_kind || '',
    };
  });

  const width = 1040;
  const pad = 32;
  const contentW = width - pad * 2;
  const headerH = 108;
  const isHolidayEmpty = Boolean(holidayReason && records.length === 0);
  const summaryH = isHolidayEmpty ? 0 : 158;

  const cols = 2;
  const gap = 16;
  const cardW = (contentW - gap) / cols;
  const cardH = 158;
  const rows = isHolidayEmpty ? 0 : Math.max(1, Math.ceil(items.length / cols));
  const bodyH = isHolidayEmpty ? 200 : rows * cardH + Math.max(0, rows - 1) * gap;
  const height =
    pad + headerH + (isHolidayEmpty ? 18 : 18 + summaryH + 18) + bodyH + 44;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung browser');
  ctx.scale(scale, scale);

  // Canvas Background
  ctx.fillStyle = '#F6FAF8';
  ctx.fillRect(0, 0, width, height);

  // Header
  await drawInstitutionHeader(
    ctx,
    institution,
    'Rekap Absensi Harian Guru',
    formatIndonesianDate(date),
    pad,
    pad,
    contentW
  );

  // Attendance Summary & Donut Chart Card (omitted on pure holiday)
  const summaryY = pad + headerH + 18;
  if (!isHolidayEmpty) {
    drawRoundedRect(ctx, pad, summaryY, contentW, summaryH, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE9E2';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const totalScheduleCount = Math.max(items.length, records.length);
    const recordedCount = items.filter((i) => i.status !== null).length;
    const unfilledCount = Math.max(0, totalScheduleCount - recordedCount);
    const hadirN = records.filter((r) => r.status === 'Hadir').length;
    const sakitN = records.filter((r) => r.status === 'Sakit').length;
    const izinN = records.filter((r) => r.status === 'Izin').length;
    const alphaN = records.filter((r) => r.status === 'Alpha').length;
    const denom = Math.max(totalScheduleCount, 1);
    const hadirPct = totalScheduleCount > 0 ? Math.round((hadirN / denom) * 100) : 0;

    // Calculate 7-day rolling baseline (prior 7 calendar days with attendance data)
    let trendText = `${recordedCount}/${totalScheduleCount} kelas terisi`;
    let trendColor = '#4B6B5C';
    if (allAttendances && allAttendances.length > 0 && recordedCount > 0) {
      const [y, m, d] = date.split('-').map(Number);
      if (y && m && d) {
        const endDt = new Date(Date.UTC(y, m - 1, d - 1));
        const startDt = new Date(Date.UTC(y, m - 1, d - 7));
        const startIso = startDt.toISOString().slice(0, 10);
        const endIso = endDt.toISOString().slice(0, 10);
        const prevRecords = allAttendances.filter(
          (a) => a.date >= startIso && a.date <= endIso
        );
        if (prevRecords.length > 0) {
          const prevHadir = prevRecords.filter((a) => a.status === 'Hadir').length;
          const prevPct = Math.round((prevHadir / prevRecords.length) * 100);
          const diff = hadirPct - prevPct;
          if (diff > 0) {
            trendText = `+${diff}% vs rata-rata 7 hari (${prevPct}%)`;
            trendColor = '#059669';
          } else if (diff < 0) {
            trendText = `${diff}% vs rata-rata 7 hari (${prevPct}%)`;
            trendColor = '#D97706';
          } else {
            trendText = `Sama dengan rata-rata 7 hari (${prevPct}%)`;
            trendColor = '#059669';
          }
        }
      }
    }

    // Donut / Pie Chart on Left
    const cx = pad + 82;
    const cy = summaryY + summaryH / 2;
    const outerR = 54;
    const innerR = 35;

    const slices = [
      { value: hadirN, color: '#059669' },
      { value: sakitN, color: '#F59E0B' },
      { value: izinN, color: '#0284C7' },
      { value: alphaN, color: '#E11D48' },
      { value: unfilledCount, color: '#E2E8F0' },
    ].filter((s) => s.value > 0);

    if (slices.length === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
      ctx.arc(cx, cy, innerR, Math.PI * 2, 0, true);
      ctx.fillStyle = '#E8F2EC';
      ctx.fill();
    } else {
      const totalVal = slices.reduce((acc, s) => acc + s.value, 0);
      let angle = -Math.PI / 2;
      const gapAngle = slices.length > 1 ? 0.035 : 0;

      for (const sl of slices) {
        const sweep = (sl.value / totalVal) * Math.PI * 2;
        const startA = angle + gapAngle / 2;
        const endA = angle + sweep - gapAngle / 2;
        if (endA > startA) {
          ctx.beginPath();
          ctx.arc(cx, cy, outerR, startA, endA);
          ctx.arc(cx, cy, innerR, endA, startA, true);
          ctx.closePath();
          ctx.fillStyle = sl.color;
          ctx.fill();
        }
        angle += sweep;
      }
    }

    // Center percentage inside Donut
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0F291E';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${hadirPct}%`, cx, cy - 6);
    ctx.fillStyle = '#4B6B5C';
    ctx.font = '600 11px "DM Sans", system-ui, sans-serif';
    ctx.fillText('Hadir', cx, cy + 14);

    // Right Panel inside Summary Card
    const rightX = pad + 162;
    const rightW = contentW - 182;

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0F291E';
    ctx.font = '700 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Ringkasan Kehadiran Guru', rightX, summaryY + 32);

    ctx.textAlign = 'right';
    ctx.fillStyle = trendColor;
    ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
    ctx.fillText(trendText, rightX + rightW, summaryY + 32);

    // 4 Status Columns with color indicator & share
    const statItems = [
      { label: 'Hadir', count: hadirN, color: '#059669' },
      { label: 'Sakit', count: sakitN, color: '#F59E0B' },
      { label: 'Izin', count: izinN, color: '#0284C7' },
      { label: 'Alpha', count: alphaN, color: '#E11D48' },
    ];
    const colW = rightW / 4;
    const statTopY = summaryY + 54;

    statItems.forEach((st, sIdx) => {
      const sx = rightX + sIdx * colW;
      // Top small color bar
      drawRoundedRect(ctx, sx, statTopY, 24, 4, 2);
      ctx.fillStyle = st.color;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#4B6B5C';
      ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
      ctx.fillText(st.label, sx + 32, statTopY + 6);

      const stPct = totalScheduleCount > 0 ? Math.round((st.count / denom) * 100) : 0;
      ctx.fillStyle = st.count > 0 ? '#0F291E' : '#94A3B8';
      ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
      const valStr = st.count === 0 ? '-' : String(st.count);
      ctx.fillText(valStr, sx, statTopY + 36);

      if (st.count > 0) {
        const numW = ctx.measureText(valStr).width;
        ctx.fillStyle = '#6B8A7B';
        ctx.font = '600 12px "JetBrains Mono", monospace';
        ctx.fillText(`(${stPct}%)`, sx + numW + 6, statTopY + 35);
      }
    });

    // Bottom Divider & Absent Class Handling Line
    const divY = summaryY + 114;
    ctx.strokeStyle = '#E6EFEA';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(rightX, divY);
    ctx.lineTo(rightX + rightW, divY);
    ctx.stroke();

    const absentItems = items.filter((i) => i.status && i.status !== 'Hadir');
    const subGuruCount = absentItems.filter(
      (i) => i.substitute_kind !== 'kegiatan' && Boolean(i.substitute)
    ).length;
    const subActivityCount = absentItems.filter(
      (i) => i.substitute_kind === 'kegiatan' && Boolean(i.substitute)
    ).length;
    const unhandledCount = absentItems.filter((i) => !i.substitute).length;

    let handlingText = '';
    let handlingColor = '#4B6B5C';
    if (recordedCount === 0) {
      handlingText = `Belum ada absensi tercatat dari ${totalScheduleCount} kelas terjadwal`;
    } else if (absentItems.length === 0 && unfilledCount === 0) {
      handlingText = `Seluruh ${totalScheduleCount} kelas berjalan normal bersama guru utama`;
      handlingColor = '#059669';
    } else if (absentItems.length === 0) {
      handlingText = `${hadirN} kelas sudah terisi Hadir · ${unfilledCount} kelas belum diisi`;
    } else {
      const parts: string[] = [];
      if (subGuruCount > 0) parts.push(`${subGuruCount} diganti guru`);
      if (subActivityCount > 0) parts.push(`${subActivityCount} kegiatan`);
      if (unhandledCount > 0) parts.push(`${unhandledCount} belum ada pengganti`);
      handlingText = `Kelas berhalangan (${absentItems.length}): ${parts.join(' · ')}`;
      handlingColor = unhandledCount > 0 ? '#D97706' : '#065F46';
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = handlingColor;
    ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, handlingText, rightW), rightX, summaryY + 139);
  }

  // Body: Holiday card or Attendance cards matching AttendanceTab
  const bodyY = isHolidayEmpty ? summaryY : summaryY + summaryH + 18;
  if (isHolidayEmpty) {
    drawRoundedRect(ctx, pad, bodyY, contentW, 180, 20);
    ctx.fillStyle = '#F0F9FF';
    ctx.fill();
    ctx.strokeStyle = '#BAE6FD';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0F291E';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(holidayReason || 'Hari Libur', width / 2, bodyY + 84);
    ctx.fillStyle = '#4B6B5C';
    ctx.font = '500 15px "DM Sans", system-ui, sans-serif';
    ctx.fillText('Tidak ada jadwal absensi wajib pada tanggal ini.', width / 2, bodyY + 114);
  } else {
    const statuses: AttendanceStatus[] = ['Hadir', 'Sakit', 'Izin', 'Alpha'];
    items.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = pad + col * (cardW + gap);
      const cy = bodyY + row * (cardH + gap);

      drawRoundedRect(ctx, cx, cy, cardW, cardH, 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = item.status ? '#CBE3D6' : '#DCE9E2';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Top Row: Teacher Name (left) + Class Name (right, baseline-aligned)
      const classLabel = `Kelas ${item.class_name}`;
      ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
      const classLabelW = ctx.measureText(classLabel).width;

      ctx.textAlign = 'right';
      ctx.fillStyle = '#047857';
      ctx.fillText(classLabel, cx + cardW - 18, cy + 35);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0F291E';
      ctx.font = '700 19px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(
        truncateText(ctx, item.teacher_name, cardW - 36 - classLabelW - 14),
        cx + 18,
        cy + 36
      );

      // 4 Status Buttons (exact AttendanceTab style)
      const btnGap = 8;
      const btnW = (cardW - 36 - btnGap * 3) / 4;
      const btnY = cy + 54;
      const btnH = 42;
      statuses.forEach((st, sIdx) => {
        const bx = cx + 18 + sIdx * (btnW + btnGap);
        const isActive = item.status === st;
        const style = STATUS_STYLE[st];

        drawRoundedRect(ctx, bx, btnY, btnW, btnH, 11);
        ctx.fillStyle = isActive ? style.bg : '#F8FBF9';
        ctx.fill();
        ctx.strokeStyle = isActive ? style.border : '#E6EFEA';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isActive ? style.fg : '#355646';
        ctx.font = '700 13px "DM Sans", system-ui, sans-serif';
        ctx.fillText(st, bx + btnW / 2, btnY + btnH / 2 + 1);
      });

      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';

      // Bottom Row: Substitute/Activity bar, teaching note, or unfilled note
      if (item.status && item.status !== 'Hadir') {
        const subY = cy + 108;
        drawRoundedRect(ctx, cx + 18, subY, cardW - 36, 32, 10);
        ctx.fillStyle = item.substitute_kind === 'kegiatan' ? '#F5F3FF' : '#F4F9F6';
        ctx.fill();

        ctx.fillStyle = item.substitute_kind === 'kegiatan' ? '#5B21B6' : '#065F46';
        ctx.font = '700 13px "DM Sans", system-ui, sans-serif';
        const prefix = item.substitute_kind === 'kegiatan' ? 'Kegiatan: ' : 'Pengganti: ';
        ctx.fillText(
          truncateText(ctx, `${prefix}${item.substitute || '-'}`, cardW - 56),
          cx + 30,
          subY + 21
        );
      } else if (item.status === 'Hadir') {
        ctx.fillStyle = '#059669';
        ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
        ctx.fillText('Mengajar sesuai jadwal', cx + 18, cy + 130);
      } else {
        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
        ctx.fillText('Belum diisi', cx + 18, cy + 130);
      }
    });
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6B8A7B';
  ctx.font = '500 12px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`${institution.name} · ${institution.subtitle}`, width / 2, height - 16);

  return canvas.toDataURL('image/png');
}

export async function renderTableRecapImage(params: {
  title: string;
  subtitle: string;
  institution: InstitutionSettings;
  kpis: Array<{ label: string; value: string; accent?: string }>;
  highlights?: string[];
  columns: string[];
  rows: string[][];
}): Promise<string> {
  const { title, subtitle, institution, kpis, highlights = [], columns, rows } = params;
  const width = 1040;
  const pad = 32;
  const contentW = width - pad * 2;
  const headerH = 108;
  const kpiH = 84;
  const highlightH = highlights.length > 0 ? 22 + highlights.length * 22 : 0;
  const rowH = 42;
  const tableHeaderH = 44;
  const visibleRows = rows.slice(0, 35);
  const tableH = tableHeaderH + Math.max(1, visibleRows.length) * rowH + 16;
  const height =
    pad +
    headerH +
    18 +
    kpiH +
    (highlightH > 0 ? 14 + highlightH : 0) +
    18 +
    tableH +
    44;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak didukung browser');
  ctx.scale(scale, scale);

  ctx.fillStyle = '#F6FAF8';
  ctx.fillRect(0, 0, width, height);

  await drawInstitutionHeader(ctx, institution, title, subtitle, pad, pad, contentW);

  // KPI strip
  const kpiY = pad + headerH + 18;
  const kpiGap = 14;
  const kpiW = (contentW - kpiGap * (kpis.length - 1)) / Math.max(1, kpis.length);
  kpis.forEach((k, idx) => {
    const kx = pad + idx * (kpiW + kpiGap);
    drawRoundedRect(ctx, kx, kpiY, kpiW, kpiH, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE9E2';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#4B6B5C';
    ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, k.label, kpiW - 28), kx + 16, kpiY + 30);

    ctx.fillStyle = k.accent || '#0F291E';
    ctx.font = '800 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, k.value, kpiW - 28), kx + 16, kpiY + 62);
  });

  // Optional highlights strip
  let nextY = kpiY + kpiH;
  if (highlights.length > 0) {
    const hlY = nextY + 14;
    drawRoundedRect(ctx, pad, hlY, contentW, highlightH, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE9E2';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    highlights.forEach((line, idx) => {
      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 0 ? '#065F46' : '#355646';
      ctx.font = '600 13px "DM Sans", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, line, contentW - 36), pad + 18, hlY + 24 + idx * 22);
    });

    nextY = hlY + highlightH;
  }

  // Table card
  const tableY = nextY + 18;
  drawRoundedRect(ctx, pad, tableY, contentW, tableH, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#DCE9E2';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const firstColW = contentW * 0.34;
  const otherColW = (contentW - 40 - firstColW) / Math.max(1, columns.length - 1);

  // Table headers
  ctx.fillStyle = '#4B6B5C';
  ctx.font = '700 13px "DM Sans", system-ui, sans-serif';
  columns.forEach((col, cIdx) => {
    if (cIdx === 0) {
      ctx.textAlign = 'left';
      ctx.fillText(col, pad + 20, tableY + 30);
    } else {
      ctx.textAlign = 'right';
      const cx = pad + 20 + firstColW + cIdx * otherColW;
      ctx.fillText(col, cx, tableY + 30);
    }
  });

  ctx.strokeStyle = '#E6EFEA';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pad + 16, tableY + tableHeaderH);
  ctx.lineTo(pad + contentW - 16, tableY + tableHeaderH);
  ctx.stroke();

  if (visibleRows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6B8A7B';
    ctx.font = '500 14px "DM Sans", system-ui, sans-serif';
    ctx.fillText('Belum ada data pada periode ini.', width / 2, tableY + tableHeaderH + 28);
  } else {
    visibleRows.forEach((row, rIdx) => {
      const ry = tableY + tableHeaderH + rIdx * rowH;
      if (rIdx % 2 === 1) {
        ctx.fillStyle = '#F9FCFA';
        ctx.fillRect(pad + 8, ry + 2, contentW - 16, rowH - 4);
      }
      row.forEach((cell, cIdx) => {
        if (cIdx === 0) {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#0F291E';
          ctx.font = '700 14px "DM Sans", system-ui, sans-serif';
          ctx.fillText(truncateText(ctx, cell, firstColW - 12), pad + 20, ry + 27);
        } else {
          ctx.textAlign = 'right';
          ctx.fillStyle =
            cell === '-' ? '#94A3B8' : cIdx === row.length - 1 ? '#059669' : '#1E3A2F';
          ctx.font = '600 14px "JetBrains Mono", monospace';
          const cx = pad + 20 + firstColW + cIdx * otherColW;
          ctx.fillText(cell, cx, ry + 27);
        }
      });
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6B8A7B';
  ctx.font = '500 12px "DM Sans", system-ui, sans-serif';
  ctx.fillText(`${institution.name} · ${institution.subtitle}`, width / 2, height - 16);

  return canvas.toDataURL('image/png');
}

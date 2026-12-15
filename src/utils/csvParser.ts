import type {
  AppBootstrapData,
  AttendanceStatus,
  ParsedCsvSummary,
  SubstituteKind,
  TeacherKind,
} from '../types/attendance.ts';

const ACTIVITY_KEYWORDS = ['praktek', 'sholat', 'upacara', 'lomba', 'murojaah', 'libur', 'kegiatan', 'rapat'];

function isLikelyActivity(name: string): boolean {
  const lower = name.toLowerCase();
  return ACTIVITY_KEYWORDS.some((kw) => lower.includes(kw));
}

function normalizeStatus(raw: string): AttendanceStatus {
  const val = raw.trim().toLowerCase();
  if (val === 'hadir') return 'Hadir';
  if (val === 'sakit') return 'Sakit';
  if (val === 'izin') return 'Izin';
  if (val === 'alpha' || val === 'alpa') return 'Alpha';
  return 'Hadir';
}

export function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCanvaCsv(csvText: string): ParsedCsvSummary {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return {
      teachers: [],
      classes: [],
      schedules: [],
      attendances: [],
      stats: {
        totalRawRows: 0,
        teacherCount: 0,
        activityCount: 0,
        classCount: 0,
        scheduleCount: 0,
        attendanceCount: 0,
        duplicatesRemoved: 0,
        autoDetectedTeachers: [],
        dateRange: null,
      },
    };
  }

  const headerCols = parseCsvLine(lines[0]).map((c) => c.toLowerCase());
  const colIdx = {
    type: headerCols.indexOf('type'),
    name: headerCols.indexOf('name'),
    class_name: headerCols.indexOf('class_name'),
    teacher_name: headerCols.indexOf('teacher_name'),
    day: headerCols.indexOf('day'),
    date: headerCols.indexOf('date'),
    status: headerCols.indexOf('status'),
    substitute: headerCols.indexOf('substitute'),
  };

  const teacherMap = new Map<string, TeacherKind>();
  const explicitTeachers = new Set<string>();
  const classSet = new Set<string>();
  const scheduleMap = new Map<string, { class_name: string; teacher_name: string; day: string }>();
  const attendanceMap = new Map<
    string,
    {
      date: string;
      class_name: string;
      teacher_name: string;
      status: AttendanceStatus;
      substitute: string;
      substitute_kind: SubstituteKind;
    }
  >();

  let duplicatesRemoved = 0;
  let totalRawRows = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const type = (cols[colIdx.type >= 0 ? colIdx.type : 0] || '').toLowerCase();
    if (!type) continue;
    totalRawRows++;

    const name = (cols[colIdx.name >= 0 ? colIdx.name : 1] || '').trim();
    const className = (cols[colIdx.class_name >= 0 ? colIdx.class_name : 2] || '').trim();
    const teacherName = (cols[colIdx.teacher_name >= 0 ? colIdx.teacher_name : 3] || '').trim();
    const day = (cols[colIdx.day >= 0 ? colIdx.day : 4] || 'Semua').trim() || 'Semua';
    const date = (cols[colIdx.date >= 0 ? colIdx.date : 5] || '').trim();
    const statusRaw = (cols[colIdx.status >= 0 ? colIdx.status : 6] || '').trim();
    const substitute = (cols[colIdx.substitute >= 0 ? colIdx.substitute : 7] || '').trim();

    if (type === 'teacher' && name) {
      explicitTeachers.add(name);
      teacherMap.set(name, isLikelyActivity(name) ? 'kegiatan' : 'guru');
    } else if (type === 'class' && name) {
      classSet.add(name);
    } else if (type === 'schedule' && className && teacherName) {
      classSet.add(className);
      if (!teacherMap.has(teacherName)) {
        teacherMap.set(teacherName, isLikelyActivity(teacherName) ? 'kegiatan' : 'guru');
      }
      scheduleMap.set(className, { class_name: className, teacher_name: teacherName, day });
    } else if (type === 'attendance' && date && className) {
      classSet.add(className);
      if (teacherName && !teacherMap.has(teacherName)) {
        teacherMap.set(teacherName, isLikelyActivity(teacherName) ? 'kegiatan' : 'guru');
      }
      let subKind: SubstituteKind = '';
      if (substitute) {
        if (!teacherMap.has(substitute)) {
          teacherMap.set(substitute, isLikelyActivity(substitute) ? 'kegiatan' : 'guru');
        }
        subKind = teacherMap.get(substitute) || 'guru';
      }

      const dedupeKey = `${date}__${className}`;
      if (attendanceMap.has(dedupeKey)) {
        duplicatesRemoved++;
      }
      attendanceMap.set(dedupeKey, {
        date,
        class_name: className,
        teacher_name: teacherName,
        status: normalizeStatus(statusRaw),
        substitute,
        substitute_kind: subKind,
      });
    }
  }

  // Re-evaluate substitute_kind after all explicit teacher rows were scanned
  const attendances = Array.from(attendanceMap.values()).map((a) => {
    if (!a.substitute) return a;
    const kind = teacherMap.get(a.substitute) || (isLikelyActivity(a.substitute) ? 'kegiatan' : 'guru');
    return { ...a, substitute_kind: kind };
  });

  const autoDetectedTeachers = Array.from(teacherMap.keys()).filter((name) => !explicitTeachers.has(name));

  const dates = attendances.map((a) => a.date).sort();
  const dateRange = dates.length > 0 ? { min: dates[0], max: dates[dates.length - 1] } : null;

  const teachers = Array.from(teacherMap.entries()).map(([name, kind]) => ({ name, kind }));
  const classes = Array.from(classSet);
  const schedules = Array.from(scheduleMap.values());

  return {
    teachers,
    classes,
    schedules,
    attendances,
    stats: {
      totalRawRows,
      teacherCount: teachers.filter((t) => t.kind === 'guru').length,
      activityCount: teachers.filter((t) => t.kind === 'kegiatan').length,
      classCount: classes.length,
      scheduleCount: schedules.length,
      attendanceCount: attendances.length,
      duplicatesRemoved,
      autoDetectedTeachers,
      dateRange,
    },
  };
}

function csvEscape(val: string): string {
  if (!val) return '';
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function exportToCanvaCsv(data: AppBootstrapData): string {
  const rows: string[] = ['type,name,class_name,teacher_name,day,date,status,substitute,value'];

  for (const t of data.teachers) {
    rows.push(['teacher', csvEscape(t.name), '', '', '', '', '', '', t.kind].join(','));
  }
  for (const c of data.classes) {
    rows.push(['class', csvEscape(c.name), '', '', '', '', '', '', ''].join(','));
  }
  for (const s of data.schedules) {
    rows.push(['schedule', '', csvEscape(s.class_name), csvEscape(s.teacher_name), csvEscape(s.day), '', '', '', ''].join(','));
  }
  for (const a of data.attendances) {
    rows.push(
      [
        'attendance',
        '',
        csvEscape(a.class_name),
        csvEscape(a.teacher_name),
        '',
        csvEscape(a.date),
        csvEscape(a.status),
        csvEscape(a.substitute),
        csvEscape(a.substitute_kind),
      ].join(',')
    );
  }

  return rows.join('\n');
}

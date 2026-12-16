import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AppBootstrapData,
  AppSettings,
  AttendanceRecord,
  AttendanceStatus,
  ClassItem,
  HolidayRecord,
  InstitutionSettings,
  ParsedCsvSummary,
  Schedule,
  SubstituteKind,
  Teacher,
  TeacherKind,
} from '../../src/types/attendance.ts';
import { parseCanvaCsv } from '../../src/utils/csvParser.ts';
import { getTodayWib } from './time.ts';
import { getWahaSessionName, isWahaConfigured } from './waha.ts';

export interface SecurityConfig {
  enabled: boolean;
  pinHash: string;
}

interface LocalDbSchema {
  teachers: Teacher[];
  classes: ClassItem[];
  schedules: Schedule[];
  attendances: AttendanceRecord[];
  holidays: HolidayRecord[];
  settings: AppSettings;
  security: SecurityConfig;
}

const DEFAULT_SECURITY: SecurityConfig = {
  enabled: false,
  pinHash: '',
};

const DEFAULT_SETTINGS: AppSettings = {
  institution: {
    name: 'Absensi Guru',
    subtitle: 'PP DWK 3, Gebangan',
    logoDataUrl: '',
  },
  honor: {
    nominal: 50000,
  },
  holidays_config: {
    weeklyOffDays: [5], // Jum'at libur default
  },
  waha: {
    groupId: '',
    groupName: '',
  },
};

function getSupabaseClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function getLocalDbPath(): string {
  return path.resolve(process.cwd(), '.local-data', 'gbg_db.json');
}

function loadSeedCsvText(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, '..', 'data', 'initial_seed.csv'),
    path.resolve(process.cwd(), 'server', 'data', 'initial_seed.csv'),
    path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'Absensi_Guru_v3_-_Data_Program_b58fb993.csv'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf8');
    }
  }
  return '';
}

function buildSeededLocalDb(): LocalDbSchema {
  const csvText = loadSeedCsvText();
  const parsed = parseCanvaCsv(csvText);
  const nowIso = new Date().toISOString();

  // Determine which teachers are currently active (in schedule or seen in Oct-Dec) vs historical
  const activeNames = new Set<string>();
  for (const s of parsed.schedules) activeNames.add(s.teacher_name);
  for (const a of parsed.attendances) {
    if (a.date >= '2026-10-01') {
      if (a.teacher_name) activeNames.add(a.teacher_name);
      if (a.substitute) activeNames.add(a.substitute);
    }
  }

  const teachers: Teacher[] = parsed.teachers.map((t) => ({
    id: crypto.randomUUID(),
    name: t.name,
    kind: t.kind,
    is_active: activeNames.size === 0 ? true : activeNames.has(t.name),
    created_at: nowIso,
  }));

  const classes: ClassItem[] = parsed.classes.map((name, idx) => ({
    id: crypto.randomUUID(),
    name,
    sort_order: idx + 1,
    created_at: nowIso,
  }));

  const schedules: Schedule[] = parsed.schedules.map((s) => ({
    id: crypto.randomUUID(),
    class_name: s.class_name,
    teacher_name: s.teacher_name,
    day: s.day || 'Semua',
    created_at: nowIso,
  }));

  const attendances: AttendanceRecord[] = parsed.attendances.map((a) => ({
    id: crypto.randomUUID(),
    date: a.date,
    class_name: a.class_name,
    teacher_name: a.teacher_name,
    status: a.status,
    substitute: a.substitute,
    substitute_kind: a.substitute_kind,
    note: '',
    created_at: nowIso,
    updated_at: nowIso,
  }));

  return {
    teachers,
    classes,
    schedules,
    attendances,
    holidays: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    security: structuredClone(DEFAULT_SECURITY),
  };
}

function readLocalDb(): LocalDbSchema {
  const dbPath = getLocalDbPath();
  if (!fs.existsSync(dbPath)) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const seeded = buildSeededLocalDb();
    fs.writeFileSync(dbPath, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }

  try {
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDbSchema>;
    return {
      teachers: parsed.teachers || [],
      classes: parsed.classes || [],
      schedules: parsed.schedules || [],
      attendances: parsed.attendances || [],
      holidays: parsed.holidays || [],
      settings: {
        institution: { ...DEFAULT_SETTINGS.institution, ...(parsed.settings?.institution || {}) },
        honor: { ...DEFAULT_SETTINGS.honor, ...(parsed.settings?.honor || {}) },
        holidays_config: { ...DEFAULT_SETTINGS.holidays_config, ...(parsed.settings?.holidays_config || {}) },
        waha: { ...DEFAULT_SETTINGS.waha, ...(parsed.settings?.waha || {}) },
      },
      security: {
        enabled: Boolean(parsed.security?.enabled),
        pinHash: typeof parsed.security?.pinHash === 'string' ? parsed.security.pinHash : '',
      },
    };
  } catch {
    const seeded = buildSeededLocalDb();
    fs.writeFileSync(dbPath, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
}

function writeLocalDb(db: LocalDbSchema): void {
  const dbPath = getLocalDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
}

async function ensureSupabaseSeeded(sb: SupabaseClient): Promise<void> {
  const { count, error } = await sb.from('gbg_teachers').select('id', { count: 'exact', head: true });
  if (error) throw new Error(`Gagal memeriksa tabel gbg_teachers di Supabase: ${error.message}`);
  if (count && count > 0) return;

  const seeded = buildSeededLocalDb();
  if (seeded.teachers.length > 0) {
    const { error: tErr } = await sb
      .from('gbg_teachers')
      .upsert(
        seeded.teachers.map((t) => ({ name: t.name, kind: t.kind, is_active: t.is_active })),
        { onConflict: 'name' }
      );
    if (tErr) throw new Error(`Gagal seeding gbg_teachers: ${tErr.message}`);
  }
  if (seeded.classes.length > 0) {
    const { error: cErr } = await sb
      .from('gbg_classes')
      .upsert(
        seeded.classes.map((c) => ({ name: c.name, sort_order: c.sort_order })),
        { onConflict: 'name' }
      );
    if (cErr) throw new Error(`Gagal seeding gbg_classes: ${cErr.message}`);
  }
  if (seeded.schedules.length > 0) {
    const { error: sErr } = await sb
      .from('gbg_schedules')
      .upsert(
        seeded.schedules.map((s) => ({ class_name: s.class_name, teacher_name: s.teacher_name, day: s.day })),
        { onConflict: 'class_name' }
      );
    if (sErr) throw new Error(`Gagal seeding gbg_schedules: ${sErr.message}`);
  }
  if (seeded.attendances.length > 0) {
    const chunkSize = 250;
    for (let i = 0; i < seeded.attendances.length; i += chunkSize) {
      const chunk = seeded.attendances.slice(i, i + chunkSize).map((a) => ({
        date: a.date,
        class_name: a.class_name,
        teacher_name: a.teacher_name,
        status: a.status,
        substitute: a.substitute,
        substitute_kind: a.substitute_kind,
        note: a.note || '',
      }));
      const { error: aErr } = await sb.from('gbg_attendances').upsert(chunk, { onConflict: 'date,class_name' });
      if (aErr) throw new Error(`Gagal seeding gbg_attendances: ${aErr.message}`);
    }
  }
}

export async function getSecurityConfig(): Promise<SecurityConfig> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return db.security;
  }
  const { data, error } = await sb
    .from('gbg_settings')
    .select('value')
    .eq('key', 'security')
    .maybeSingle();
  if (error) {
    throw new Error(`Gagal memuat pengaturan PIN dari Supabase: ${error.message}`);
  }
  const raw = (data?.value || {}) as Partial<SecurityConfig>;
  return {
    enabled: Boolean(raw.enabled),
    pinHash: typeof raw.pinHash === 'string' ? raw.pinHash : '',
  };
}

export async function saveSecurityConfig(cfg: SecurityConfig): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.security = { enabled: cfg.enabled, pinHash: cfg.pinHash };
    writeLocalDb(db);
    return;
  }
  const { error } = await sb
    .from('gbg_settings')
    .upsert(
      { key: 'security', value: { enabled: cfg.enabled, pinHash: cfg.pinHash }, updated_at: new Date().toISOString() },
      { onConflict: 'key' }
    );
  if (error) throw new Error(`Gagal menyimpan pengaturan PIN: ${error.message}`);
}

export async function getPublicInstitution(): Promise<InstitutionSettings> {
  const sb = getSupabaseClient();
  if (!sb) {
    try {
      const db = readLocalDb();
      return {
        ...DEFAULT_SETTINGS.institution,
        ...(db.settings?.institution || {}),
      };
    } catch {
      return DEFAULT_SETTINGS.institution;
    }
  }
  try {
    const { data, error } = await sb
      .from('gbg_settings')
      .select('value')
      .eq('key', 'institution')
      .maybeSingle();
    if (error || !data?.value) return DEFAULT_SETTINGS.institution;
    return {
      ...DEFAULT_SETTINGS.institution,
      ...(data.value as Partial<InstitutionSettings>),
    };
  } catch {
    return DEFAULT_SETTINGS.institution;
  }
}

export async function getBootstrapData(): Promise<AppBootstrapData> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const hasPin = Boolean(db.security.pinHash);
    return {
      teachers: db.teachers,
      classes: db.classes,
      schedules: db.schedules,
      attendances: db.attendances,
      holidays: db.holidays,
      settings: db.settings,
      meta: {
        storageMode: 'local',
        pinEnabled: db.security.enabled && hasPin,
        hasPin,
        wahaConfigured: isWahaConfigured(),
        wahaSession: getWahaSessionName(),
        todayWib: getTodayWib(),
      },
    };
  }

  await ensureSupabaseSeeded(sb);

  const [teachersRes, classesRes, schedulesRes, holidaysRes, settingsRes] = await Promise.all([
    sb.from('gbg_teachers').select('*').order('name'),
    sb.from('gbg_classes').select('*').order('sort_order').order('name'),
    sb.from('gbg_schedules').select('*').order('class_name'),
    sb.from('gbg_holidays').select('*').order('date'),
    sb.from('gbg_settings').select('*'),
  ]);

  if (teachersRes.error) throw new Error(`Gagal membaca gbg_teachers: ${teachersRes.error.message}`);
  if (classesRes.error) throw new Error(`Gagal membaca gbg_classes: ${classesRes.error.message}`);
  if (schedulesRes.error) throw new Error(`Gagal membaca gbg_schedules: ${schedulesRes.error.message}`);
  if (holidaysRes.error) throw new Error(`Gagal membaca gbg_holidays: ${holidaysRes.error.message}`);
  if (settingsRes.error) throw new Error(`Gagal membaca gbg_settings: ${settingsRes.error.message}`);

  // Fetch all attendance rows with pagination (Supabase default max 1000/page)
  const allAttendances: AttendanceRecord[] = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await sb
      .from('gbg_attendances')
      .select('*')
      .order('date', { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Gagal membaca gbg_attendances: ${error.message}`);
    if (!data || data.length === 0) break;
    allAttendances.push(...(data as AttendanceRecord[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  const settingsMap = new Map<string, unknown>();
  for (const row of settingsRes.data || []) {
    settingsMap.set(row.key as string, row.value);
  }

  const rawSec = (settingsMap.get('security') as Partial<SecurityConfig>) || {};
  const hasPin = Boolean(typeof rawSec.pinHash === 'string' && rawSec.pinHash);
  const pinEnabled = Boolean(rawSec.enabled) && hasPin;

  const settings: AppSettings = {
    institution: {
      ...DEFAULT_SETTINGS.institution,
      ...((settingsMap.get('institution') as Partial<AppSettings['institution']>) || {}),
    },
    honor: {
      ...DEFAULT_SETTINGS.honor,
      ...((settingsMap.get('honor') as Partial<AppSettings['honor']>) || {}),
    },
    holidays_config: {
      ...DEFAULT_SETTINGS.holidays_config,
      ...((settingsMap.get('holidays_config') as Partial<AppSettings['holidays_config']>) || {}),
    },
    waha: {
      ...DEFAULT_SETTINGS.waha,
      ...((settingsMap.get('waha') as Partial<AppSettings['waha']>) || {}),
    },
  };

  return {
    teachers: (teachersRes.data || []) as Teacher[],
    classes: (classesRes.data || []) as ClassItem[],
    schedules: (schedulesRes.data || []) as Schedule[],
    attendances: allAttendances,
    holidays: (holidaysRes.data || []) as HolidayRecord[],
    settings,
    meta: {
      storageMode: 'supabase',
      pinEnabled,
      hasPin,
      wahaConfigured: isWahaConfigured(),
      wahaSession: getWahaSessionName(),
      todayWib: getTodayWib(),
    },
  };
}

export async function addTeacher(name: string, kind: TeacherKind): Promise<Teacher> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Nama tidak boleh kosong');
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.teachers.find((t) => t.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) {
      existing.kind = kind;
      existing.is_active = true;
      writeLocalDb(db);
      return existing;
    }
    const created: Teacher = {
      id: crypto.randomUUID(),
      name: cleanName,
      kind,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.teachers.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('gbg_teachers')
    .upsert({ name: cleanName, kind, is_active: true }, { onConflict: 'name' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Teacher;
}

export async function updateTeacher(
  id: string,
  updates: { is_active?: boolean; kind?: TeacherKind; name?: string }
): Promise<Teacher> {
  const sb = getSupabaseClient();
  const cleanName = updates.name?.trim();
  if (!sb) {
    const db = readLocalDb();
    const target = db.teachers.find((t) => t.id === id);
    if (!target) throw new Error('Data guru/kegiatan tidak ditemukan');
    const oldName = target.name;
    if (typeof updates.is_active === 'boolean') target.is_active = updates.is_active;
    if (updates.kind) target.kind = updates.kind;
    if (cleanName && cleanName !== oldName) {
      target.name = cleanName;
      for (const s of db.schedules) {
        if (s.teacher_name === oldName) s.teacher_name = cleanName;
      }
    }
    writeLocalDb(db);
    return target;
  }

  const { data: existingRow, error: fetchErr } = await sb
    .from('gbg_teachers')
    .select('*')
    .eq('id', id)
    .single();
  if (fetchErr) throw new Error(fetchErr.message);
  const oldName = (existingRow as Teacher).name;

  const payload: Record<string, unknown> = {};
  if (typeof updates.is_active === 'boolean') payload.is_active = updates.is_active;
  if (updates.kind) payload.kind = updates.kind;
  if (cleanName) payload.name = cleanName;

  const { data, error } = await sb.from('gbg_teachers').update(payload).eq('id', id).select().single();
  if (error) throw new Error(error.message);

  if (cleanName && cleanName !== oldName) {
    await sb.from('gbg_schedules').update({ teacher_name: cleanName }).eq('teacher_name', oldName);
  }
  return data as Teacher;
}

export async function deleteTeacher(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.teachers = db.teachers.filter((t) => t.id !== id);
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('gbg_teachers').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function addClass(name: string): Promise<ClassItem> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Nama kelas tidak boleh kosong');
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.classes.find((c) => c.name.toLowerCase() === cleanName.toLowerCase());
    if (existing) return existing;
    const created: ClassItem = {
      id: crypto.randomUUID(),
      name: cleanName,
      sort_order: db.classes.length + 1,
      created_at: new Date().toISOString(),
    };
    db.classes.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('gbg_classes')
    .upsert({ name: cleanName }, { onConflict: 'name' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as ClassItem;
}

export async function renameClass(id: string, name: string): Promise<ClassItem> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Nama kelas tidak boleh kosong');
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const target = db.classes.find((c) => c.id === id);
    if (!target) throw new Error('Kelas tidak ditemukan');
    const oldName = target.name;
    target.name = cleanName;
    if (oldName !== cleanName) {
      for (const s of db.schedules) {
        if (s.class_name === oldName) s.class_name = cleanName;
      }
    }
    writeLocalDb(db);
    return target;
  }

  const { data: existingRow, error: fetchErr } = await sb
    .from('gbg_classes')
    .select('*')
    .eq('id', id)
    .single();
  if (fetchErr) throw new Error(fetchErr.message);
  const oldName = (existingRow as ClassItem).name;

  const { data, error } = await sb
    .from('gbg_classes')
    .update({ name: cleanName })
    .eq('id', id)
    .select()
    .single();
  if (error) throw new Error(error.message);

  if (oldName !== cleanName) {
    await sb.from('gbg_schedules').update({ class_name: cleanName }).eq('class_name', oldName);
  }
  return data as ClassItem;
}

export async function deleteClass(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.classes = db.classes.filter((c) => c.id !== id);
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('gbg_classes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function upsertSchedule(className: string, teacherName: string): Promise<Schedule> {
  const cls = className.trim();
  const teacher = teacherName.trim();
  if (!cls || !teacher) throw new Error('Kelas dan guru wajib dipilih');

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.schedules.find((s) => s.class_name === cls);
    if (existing) {
      existing.teacher_name = teacher;
      writeLocalDb(db);
      return existing;
    }
    const created: Schedule = {
      id: crypto.randomUUID(),
      class_name: cls,
      teacher_name: teacher,
      day: 'Semua',
      created_at: new Date().toISOString(),
    };
    db.schedules.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('gbg_schedules')
    .upsert({ class_name: cls, teacher_name: teacher, day: 'Semua' }, { onConflict: 'class_name' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Schedule;
}

export async function deleteSchedule(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.schedules = db.schedules.filter((s) => s.id !== id);
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('gbg_schedules').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function upsertAttendance(input: {
  date: string;
  class_name: string;
  teacher_name: string;
  status: AttendanceStatus;
  substitute?: string;
  substitute_kind?: SubstituteKind;
  note?: string;
}): Promise<AttendanceRecord> {
  const { date, class_name, teacher_name, status } = input;
  const substitute = status === 'Hadir' ? '' : (input.substitute || '').trim();
  const substitute_kind: SubstituteKind = status === 'Hadir' ? '' : input.substitute_kind || (substitute ? 'guru' : '');
  const note = (input.note || '').trim();

  if (!date || !class_name || !teacher_name) {
    throw new Error('Tanggal, kelas, dan guru wajib diisi');
  }
  if (status !== 'Hadir' && !substitute) {
    throw new Error('Guru pengganti atau kegiatan wajib dipilih ketika guru berhalangan');
  }

  const nowIso = new Date().toISOString();
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.attendances.find((a) => a.date === date && a.class_name === class_name);
    if (existing) {
      existing.teacher_name = teacher_name;
      existing.status = status;
      existing.substitute = substitute;
      existing.substitute_kind = substitute_kind;
      existing.note = note;
      existing.updated_at = nowIso;
      writeLocalDb(db);
      return existing;
    }
    const created: AttendanceRecord = {
      id: crypto.randomUUID(),
      date,
      class_name,
      teacher_name,
      status,
      substitute,
      substitute_kind,
      note,
      created_at: nowIso,
      updated_at: nowIso,
    };
    db.attendances.push(created);
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('gbg_attendances')
    .upsert(
      {
        date,
        class_name,
        teacher_name,
        status,
        substitute,
        substitute_kind,
        note,
        updated_at: nowIso,
      },
      { onConflict: 'date,class_name' }
    )
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as AttendanceRecord;
}

export async function bulkMarkAllPresent(date: string): Promise<AttendanceRecord[]> {
  if (!date) throw new Error('Tanggal wajib diisi');
  const nowIso = new Date().toISOString();
  const sb = getSupabaseClient();

  if (!sb) {
    const db = readLocalDb();
    const results: AttendanceRecord[] = [];
    for (const s of db.schedules) {
      const existing = db.attendances.find((a) => a.date === date && a.class_name === s.class_name);
      if (existing) {
        results.push(existing);
      } else {
        const created: AttendanceRecord = {
          id: crypto.randomUUID(),
          date,
          class_name: s.class_name,
          teacher_name: s.teacher_name,
          status: 'Hadir',
          substitute: '',
          substitute_kind: '',
          note: '',
          created_at: nowIso,
          updated_at: nowIso,
        };
        db.attendances.push(created);
        results.push(created);
      }
    }
    writeLocalDb(db);
    return results;
  }

  const [schedRes, attRes] = await Promise.all([
    sb.from('gbg_schedules').select('*'),
    sb.from('gbg_attendances').select('*').eq('date', date),
  ]);
  if (schedRes.error) throw new Error(schedRes.error.message);
  if (attRes.error) throw new Error(attRes.error.message);
  const schedules = (schedRes.data || []) as Schedule[];
  const existingMap = new Set(((attRes.data || []) as AttendanceRecord[]).map((a) => a.class_name));
  const toInsert = schedules
    .filter((s) => !existingMap.has(s.class_name))
    .map((s) => ({
      date,
      class_name: s.class_name,
      teacher_name: s.teacher_name,
      status: 'Hadir',
      substitute: '',
      substitute_kind: '',
      note: '',
      updated_at: nowIso,
    }));

  if (toInsert.length > 0) {
    const { error } = await sb.from('gbg_attendances').insert(toInsert);
    if (error) throw new Error(error.message);
  }
  const { data, error: fetchBackErr } = await sb.from('gbg_attendances').select('*').eq('date', date);
  if (fetchBackErr) throw new Error(fetchBackErr.message);
  return (data || []) as AttendanceRecord[];
}

export async function deleteAttendance(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.attendances = db.attendances.filter((a) => a.id !== id);
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('gbg_attendances').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function upsertHoliday(date: string, title: string, kind = 'khusus'): Promise<HolidayRecord> {
  if (!date || !title.trim()) throw new Error('Tanggal dan keterangan libur wajib diisi');
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const existing = db.holidays.find((h) => h.date === date);
    if (existing) {
      existing.title = title.trim();
      existing.kind = kind;
      writeLocalDb(db);
      return existing;
    }
    const created: HolidayRecord = {
      id: crypto.randomUUID(),
      date,
      title: title.trim(),
      kind,
      created_at: new Date().toISOString(),
    };
    db.holidays.push(created);
    db.holidays.sort((a, b) => a.date.localeCompare(b.date));
    writeLocalDb(db);
    return created;
  }

  const { data, error } = await sb
    .from('gbg_holidays')
    .upsert({ date, title: title.trim(), kind }, { onConflict: 'date' })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as HolidayRecord;
}

export async function deleteHoliday(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.holidays = db.holidays.filter((h) => h.id !== id);
    writeLocalDb(db);
    return;
  }
  const { error } = await sb.from('gbg_holidays').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function updateSettingKey<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K]
): Promise<AppSettings> {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    db.settings[key] = value;
    writeLocalDb(db);
    return db.settings;
  }
  const { error } = await sb
    .from('gbg_settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
  const bootstrap = await getBootstrapData();
  return bootstrap.settings;
}

export async function importParsedCsv(
  parsed: ParsedCsvSummary,
  mode: 'merge' | 'replace'
): Promise<{ importedTeachers: number; importedClasses: number; importedSchedules: number; importedAttendances: number }> {
  const nowIso = new Date().toISOString();
  const sb = getSupabaseClient();

  if (!sb) {
    const db = readLocalDb();
    if (mode === 'replace') {
      db.teachers = [];
      db.classes = [];
      db.schedules = [];
      db.attendances = [];
    }

    let importedTeachers = 0;
    for (const t of parsed.teachers) {
      const existing = db.teachers.find((x) => x.name.toLowerCase() === t.name.toLowerCase());
      if (!existing) {
        db.teachers.push({
          id: crypto.randomUUID(),
          name: t.name,
          kind: t.kind,
          is_active: true,
          created_at: nowIso,
        });
        importedTeachers++;
      }
    }

    let importedClasses = 0;
    for (const cls of parsed.classes) {
      const existing = db.classes.find((x) => x.name.toLowerCase() === cls.toLowerCase());
      if (!existing) {
        db.classes.push({
          id: crypto.randomUUID(),
          name: cls,
          sort_order: db.classes.length + 1,
          created_at: nowIso,
        });
        importedClasses++;
      }
    }

    let importedSchedules = 0;
    for (const s of parsed.schedules) {
      const existing = db.schedules.find((x) => x.class_name === s.class_name);
      if (existing) {
        existing.teacher_name = s.teacher_name;
      } else {
        db.schedules.push({
          id: crypto.randomUUID(),
          class_name: s.class_name,
          teacher_name: s.teacher_name,
          day: s.day || 'Semua',
          created_at: nowIso,
        });
      }
      importedSchedules++;
    }

    let importedAttendances = 0;
    const attIndex = new Map<string, number>();
    db.attendances.forEach((a, idx) => attIndex.set(`${a.date}__${a.class_name}`, idx));

    for (const a of parsed.attendances) {
      const key = `${a.date}__${a.class_name}`;
      const existingIdx = attIndex.get(key);
      if (existingIdx !== undefined) {
        db.attendances[existingIdx] = {
          ...db.attendances[existingIdx],
          teacher_name: a.teacher_name,
          status: a.status,
          substitute: a.substitute,
          substitute_kind: a.substitute_kind,
          updated_at: nowIso,
        };
      } else {
        db.attendances.push({
          id: crypto.randomUUID(),
          date: a.date,
          class_name: a.class_name,
          teacher_name: a.teacher_name,
          status: a.status,
          substitute: a.substitute,
          substitute_kind: a.substitute_kind,
          note: '',
          created_at: nowIso,
          updated_at: nowIso,
        });
        attIndex.set(key, db.attendances.length - 1);
      }
      importedAttendances++;
    }

    writeLocalDb(db);
    return { importedTeachers, importedClasses, importedSchedules, importedAttendances };
  }

  // Supabase import
  if (mode === 'replace') {
    await Promise.all([
      sb.from('gbg_attendances').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
      sb.from('gbg_schedules').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
      sb.from('gbg_classes').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
      sb.from('gbg_teachers').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
    ]);
  }

  if (parsed.teachers.length > 0) {
    await sb
      .from('gbg_teachers')
      .upsert(
        parsed.teachers.map((t) => ({ name: t.name, kind: t.kind, is_active: true })),
        { onConflict: 'name', ignoreDuplicates: mode === 'merge' }
      );
  }
  if (parsed.classes.length > 0) {
    await sb
      .from('gbg_classes')
      .upsert(
        parsed.classes.map((name, idx) => ({ name, sort_order: idx + 1 })),
        { onConflict: 'name', ignoreDuplicates: mode === 'merge' }
      );
  }
  if (parsed.schedules.length > 0) {
    await sb
      .from('gbg_schedules')
      .upsert(
        parsed.schedules.map((s) => ({ class_name: s.class_name, teacher_name: s.teacher_name, day: s.day || 'Semua' })),
        { onConflict: 'class_name' }
      );
  }
  if (parsed.attendances.length > 0) {
    const chunkSize = 250;
    for (let i = 0; i < parsed.attendances.length; i += chunkSize) {
      const chunk = parsed.attendances.slice(i, i + chunkSize).map((a) => ({
        date: a.date,
        class_name: a.class_name,
        teacher_name: a.teacher_name,
        status: a.status,
        substitute: a.substitute,
        substitute_kind: a.substitute_kind,
        updated_at: nowIso,
      }));
      await sb.from('gbg_attendances').upsert(chunk, { onConflict: 'date,class_name' });
    }
  }

  return {
    importedTeachers: parsed.teachers.length,
    importedClasses: parsed.classes.length,
    importedSchedules: parsed.schedules.length,
    importedAttendances: parsed.attendances.length,
  };
}

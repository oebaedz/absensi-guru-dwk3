export type TeacherKind = 'guru' | 'kegiatan';

export type AttendanceStatus = 'Hadir' | 'Sakit' | 'Izin' | 'Alpha';

export type SubstituteKind = '' | 'guru' | 'kegiatan';

export interface Teacher {
  id: string;
  name: string;
  kind: TeacherKind;
  is_active: boolean;
  created_at?: string;
}

export interface ClassItem {
  id: string;
  name: string;
  sort_order: number;
  created_at?: string;
}

export interface Schedule {
  id: string;
  class_name: string;
  teacher_name: string;
  day: string;
  created_at?: string;
}

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  class_name: string;
  teacher_name: string;
  status: AttendanceStatus;
  substitute: string;
  substitute_kind: SubstituteKind;
  note?: string;
  created_at?: string;
  updated_at?: string;
}

export interface HolidayRecord {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  kind: string;
  created_at?: string;
}

export interface InstitutionSettings {
  name: string;
  subtitle: string;
  logoDataUrl: string;
}

export interface HonorSettings {
  nominal: number;
}

export interface HolidaysConfig {
  weeklyOffDays: number[]; // 0=Minggu .. 5=Jum'at .. 6=Sabtu
}

export interface WahaGroupSettings {
  groupId: string;
  groupName: string;
}

export interface AppSettings {
  institution: InstitutionSettings;
  honor: HonorSettings;
  holidays_config: HolidaysConfig;
  waha: WahaGroupSettings;
}

export interface AppBootstrapData {
  teachers: Teacher[];
  classes: ClassItem[];
  schedules: Schedule[];
  attendances: AttendanceRecord[];
  holidays: HolidayRecord[];
  settings: AppSettings;
  meta: {
    storageMode: 'local' | 'supabase';
    pinEnabled: boolean;
    hasPin: boolean;
    wahaConfigured: boolean;
    wahaSession: string;
    todayWib: string;
  };
}

export interface ParsedCsvSummary {
  teachers: Array<{ name: string; kind: TeacherKind }>;
  classes: string[];
  schedules: Array<{ class_name: string; teacher_name: string; day: string }>;
  attendances: Array<{
    date: string;
    class_name: string;
    teacher_name: string;
    status: AttendanceStatus;
    substitute: string;
    substitute_kind: SubstituteKind;
  }>;
  stats: {
    totalRawRows: number;
    teacherCount: number;
    activityCount: number;
    classCount: number;
    scheduleCount: number;
    attendanceCount: number;
    duplicatesRemoved: number;
    autoDetectedTeachers: string[];
    dateRange: { min: string; max: string } | null;
  };
}

export interface WahaGroupItem {
  id: string;
  name: string;
  participantsCount?: number;
}

export interface WahaStatusResponse {
  configured: boolean;
  session: string;
  status: string; // WORKING | SCAN_QR_CODE | STARTING | STOPPED | FAILED | NOT_CONFIGURED
  me?: { id?: string; pushName?: string } | null;
  error?: string;
}

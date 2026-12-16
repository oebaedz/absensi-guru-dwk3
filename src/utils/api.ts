import type {
  AppBootstrapData,
  AppSettings,
  AttendanceRecord,
  AttendanceStatus,
  ClassItem,
  HolidayRecord,
  InstitutionSettings,
  Schedule,
  SubstituteKind,
  Teacher,
  TeacherKind,
  WahaGroupItem,
  WahaStatusResponse,
} from '../types/attendance.ts';

const TOKEN_STORAGE_KEY = 'gbg_admin_token';

function readStoredToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return (
      window.localStorage.getItem(TOKEN_STORAGE_KEY) ||
      window.sessionStorage.getItem(TOKEN_STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

let authToken: string | null = readStoredToken();
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null, remember = true): void {
  authToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        if (remember) {
          window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
          window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
        } else {
          window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
      } else {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const res = await fetch(url, { ...init, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && url !== '/api/auth/login') {
      setAuthToken(null);
      unauthorizedHandler?.();
    }
    throw new Error((json as { error?: string }).error || `Request failed (${res.status})`);
  }
  return json as T;
}

export const api = {
  authStatus: () =>
    apiRequest<{
      pinEnabled: boolean;
      hasPin: boolean;
      authenticated: boolean;
      institution?: InstitutionSettings;
    }>('/api/auth/status'),
  authLogin: (pin: string, remember = true) =>
    apiRequest<{ pinEnabled: boolean; token: string | null }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ pin, remember }),
    }),
  updatePinSettings: (enabled: boolean, newPin?: string) =>
    apiRequest<{ ok: boolean; pinEnabled: boolean; hasPin: boolean; token: string | null }>(
      '/api/auth/pin-settings',
      {
        method: 'POST',
        body: JSON.stringify({ enabled, newPin }),
      }
    ),
  bootstrap: () => apiRequest<AppBootstrapData>('/api/bootstrap'),

  addTeacher: (name: string, kind: TeacherKind) =>
    apiRequest<Teacher>('/api/teachers', {
      method: 'POST',
      body: JSON.stringify({ name, kind }),
    }),
  updateTeacher: (id: string, updates: { is_active?: boolean; kind?: TeacherKind; name?: string }) =>
    apiRequest<Teacher>(`/api/teachers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),
  deleteTeacher: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/teachers/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  addClass: (name: string) =>
    apiRequest<ClassItem>('/api/classes', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameClass: (id: string, name: string) =>
    apiRequest<ClassItem>(`/api/classes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  deleteClass: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/classes/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  upsertSchedule: (class_name: string, teacher_name: string) =>
    apiRequest<Schedule>('/api/schedules', {
      method: 'POST',
      body: JSON.stringify({ class_name, teacher_name }),
    }),
  deleteSchedule: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  upsertAttendance: (payload: {
    date: string;
    class_name: string;
    teacher_name: string;
    status: AttendanceStatus;
    substitute?: string;
    substitute_kind?: SubstituteKind;
    note?: string;
  }) =>
    apiRequest<AttendanceRecord>('/api/attendances', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  bulkPresent: (date: string) =>
    apiRequest<{ rows: AttendanceRecord[] }>('/api/attendances/bulk-present', {
      method: 'POST',
      body: JSON.stringify({ date }),
    }),
  deleteAttendance: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/attendances/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  upsertHoliday: (date: string, title: string, kind = 'khusus') =>
    apiRequest<HolidayRecord>('/api/holidays', {
      method: 'POST',
      body: JSON.stringify({ date, title, kind }),
    }),
  deleteHoliday: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/holidays/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  updateSettings: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) =>
    apiRequest<AppSettings>(`/api/settings/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify({ value }),
    }),

  importCsv: (csvText: string, mode: 'merge' | 'replace') =>
    apiRequest<{
      ok: boolean;
      summary: {
        importedTeachers: number;
        importedClasses: number;
        importedSchedules: number;
        importedAttendances: number;
      };
    }>('/api/import-csv', {
      method: 'POST',
      body: JSON.stringify({ csvText, mode }),
    }),

  wahaStatus: () => apiRequest<WahaStatusResponse>('/api/waha/status'),
  wahaStart: () => apiRequest<WahaStatusResponse>('/api/waha/start', { method: 'POST' }),
  wahaLogout: () => apiRequest<WahaStatusResponse>('/api/waha/logout', { method: 'POST' }),
  wahaQr: () => apiRequest<{ qrDataUrl: string | null; status: string }>('/api/waha/qr'),
  wahaGroups: () => apiRequest<{ groups: WahaGroupItem[] }>('/api/waha/groups'),
  wahaSend: (chatId: string, text: string) =>
    apiRequest<{ ok: boolean; messageId?: string }>('/api/waha/send', {
      method: 'POST',
      body: JSON.stringify({ chatId, text }),
    }),
  wahaSendImage: (chatId: string, imageBase64: string, filename: string, caption: string) =>
    apiRequest<{ ok: boolean; messageId?: string }>('/api/waha/send-image', {
      method: 'POST',
      body: JSON.stringify({ chatId, imageBase64, filename, caption }),
    }),
};

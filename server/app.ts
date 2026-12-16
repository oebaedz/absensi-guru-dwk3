import express from 'express';
import { parseCanvaCsv } from '../src/utils/csvParser.ts';
import type { AppSettings, AttendanceStatus, SubstituteKind, TeacherKind } from '../src/types/attendance.ts';
import {
  createSessionToken,
  getAuthStatus,
  hashPin,
  requireAuth,
  verifyPinHash,
  verifySessionToken,
} from './core/auth.ts';
import {
  addClass,
  addTeacher,
  bulkMarkAllPresent,
  deleteAttendance,
  deleteClass,
  deleteHoliday,
  deleteSchedule,
  deleteTeacher,
  getBootstrapData,
  getPublicInstitution,
  getSecurityConfig,
  importParsedCsv,
  renameClass,
  saveSecurityConfig,
  updateSettingKey,
  updateTeacher,
  upsertAttendance,
  upsertHoliday,
  upsertSchedule,
} from './core/store.ts';
import {
  getWahaGroups,
  getWahaQr,
  getWahaStatus,
  logoutWahaSession,
  sendWahaImage,
  sendWahaText,
  startWahaSession,
} from './core/waha.ts';

export const app = express();

app.use(express.json({ limit: '6mb' }));

// Public auth status & login
app.get('/api/auth/status', async (req, res) => {
  try {
    const [{ pinEnabled, hasPin }, institution] = await Promise.all([
      getAuthStatus(),
      getPublicInstitution(),
    ]);
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const authenticated = !pinEnabled || (Boolean(token) && verifySessionToken(token));
    res.json({ pinEnabled, hasPin, authenticated, institution });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const cfg = await getSecurityConfig();
    if (!cfg.enabled || !cfg.pinHash) {
      res.json({ pinEnabled: false, token: null });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const remember = req.body?.remember !== false;
    if (!pin || !verifyPinHash(pin, cfg.pinHash)) {
      res.status(401).json({ error: 'PIN Admin tidak valid.' });
      return;
    }
    const token = createSessionToken(remember);
    res.json({ pinEnabled: true, token });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal login PIN' });
  }
});

app.post('/api/auth/pin-settings', requireAuth, async (req, res) => {
  try {
    const current = await getSecurityConfig();
    const enabled = Boolean(req.body?.enabled);
    const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';

    let nextHash = current.pinHash;
    if (newPin) {
      if (newPin.length < 4 || newPin.length > 12) {
        res.status(400).json({ error: 'PIN harus terdiri dari 4 hingga 12 karakter.' });
        return;
      }
      nextHash = hashPin(newPin);
    }

    if (enabled && !nextHash) {
      res.status(400).json({ error: 'Masukkan PIN baru minimal 4 karakter untuk mengaktifkan kunci PIN.' });
      return;
    }

    await saveSecurityConfig({ enabled, pinHash: nextHash });
    const pinEnabled = enabled && Boolean(nextHash);
    const token = pinEnabled ? createSessionToken() : null;
    res.json({
      ok: true,
      pinEnabled,
      hasPin: Boolean(nextHash),
      token,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan PIN' });
  }
});

app.get('/api/health', async (_req, res) => {
  try {
    const { pinEnabled } = await getAuthStatus();
    res.json({ ok: true, pinEnabled });
  } catch {
    res.json({ ok: true, pinEnabled: false });
  }
});

// Bootstrap data
app.get('/api/bootstrap', requireAuth, async (_req, res) => {
  try {
    const data = await getBootstrapData();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat data' });
  }
});

// Teachers & Activities
app.post('/api/teachers', requireAuth, async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const kind: TeacherKind = req.body?.kind === 'kegiatan' ? 'kegiatan' : 'guru';
    const created = await addTeacher(name, kind);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan guru' });
  }
});

app.patch('/api/teachers/:id', requireAuth, async (req, res) => {
  try {
    const id = req.params.id;
    const is_active = typeof req.body?.is_active === 'boolean' ? req.body.is_active : undefined;
    const kind: TeacherKind | undefined =
      req.body?.kind === 'guru' || req.body?.kind === 'kegiatan' ? req.body.kind : undefined;
    const name = typeof req.body?.name === 'string' ? req.body.name : undefined;
    const updated = await updateTeacher(id, { is_active, kind, name });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memperbarui guru' });
  }
});

app.delete('/api/teachers/:id', requireAuth, async (req, res) => {
  try {
    await deleteTeacher(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghapus guru' });
  }
});

// Classes
app.post('/api/classes', requireAuth, async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const created = await addClass(name);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan kelas' });
  }
});

app.patch('/api/classes/:id', requireAuth, async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    const updated = await renameClass(req.params.id, name);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengubah nama kelas' });
  }
});

app.delete('/api/classes/:id', requireAuth, async (req, res) => {
  try {
    await deleteClass(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghapus kelas' });
  }
});

// Schedules
app.post('/api/schedules', requireAuth, async (req, res) => {
  try {
    const class_name = typeof req.body?.class_name === 'string' ? req.body.class_name : '';
    const teacher_name = typeof req.body?.teacher_name === 'string' ? req.body.teacher_name : '';
    const saved = await upsertSchedule(class_name, teacher_name);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan jadwal' });
  }
});

app.delete('/api/schedules/:id', requireAuth, async (req, res) => {
  try {
    await deleteSchedule(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghapus jadwal' });
  }
});

// Attendances
app.post('/api/attendances', requireAuth, async (req, res) => {
  try {
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const class_name = typeof req.body?.class_name === 'string' ? req.body.class_name : '';
    const teacher_name = typeof req.body?.teacher_name === 'string' ? req.body.teacher_name : '';
    const statusRaw = typeof req.body?.status === 'string' ? req.body.status : '';
    if (!['Hadir', 'Sakit', 'Izin', 'Alpha'].includes(statusRaw)) {
      res.status(400).json({ error: 'Status kehadiran tidak valid' });
      return;
    }
    const substitute = typeof req.body?.substitute === 'string' ? req.body.substitute : '';
    const substitute_kind: SubstituteKind =
      req.body?.substitute_kind === 'guru' || req.body?.substitute_kind === 'kegiatan'
        ? req.body.substitute_kind
        : '';
    const note = typeof req.body?.note === 'string' ? req.body.note : '';

    const saved = await upsertAttendance({
      date,
      class_name,
      teacher_name,
      status: statusRaw as AttendanceStatus,
      substitute,
      substitute_kind,
      note,
    });
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan absensi' });
  }
});

app.post('/api/attendances/bulk-present', requireAuth, async (req, res) => {
  try {
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const rows = await bulkMarkAllPresent(date);
    res.json({ rows });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menandai hadir semua' });
  }
});

app.delete('/api/attendances/:id', requireAuth, async (req, res) => {
  try {
    await deleteAttendance(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghapus absensi' });
  }
});

// Holidays
app.post('/api/holidays', requireAuth, async (req, res) => {
  try {
    const date = typeof req.body?.date === 'string' ? req.body.date : '';
    const title = typeof req.body?.title === 'string' ? req.body.title : '';
    const kind = typeof req.body?.kind === 'string' ? req.body.kind : 'khusus';
    const saved = await upsertHoliday(date, title, kind);
    res.status(201).json(saved);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan hari libur' });
  }
});

app.delete('/api/holidays/:id', requireAuth, async (req, res) => {
  try {
    await deleteHoliday(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghapus hari libur' });
  }
});

// Settings
const ALLOWED_SETTING_KEYS = new Set(['institution', 'honor', 'holidays_config', 'waha']);

app.patch('/api/settings/:key', requireAuth, async (req, res) => {
  try {
    const key = req.params.key;
    if (!ALLOWED_SETTING_KEYS.has(key)) {
      res.status(400).json({ error: 'Key pengaturan tidak dikenal' });
      return;
    }
    const value = req.body?.value;
    if (!value || typeof value !== 'object') {
      res.status(400).json({ error: 'Nilai pengaturan tidak valid' });
      return;
    }
    const updated = await updateSettingKey(key as keyof AppSettings, value);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan' });
  }
});

// CSV Import
app.post('/api/import-csv', requireAuth, async (req, res) => {
  try {
    const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    if (!csvText.trim()) {
      res.status(400).json({ error: 'Konten CSV kosong' });
      return;
    }
    const parsed = parseCanvaCsv(csvText);
    if (
      parsed.teachers.length === 0 &&
      parsed.classes.length === 0 &&
      parsed.schedules.length === 0 &&
      parsed.attendances.length === 0
    ) {
      res.status(400).json({ error: 'Tidak ada data valid yang ditemukan di file CSV' });
      return;
    }
    const summary = await importParsedCsv(parsed, mode);
    res.json({ ok: true, summary, stats: parsed.stats });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengimpor CSV' });
  }
});

// Notif WA (WAHA) Proxy Routes
app.get('/api/waha/status', requireAuth, async (_req, res) => {
  const status = await getWahaStatus();
  if (!status.configured || status.status !== 'WORKING') {
    await updateSettingKey('waha', { groupId: '', groupName: '' }).catch(() => {});
  }
  res.json(status);
});

app.post('/api/waha/start', requireAuth, async (_req, res) => {
  try {
    const status = await startWahaSession();
    res.json(status);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal memulai koneksi Notif WA' });
  }
});

app.post('/api/waha/logout', requireAuth, async (_req, res) => {
  try {
    const status = await logoutWahaSession();
    await updateSettingKey('waha', { groupId: '', groupName: '' }).catch(() => {});
    res.json(status);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal memutuskan koneksi Notif WA' });
  }
});

app.get('/api/waha/qr', requireAuth, async (_req, res) => {
  try {
    const qr = await getWahaQr();
    res.json(qr);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal memuat QR Notif WA' });
  }
});

app.get('/api/waha/groups', requireAuth, async (_req, res) => {
  try {
    const groups = await getWahaGroups();
    res.json({ groups });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal memuat daftar grup WhatsApp' });
  }
});

app.post('/api/waha/send', requireAuth, async (req, res) => {
  try {
    const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!chatId || !text) {
      res.status(400).json({ error: 'Grup tujuan dan isi pesan tidak boleh kosong' });
      return;
    }
    const result = await sendWahaText(chatId, text);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal mengirim pesan WhatsApp' });
  }
});

app.post('/api/waha/send-image', requireAuth, async (req, res) => {
  try {
    const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const filename = typeof req.body?.filename === 'string' ? req.body.filename.trim() : 'rekap-absensi.png';
    const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim() : '';
    if (!chatId || !imageBase64) {
      res.status(400).json({ error: 'Grup tujuan dan gambar rekap wajib diisi' });
      return;
    }
    const result = await sendWahaImage({
      chatId,
      dataUrlOrBase64: imageBase64,
      filename,
      caption,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal mengirim gambar WhatsApp' });
  }
});

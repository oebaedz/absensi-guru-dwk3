import type { WahaGroupItem, WahaStatusResponse } from '../../src/types/attendance.ts';

function getWahaConfig(): { baseUrl: string; apiKey: string; session: string } | null {
  const rawUrl = process.env.WAHA_BASE_URL?.trim();
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const baseUrl = rawUrl.replace(/\/+$/, '');
  const apiKey = process.env.WAHA_API_KEY?.trim() || '';
  const session = process.env.WAHA_SESSION?.trim() || 'default';
  return { baseUrl, apiKey, session };
}

export function isWahaConfigured(): boolean {
  return getWahaConfig() !== null;
}

export function getWahaSessionName(): string {
  return process.env.WAHA_SESSION?.trim() || 'default';
}

async function wahaFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const cfg = getWahaConfig();
  if (!cfg) {
    throw new Error('WAHA_BASE_URL belum dikonfigurasi di .env');
  }
  const headers = new Headers(init.headers);
  if (cfg.apiKey) {
    headers.set('X-Api-Key', cfg.apiKey);
  }
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(`${cfg.baseUrl}${path}`, {
    ...init,
    headers,
    signal: AbortSignal.timeout(8500),
  });
}

export async function getWahaStatus(): Promise<WahaStatusResponse> {
  const cfg = getWahaConfig();
  if (!cfg) {
    return {
      configured: false,
      session: getWahaSessionName(),
      status: 'NOT_CONFIGURED',
      me: null,
    };
  }

  try {
    const res = await wahaFetch(`/api/sessions/${encodeURIComponent(cfg.session)}`);
    if (res.status === 404) {
      return { configured: true, session: cfg.session, status: 'STOPPED', me: null };
    }
    if (!res.ok) {
      const text = await res.text();
      return {
        configured: true,
        session: cfg.session,
        status: 'FAILED',
        error: `WAHA merespons ${res.status}: ${text.slice(0, 140)}`,
      };
    }
    const json = (await res.json()) as {
      status?: string;
      me?: { id?: string; pushName?: string } | null;
    };
    return {
      configured: true,
      session: cfg.session,
      status: json.status || 'STOPPED',
      me: json.me || null,
    };
  } catch (err) {
    return {
      configured: true,
      session: cfg.session,
      status: 'FAILED',
      error: err instanceof Error ? err.message : 'Gagal menghubungi server WAHA VPS',
    };
  }
}

export async function startWahaSession(): Promise<WahaStatusResponse> {
  const cfg = getWahaConfig();
  if (!cfg) {
    return {
      configured: false,
      session: getWahaSessionName(),
      status: 'NOT_CONFIGURED',
    };
  }

  // Try WAHA Plus / modern start endpoint first, then fallback to WAHA Core /api/sessions/start
  let res = await wahaFetch(`/api/sessions/${encodeURIComponent(cfg.session)}/start`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (res.status === 404 || res.status === 405) {
    res = await wahaFetch('/api/sessions/start', {
      method: 'POST',
      body: JSON.stringify({ name: cfg.session }),
    });
  }
  if (!res.ok && res.status !== 409 && res.status !== 422) {
    const msg = await res.text();
    throw new Error(`Gagal memulai sesi WAHA (${res.status}): ${msg.slice(0, 160)}`);
  }
  return getWahaStatus();
}

export async function logoutWahaSession(): Promise<WahaStatusResponse> {
  const cfg = getWahaConfig();
  if (!cfg) {
    return { configured: false, session: getWahaSessionName(), status: 'NOT_CONFIGURED' };
  }
  let res = await wahaFetch(`/api/sessions/${encodeURIComponent(cfg.session)}/logout`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (res.status === 404 || res.status === 405) {
    res = await wahaFetch('/api/sessions/stop', {
      method: 'POST',
      body: JSON.stringify({ name: cfg.session, logout: true }),
    });
  }
  if (!res.ok && res.status !== 404) {
    const msg = await res.text();
    throw new Error(`Gagal logout sesi WAHA (${res.status}): ${msg.slice(0, 160)}`);
  }
  return getWahaStatus();
}

export async function getWahaQr(): Promise<{ qrDataUrl: string | null; status: string }> {
  const cfg = getWahaConfig();
  if (!cfg) {
    return { qrDataUrl: null, status: 'NOT_CONFIGURED' };
  }

  const res = await wahaFetch(`/api/${encodeURIComponent(cfg.session)}/auth/qr?format=image`, {
    headers: { Accept: 'image/png, application/json' },
  });

  if (!res.ok) {
    const current = await getWahaStatus();
    return { qrDataUrl: null, status: current.status };
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = (await res.json()) as { data?: string; mimetype?: string; value?: string };
    if (json.data) {
      const mime = json.mimetype || 'image/png';
      const prefix = json.data.startsWith('data:') ? '' : `data:${mime};base64,`;
      return { qrDataUrl: `${prefix}${json.data}`, status: 'SCAN_QR_CODE' };
    }
    return { qrDataUrl: null, status: 'SCAN_QR_CODE' };
  }

  const arrayBuf = await res.arrayBuffer();
  const base64 = Buffer.from(arrayBuf).toString('base64');
  const mime = contentType.split(';')[0] || 'image/png';
  return { qrDataUrl: `data:${mime};base64,${base64}`, status: 'SCAN_QR_CODE' };
}

export async function getWahaGroups(): Promise<WahaGroupItem[]> {
  const cfg = getWahaConfig();
  if (!cfg) {
    throw new Error('WAHA_BASE_URL belum dikonfigurasi di .env');
  }

  // Try /api/{session}/groups first
  let res = await wahaFetch(`/api/${encodeURIComponent(cfg.session)}/groups`);
  if (res.status === 404) {
    // Fallback to chats filtered to @g.us
    res = await wahaFetch(`/api/${encodeURIComponent(cfg.session)}/chats`);
  }
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Gagal mengambil daftar grup WAHA (${res.status}): ${msg.slice(0, 140)}`);
  }

  const raw = (await res.json()) as Array<{
    id?: string | { _serialized?: string };
    JID?: string;
    name?: string;
    subject?: string;
    Name?: string;
    participants?: unknown[];
  }>;

  if (!Array.isArray(raw)) return [];

  const groups: WahaGroupItem[] = [];
  for (const item of raw) {
    const id =
      typeof item.id === 'string'
        ? item.id
        : item.id?._serialized || item.JID || '';
    if (!id || (!id.endsWith('@g.us') && !id.includes('g.us'))) continue;
    const name = item.subject || item.name || item.Name || id;
    groups.push({
      id,
      name,
      participantsCount: Array.isArray(item.participants) ? item.participants.length : undefined,
    });
  }

  return groups.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function sendWahaText(chatId: string, text: string): Promise<{ messageId?: string }> {
  const cfg = getWahaConfig();
  if (!cfg) {
    throw new Error('WAHA_BASE_URL belum dikonfigurasi di .env');
  }
  const res = await wahaFetch('/api/sendText', {
    method: 'POST',
    body: JSON.stringify({
      session: cfg.session,
      chatId,
      text,
    }),
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Gagal mengirim pesan WA (${res.status}): ${msg.slice(0, 160)}`);
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; key?: { id?: string } };
  return { messageId: json.id || json.key?.id };
}

export async function sendWahaImage(params: {
  chatId: string;
  dataUrlOrBase64: string;
  filename: string;
  caption?: string;
}): Promise<{ messageId?: string }> {
  const cfg = getWahaConfig();
  if (!cfg) {
    throw new Error('WAHA_BASE_URL belum dikonfigurasi di .env');
  }
  const cleanBase64 = params.dataUrlOrBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim();
  if (!cleanBase64) {
    throw new Error('Data gambar kosong');
  }

  const res = await wahaFetch('/api/sendImage', {
    method: 'POST',
    body: JSON.stringify({
      session: cfg.session,
      chatId: params.chatId,
      file: {
        mimetype: 'image/png',
        filename: params.filename || 'rekap-absensi.png',
        data: cleanBase64,
      },
      caption: params.caption || '',
    }),
  });

  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Gagal mengirim gambar WA (${res.status}): ${msg.slice(0, 160)}`);
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; key?: { id?: string } };
  return { messageId: json.id || json.key?.id };
}


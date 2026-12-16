import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { getSecurityConfig } from './store.ts';

let cachedFallbackSecret: string | null = null;

function getSigningSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;

  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (sbKey) {
    return crypto.createHash('sha256').update(`gbg_session_${sbKey}`).digest('hex');
  }

  if (cachedFallbackSecret) return cachedFallbackSecret;

  try {
    const secretFile = path.resolve(process.cwd(), '.local-data', '.session_secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing) {
        cachedFallbackSecret = existing;
        return existing;
      }
    }
    const dir = path.dirname(secretFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, 'utf8');
    cachedFallbackSecret = generated;
    return generated;
  } catch {
    cachedFallbackSecret = crypto.randomBytes(32).toString('hex');
    return cachedFallbackSecret;
  }
}

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin.trim(), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPinHash(candidate: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(candidate.trim(), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function getAuthStatus(): Promise<{ pinEnabled: boolean; hasPin: boolean }> {
  const cfg = await getSecurityConfig();
  const hasPin = Boolean(cfg.pinHash);
  return {
    pinEnabled: cfg.enabled && hasPin,
    hasPin,
  };
}

export function createSessionToken(remember = true): string {
  const ttlMs = remember ? 1000 * 60 * 60 * 24 * 30 : 1000 * 60 * 60 * 12;
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + ttlMs,
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp?: number };
    return typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { pinEnabled } = await getAuthStatus();
    if (!pinEnabled) {
      next();
      return;
    }
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifySessionToken(token)) {
      res.status(401).json({ error: 'PIN Admin diperlukan untuk melakukan aksi ini.' });
      return;
    }
    next();
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memverifikasi sesi' });
  }
}

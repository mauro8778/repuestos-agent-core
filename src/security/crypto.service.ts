import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface JwtUserPayload {
  sub: string;
  tenantId: string;
  role: 'ADMIN' | 'SELLER';
  email: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class CryptoService {
  private readonly jwtSecret: string;
  private readonly vaultKey: Buffer;

  constructor(config: ConfigService) {
    this.jwtSecret =
      config.get<string>('JWT_SECRET') || 'dev-insecure-jwt-secret-change-me-32bytes';
    const encSecret =
      config.get<string>('APP_ENCRYPTION_KEY') || 'dev-insecure-enc-key-change-me-32bytes';
    this.vaultKey = Buffer.from(
      hkdfSync('sha256', encSecret, 'rac-vault-v1', 'aes-256-gcm', 32),
    );
  }

  async hashPassword(plain: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const derived = await this.scryptDerive(plain, salt);
    return `scrypt:16384:8:1:${salt}:${derived.toString('hex')}`;
  }

  async verifyPassword(plain: string, stored: string): Promise<boolean> {
    const parts = stored.split(':');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const salt = parts[4];
    const expectedHex = parts[5];
    const derived = await this.scryptDerive(plain, salt);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return timingSafeEqual(derived, expectedBuf);
  }

  signJwt(payload: Omit<JwtUserPayload, 'iat' | 'exp'>, ttlSec = 900): string {
    const now = Math.floor(Date.now() / 1000);
    const fullPayload: JwtUserPayload = {
      ...payload,
      iat: now,
      exp: now + ttlSec,
    };
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
    const signingInput = `${header}.${body}`;
    const sig = createHmac('sha256', this.jwtSecret).update(signingInput).digest('base64url');
    return `${signingInput}.${sig}`;
  }

  verifyJwt(token: string): JwtUserPayload | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const signingInput = `${header}.${body}`;
    const expectedSig = createHmac('sha256', this.jwtSecret)
      .update(signingInput)
      .digest('base64url');
    if (!this.verifyTimingSafeString(sig, expectedSig)) return null;

    try {
      const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as JwtUserPayload;
      if (!parsed.sub || !parsed.tenantId || !parsed.role || !parsed.exp) return null;
      if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  encryptSecret(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.vaultKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decryptSecret(ciphertext: string): string {
    const parts = ciphertext.split(':');
    if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') {
      throw new Error('Formato de secreto cifrado inválido');
    }
    const iv = Buffer.from(parts[2], 'hex');
    const authTag = Buffer.from(parts[3], 'hex');
    const encrypted = Buffer.from(parts[4], 'hex');
    const decipher = createDecipheriv('aes-256-gcm', this.vaultKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  }

  maskSecret(raw: string): string {
    const trimmed = raw.trim();
    if (trimmed.length <= 4) return '••••';
    return `••••••••${trimmed.slice(-4)}`;
  }

  verifyTimingSafeString(a?: string, b?: string): boolean {
    if (!a || !b) return false;
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  }

  verifyMetaSignature(
    rawBody: Buffer | undefined,
    headerSig: string | undefined,
    appSecret: string,
  ): boolean {
    if (!rawBody || !headerSig || !appSecret) return false;
    const expected = `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
    return this.verifyTimingSafeString(headerSig, expected);
  }

  private scryptDerive(plain: string, salt: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scrypt(plain, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      });
    });
  }
}

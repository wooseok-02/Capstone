'use strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

/** A minimal contract for Electron safeStorage; no unencrypted fallback is permitted. */
export interface EncryptionStorage {
  isEncryptionAvailable(): boolean;
  isAsyncEncryptionAvailable?(): Promise<boolean>;
  encryptString(text: string): Buffer;
  encryptStringAsync?(text: string): Promise<Buffer>;
  decryptString(data: Buffer): string;
  decryptStringAsync?(data: Buffer): Promise<{result: string}>;
}
export class SecureTokenStore {
  readonly storage: EncryptionStorage;
  readonly file: string;
  constructor({ storage, file }: { storage: EncryptionStorage; file: string }) {
    this.storage = storage; this.file = file;
  }
  async availability(): Promise<boolean> {
    if (typeof this.storage.isAsyncEncryptionAvailable === 'function') {
      return !!(await this.storage.isAsyncEncryptionAvailable());
    }
    return !!this.storage.isEncryptionAvailable();
  }
  async encrypt(text: string): Promise<Buffer> {
    if (!(await this.availability())) throw new Error('운영체제 보안 저장소를 사용할 수 없습니다.');
    if (typeof this.storage.encryptStringAsync === 'function') return this.storage.encryptStringAsync(text);
    return this.storage.encryptString(text);
  }
  async decrypt(buffer: Buffer): Promise<string> {
    if (!(await this.availability())) throw new Error('운영체제 보안 저장소를 사용할 수 없습니다.');
    if (typeof this.storage.decryptStringAsync === 'function') {
      const data = await this.storage.decryptStringAsync(buffer);
      return data.result;
    }
    return this.storage.decryptString(buffer);
  }
  async get(): Promise<string | null> {
    let bytes: Buffer;
    try { bytes = await fs.readFile(this.file); }
    catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
    return this.decrypt(bytes);
  }
  async set(token: string): Promise<void> {
    if (typeof token !== 'string' || !token) throw new Error('저장할 Refresh Token이 없습니다.');
    const encrypted = await this.encrypt(token);
    const tmp = this.file + '.tmp';
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    try {
      await fs.writeFile(tmp, encrypted, { mode: 0o600 });
      try { await fs.rename(tmp, this.file); }
      catch (err: unknown) {
        const code = (err as NodeJS.ErrnoException).code;
        if (process.platform !== 'win32' || !['EEXIST', 'EPERM', 'EACCES'].includes(code ?? '')) throw err;
        await fs.rm(this.file, { force: true });
        await fs.rename(tmp, this.file);
      }
    } finally { await fs.rm(tmp, { force: true }).catch(() => {}); }
  }
  async clear(): Promise<void> {
    await Promise.all([fs.rm(this.file, { force: true }), fs.rm(this.file + '.tmp', { force: true })]);
  }
}

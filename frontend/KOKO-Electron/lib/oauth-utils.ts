'use strict';
import * as crypto from 'node:crypto';
export const PROVIDERS = Object.freeze(['google', 'naver', 'kakao'] as const);
export type OAuthProvider = typeof PROVIDERS[number];
export interface SafeUser {
  id: string | number;
  provider: string;
  nickname: string;
  created_at: string;
}
export interface SafeTokens {
  access: string;
  refresh: string;
  expiresAt: number;
}

export function makeVerifier(): string {
  return crypto.randomBytes(48).toString('base64url');
}
export function challengeOf(verifier: unknown): string {
  if (typeof verifier !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(verifier)) throw new Error('올바르지 않은 PKCE verifier');
  return crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url');
}
export function validateBaseUrl(input: unknown): string {
  if (typeof input !== 'string' || input.length > 300) throw new Error('백엔드 서버 주소를 입력해 주세요.');
  let uri: URL;
  try { uri = new URL(input.trim()); } catch { throw new Error('올바른 서버 주소가 아닙니다.'); }
  if (uri.username || uri.password || uri.search || uri.hash) throw new Error('서버 주소에는 인증 정보·쿼리·해시를 포함할 수 없습니다.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(uri.hostname.toLowerCase());
  if (uri.protocol !== 'https:' && !(uri.protocol === 'http:' && local)) {
    throw new Error('HTTPS 주소를 사용하세요. HTTP는 로컬 개발 서버에서만 허용합니다.');
  }
  if (!uri.hostname || /\s/.test(input)) throw new Error('올바른 서버 주소가 아닙니다.');
  return uri.toString().replace(/\/$/, '');
}
export function endpoint(base: string, suffix: string): string {
  if (!suffix.startsWith('/')) throw new Error('엔드포인트는 /로 시작해야 합니다.');
  return validateBaseUrl(base) + suffix;
}
export function startUrl(base: string, provider: string, port: number, challenge: string): string {
  if (!(PROVIDERS as readonly string[]).includes(provider)) throw new Error('지원하지 않는 로그인 제공자입니다.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('유효하지 않은 포트입니다.');
  if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new Error('유효하지 않은 PKCE challenge입니다.');
  const uri = new URL(endpoint(base, `/auth/${provider}/start`));
  uri.searchParams.set('desktop_port', String(port));
  uri.searchParams.set('desktop_challenge', challenge);
  return uri.toString();
}
export function safeUser(data: unknown): SafeUser {
  if (!data || typeof data !== 'object') throw new Error('회원 정보 응답 형식이 올바르지 않습니다.');
  const v = data as Record<string, unknown>;
  if (typeof v.id !== 'number' && typeof v.id !== 'string') throw new Error('회원 정보 응답 형식이 올바르지 않습니다.');
  return {
    id: v.id,
    provider: typeof v.provider === 'string' ? v.provider : '',
    nickname: typeof v.nickname === 'string' ? v.nickname.slice(0, 120) : '',
    created_at: typeof v.created_at === 'string' ? v.created_at : ''
  };
}
export function safeTokens(data: unknown): SafeTokens {
  if (!data || typeof data !== 'object') throw new Error('서버의 토큰 응답 형식이 올바르지 않습니다.');
  const v = data as Record<string, unknown>;
  if (typeof v.access_token !== 'string' || !v.access_token || typeof v.refresh_token !== 'string'
    || !v.refresh_token || typeof v.expires_in !== 'number' || !Number.isFinite(v.expires_in)
    || v.expires_in <= 0 || String(v.token_type).toLowerCase() !== 'bearer') {
    throw new Error('서버의 토큰 응답 형식이 올바르지 않습니다.');
  }
  return { access: v.access_token, refresh: v.refresh_token, expiresAt: Date.now() + v.expires_in * 1000 };
}

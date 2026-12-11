import { AuthenticatorStatus } from '../types/suite';
import { getAuthToken } from './suiteApiService';

async function callTotpApi<T>(endpoint: string, body?: Record<string, unknown>): Promise<T> {
  const token = getAuthToken();
  if (!token) {
    throw new Error('Authentication required. Please sign in again.');
  }

  const res = await fetch(`/api/auth/totp/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body || {}),
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Authenticator request failed (${res.status}).`);
  }
  return data;
}

export async function fetchAuthenticatorStatus(): Promise<AuthenticatorStatus> {
  return callTotpApi<AuthenticatorStatus>('status');
}

export async function beginTotpEnrollment(): Promise<{
  otpauthUrl: string;
  manualKey: string;
  setupToken: string;
  serverEncrypted: boolean;
}> {
  return callTotpApi('setup');
}

export async function confirmTotpEnrollment(
  setupToken: string,
  code: string
): Promise<{
  sessionToken: string;
  authToken: string;
  backupCodes: string[];
  status: AuthenticatorStatus;
}> {
  return callTotpApi('confirm', { setupToken, code });
}

export async function verifyTotpLoginCode(code: string): Promise<{
  sessionToken: string;
  authToken: string;
  method: 'totp' | 'recovery';
  backupCodesRemaining?: number;
}> {
  return callTotpApi('verify', { code });
}

export async function regenerateTotpBackupCodes(code: string): Promise<{
  backupCodes: string[];
  backupCodesRemaining: number;
}> {
  return callTotpApi('regenerate-backups', { code });
}

export async function disableTotpAuthenticator(code: string): Promise<{
  disabled: boolean;
  authToken?: string;
}> {
  return callTotpApi('disable', { code });
}

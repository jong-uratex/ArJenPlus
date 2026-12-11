import {
  ActivityEntry,
  AppUser,
  AuthenticatorStatus,
  EmployeeProfile,
  PublicBusinessCard,
  SavedQrItem,
  ShortenedLinkItem,
  SignatureProfile,
  SuiteMetrics,
} from '../types/suite';
import { sanitizeCardSlug } from '../utils/vcard';

// Keep active auth session token strictly in memory (never localStorage or sessionStorage)
let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export class SlugConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SlugConflictError';
  }
}

export function generateRandomShortSlug(length = 6): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  }
  return result;
}

async function apiFetch<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    requireAuth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  } else if (options.requireAuth !== false) {
    throw new Error('Authentication required. Please sign in again.');
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };

  if (!res.ok) {
    if (res.status === 409 && data.code === 'SLUG_CONFLICT') {
      throw new SlugConflictError(data.error || 'That custom slug is already taken.');
    }
    throw new Error(data.error || `Request failed (${res.status}).`);
  }

  return data;
}

export interface AuthSessionResponse {
  user: AppUser;
  authToken: string;
  totpStatus: AuthenticatorStatus;
}

export async function registerAccount(
  fullName: string,
  email: string,
  password: string
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>('/api/auth/register', {
    method: 'POST',
    body: { fullName, email, password },
    requireAuth: false,
  });
}

export async function loginWithAccount(
  email: string,
  password: string
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    requireAuth: false,
  });
}

export async function requestPasswordReset(email: string): Promise<{ ok: boolean; message: string }> {
  return apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: { email },
    requireAuth: false,
  });
}

export async function sendAccountVerificationEmail(): Promise<void> {
  await apiFetch('/api/auth/send-verification', {
    method: 'POST',
    body: {},
  });
}

export async function changeAccountPasswordApi(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; authToken: string }> {
  return apiFetch<{ ok: boolean; authToken: string }>('/api/auth/change-password', {
    method: 'POST',
    body: { currentPassword, newPassword },
  });
}

export interface LoadedWorkspaceData {
  metrics: SuiteMetrics;
  qrHistory: SavedQrItem[];
  shortLinks: ShortenedLinkItem[];
  signatureProfile: SignatureProfile;
  employeeProfile: EmployeeProfile;
  activity: ActivityEntry[];
}

export async function loadUserSuiteWorkspace(): Promise<LoadedWorkspaceData> {
  return apiFetch<LoadedWorkspaceData>('/api/workspace', { method: 'GET' });
}

export async function saveQrPresetDoc(item: SavedQrItem): Promise<SavedQrItem> {
  return apiFetch<SavedQrItem>('/api/workspace/qr-presets', {
    method: 'POST',
    body: item,
  });
}

export async function deleteQrPresetDoc(id: string): Promise<void> {
  await apiFetch(`/api/workspace/qr-presets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function checkShortSlugAvailability(
  rawSlug: string
): Promise<{ available: boolean; ownedByMe: boolean; normalizedSlug: string }> {
  const normalizedSlug = sanitizeCardSlug(rawSlug, '');
  if (!/^[a-z0-9-]{3,64}$/.test(normalizedSlug)) {
    return { available: false, ownedByMe: false, normalizedSlug };
  }
  return apiFetch<{ available: boolean; ownedByMe: boolean; normalizedSlug: string }>(
    `/api/workspace/short-urls/check?slug=${encodeURIComponent(normalizedSlug)}`,
    { method: 'GET' }
  );
}

export async function createNativeShortUrl(params: {
  slug: string;
  originalUrl: string;
  title: string;
}): Promise<{ slug: string; shortUrl: string }> {
  const res = await apiFetch<{ slug: string }>('/api/workspace/short-urls', {
    method: 'POST',
    body: params,
  });
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://arjenplus.app';
  return {
    slug: res.slug,
    shortUrl: `${origin}/r/${encodeURIComponent(res.slug)}`,
  };
}

export async function fetchPublicShortUrl(
  rawSlug: string
): Promise<{ originalUrl: string; title: string; isActive: boolean } | null> {
  const cleanSlug = rawSlug.trim().toLowerCase();
  if (!/^[a-z0-9-]{3,64}$/.test(cleanSlug)) {
    return null;
  }

  try {
    const res = await fetch(`/api/public/short-urls/${encodeURIComponent(cleanSlug)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      originalUrl?: string;
      title?: string;
      isActive?: boolean;
    };
    const originalUrl = typeof data.originalUrl === 'string' ? data.originalUrl.trim() : '';
    if (!/^https?:\/\//i.test(originalUrl)) {
      return null;
    }
    return {
      originalUrl,
      title: typeof data.title === 'string' ? data.title : 'Short Link',
      isActive: data.isActive !== false,
    };
  } catch {
    return null;
  }
}

export async function saveShortLinkDoc(item: ShortenedLinkItem): Promise<ShortenedLinkItem> {
  return apiFetch<ShortenedLinkItem>('/api/workspace/short-links', {
    method: 'POST',
    body: item,
  });
}

export async function updateShortLinkDoc(params: {
  id: string;
  slug: string;
  provider: ShortenedLinkItem['provider'];
  title: string;
  originalUrl: string;
  isActive: boolean;
}): Promise<{ title: string; originalUrl: string; isActive: boolean }> {
  return apiFetch<{ title: string; originalUrl: string; isActive: boolean }>(
    `/api/workspace/short-links/${encodeURIComponent(params.id)}`,
    {
      method: 'PATCH',
      body: {
        title: params.title,
        originalUrl: params.originalUrl,
        isActive: params.isActive,
      },
    }
  );
}

export async function incrementShortLinkClickDoc(id: string): Promise<void> {
  await apiFetch(`/api/workspace/short-links/${encodeURIComponent(id)}/click`, {
    method: 'POST',
    body: {},
  });
}

export async function deleteShortLinkDoc(id: string): Promise<void> {
  await apiFetch(`/api/workspace/short-links/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveSignatureProfileDoc(
  profile: SignatureProfile
): Promise<SignatureProfile> {
  return apiFetch<SignatureProfile>('/api/workspace/signature', {
    method: 'PUT',
    body: profile,
  });
}

export async function incrementMetricDoc(metricKey: keyof SuiteMetrics): Promise<void> {
  await apiFetch('/api/workspace/metrics/increment', {
    method: 'POST',
    body: { metricKey },
  });
}

export async function addActivityDoc(
  entry: Omit<ActivityEntry, 'id' | 'timestamp'>
): Promise<ActivityEntry> {
  return apiFetch<ActivityEntry>('/api/workspace/activity', {
    method: 'POST',
    body: entry,
  });
}

export async function saveEmployeeProfileAndCard(
  profile: EmployeeProfile,
  previousSlug?: string
): Promise<EmployeeProfile> {
  return apiFetch<EmployeeProfile>('/api/workspace/profile', {
    method: 'PUT',
    body: { profile, previousSlug },
  });
}

export async function fetchPublicBusinessCard(
  rawCardId: string
): Promise<PublicBusinessCard | null> {
  const cleanId = rawCardId.trim().toLowerCase();
  if (!/^[a-z0-9-]{3,64}$/.test(cleanId)) {
    return null;
  }

  try {
    const headers: Record<string, string> = {};
    if (inMemoryAuthToken) {
      headers.Authorization = `Bearer ${inMemoryAuthToken}`;
    }
    const res = await fetch(`/api/public/cards/${encodeURIComponent(cleanId)}`, { headers });
    if (!res.ok) return null;
    return (await res.json()) as PublicBusinessCard;
  } catch {
    return null;
  }
}

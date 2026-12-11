import { SignatureProfile } from '../types/suite';

const THEME_KEY = 'arjen_plus_theme_v1';

export const DEFAULT_SIGNATURE_PROFILE: SignatureProfile = {
  fullName: '',
  jobTitle: '',
  department: '',
  contactNumber: '',
  email: '',
  company: '',
  address: '',
};

export function loadThemePreference(): 'light' | 'dark' {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === 'dark' || stored === 'light') return stored;
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  localStorage.setItem(THEME_KEY, theme);
}

export function encodePortableUrl(url: string): string {
  const bytes = new TextEncoder().encode(url);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodePortableUrl(encoded: string): string | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = new TextDecoder().decode(bytes);
    if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

import { EmployeeProfile, PublicBusinessCard } from '../types/suite';

type CardContactSource = Pick<
  EmployeeProfile | PublicBusinessCard,
  | 'fullName'
  | 'jobTitle'
  | 'department'
  | 'company'
  | 'officeLocation'
  | 'email'
  | 'mobilePhone'
  | 'workPhone'
  | 'website'
  | 'bio'
>;

export function sanitizeCardSlug(raw: string, fallback = 'arjen-card'): string {
  const normalized = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (normalized.length >= 3) return normalized;
  return `${fallback.replace(/[^a-z0-9-]+/g, '-').slice(0, 50)}-card`.slice(0, 64);
}

export function generateDefaultCardSlug(fullName: string, email: string, uid: string): string {
  const baseSource =
    fullName.trim() ||
    (email ? email.split('@')[0] : '') ||
    `user-${uid.slice(0, 6).toLowerCase()}`;
  return sanitizeCardSlug(baseSource, `user-${uid.slice(0, 6).toLowerCase()}`);
}

export function getPublicCardUrl(slug: string): string {
  if (typeof window === 'undefined') {
    return `/?card=${encodeURIComponent(slug)}`;
  }
  return `${window.location.origin}/?card=${encodeURIComponent(slug)}`;
}

function escapeVCardText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildEmployeeVCard(card: CardContactSource): string {
  const fullName = card.fullName.trim() || 'Contact Card';
  const parts = fullName.split(/\s+/);
  const firstName = parts[0] || fullName;
  const lastName = parts.length > 1 ? parts.slice(1).join(' ') : '';

  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCardText(fullName)}`,
    `N:${escapeVCardText(lastName)};${escapeVCardText(firstName)};;;`,
  ];

  if (card.company.trim() || card.department.trim()) {
    const orgParts = [card.company.trim(), card.department.trim()].filter(Boolean);
    lines.push(`ORG:${orgParts.map(escapeVCardText).join(';')}`);
  }
  if (card.jobTitle.trim()) {
    lines.push(`TITLE:${escapeVCardText(card.jobTitle.trim())}`);
  }
  if (card.mobilePhone.trim()) {
    lines.push(`TEL;TYPE=CELL,VOICE:${card.mobilePhone.trim()}`);
  }
  if (card.workPhone.trim()) {
    lines.push(`TEL;TYPE=WORK,VOICE:${card.workPhone.trim()}`);
  }
  if (card.email.trim()) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${card.email.trim()}`);
  }
  if (card.officeLocation.trim()) {
    lines.push(`ADR;TYPE=WORK:;;${escapeVCardText(card.officeLocation.trim())};;;;`);
  }
  if (card.website.trim()) {
    lines.push(`URL:${card.website.trim()}`);
  }
  if (card.bio.trim()) {
    lines.push(`NOTE:${escapeVCardText(card.bio.trim())}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function downloadEmployeeVCard(card: CardContactSource, slug: string): void {
  const vcfContent = buildEmployeeVCard(card);
  const blob = new Blob([vcfContent], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeCardSlug(slug || card.fullName || 'contact-card')}.vcf`;
  link.click();
  URL.revokeObjectURL(url);
}

export function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function sanitizePhoneForHref(raw: string): string {
  return raw.replace(/[^+\d]/g, '');
}

export function formatViberDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11 && digits.startsWith('0')) {
    return `63${digits.slice(1)}`;
  }
  if (digits.length === 10 && digits.startsWith('9')) {
    return `63${digits}`;
  }
  return digits;
}

export function resolveCardViberNumber(card: {
  viberNumber?: string;
  mobilePhone?: string;
  workPhone?: string;
}): string {
  return (
    card.viberNumber?.trim() ||
    card.mobilePhone?.trim() ||
    card.workPhone?.trim() ||
    ''
  );
}

export function buildViberAddUri(raw: string): string {
  const digits = formatViberDigits(raw);
  return digits ? `viber://add?number=${digits}` : '';
}

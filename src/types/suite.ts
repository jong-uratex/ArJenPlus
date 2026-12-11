export type ToolId = 'overview' | 'profile' | 'security' | 'card' | 'qr' | 'shortener' | 'signature';

export type QrPayloadType = 'url' | 'text' | 'wifi' | 'vcard' | 'email';

export type CardThemeId = 'classic-blue' | 'deep-navy' | 'emerald-corporate' | 'slate-minimal';

export type BannerAnimationId =
  | 'slice-kenburns'
  | 'zoom-pan'
  | 'wave-ripple'
  | 'curtain-split'
  | 'parallax-glow';

export type ShortenerProvider =
  | 'native'
  | 'shlink'
  | 'kutt'
  | 'portable'
  | 'yourls'
  | 'uratex-portable';

export interface SavedQrItem {
  id: string;
  label: string;
  type: QrPayloadType;
  payload: string;
  fgColor: string;
  bgColor: string;
  includeLogo: boolean;
  createdAt: string;
}

export interface ShortenedLinkItem {
  id: string;
  title: string;
  originalUrl: string;
  shortUrl: string;
  slug: string;
  provider: ShortenerProvider;
  clicks: number;
  isActive?: boolean;
  createdAt: string;
}

export interface PublicShortUrl {
  id: string;
  ownerId: string;
  originalUrl: string;
  title: string;
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SignatureProfile {
  fullName: string;
  jobTitle: string;
  department: string;
  contactNumber: string;
  email: string;
  company: string;
  address: string;
}

export interface EmployeeProfile {
  fullName: string;
  jobTitle: string;
  department: string;
  company: string;
  officeLocation: string;
  email: string;
  mobilePhone: string;
  workPhone: string;
  website: string;
  bio: string;
  linkedinUrl: string;
  facebookUrl: string;
  viberNumber: string;
  whatsappNumber: string;
  avatarUrl: string;
  bannerUrl: string;
  bannerPosition?: string;
  bannerAnimation?: BannerAnimationId;
  cardSlug: string;
  cardTheme: CardThemeId;
  accentColor: string;
  cardPublished: boolean;
  updatedAt?: string;
}

export interface PublicBusinessCard {
  id: string;
  ownerId: string;
  isPublished: boolean;
  fullName: string;
  jobTitle: string;
  department: string;
  company: string;
  officeLocation: string;
  email: string;
  mobilePhone: string;
  workPhone: string;
  website: string;
  bio: string;
  linkedinUrl: string;
  facebookUrl: string;
  viberNumber: string;
  whatsappNumber: string;
  avatarUrl: string;
  bannerUrl: string;
  bannerPosition?: string;
  bannerAnimation?: BannerAnimationId;
  cardTheme: CardThemeId;
  accentColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface SuiteMetrics {
  qrGenerated: number;
  linksShortened: number;
  signaturesCreated: number;
  logosDownloaded: number;
}

export interface ActivityEntry {
  id: string;
  tool: Exclude<ToolId, 'overview'> | 'logos';
  action: string;
  detail: string;
  timestamp: string;
}

export interface AuthenticatorStatus {
  enabled: boolean;
  backupCodesRemaining: number;
  serverEncrypted: boolean;
  enrolledAt?: string;
  lastVerifiedAt?: string;
}

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  emailVerified: boolean;
  hasPassword: boolean;
}


import React, { useEffect, useState } from 'react';
import {
  Building2,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
} from 'lucide-react';
import { getCardThemeSpec, resolveCardBannerImage } from '../data/cardThemes';
import { BannerAnimationId, CardThemeId } from '../types/suite';
import {
  buildViberAddUri,
  normalizeExternalUrl,
  sanitizePhoneForHref,
} from '../utils/vcard';
import { AnimatedBannerEffect } from './AnimatedBannerEffect';

export interface DigitalCardDisplayData {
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
  bannerUrl?: string;
  bannerPosition?: string;
  bannerAnimation?: BannerAnimationId;
  cardSlug: string;
  cardTheme: CardThemeId;
  accentColor: string;
}

interface DigitalCardPreviewProps {
  data: DigitalCardDisplayData;
  onShare?: () => void;
  compact?: boolean;
  fitViewport?: boolean;
}

interface ContactItem {
  key: string;
  label: string;
  value: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  external?: boolean;
  fullWidth?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A+';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export const DigitalCardPreview: React.FC<DigitalCardPreviewProps> = ({
  data,
  onShare,
  compact = false,
  fitViewport = false,
}) => {
  const theme = getCardThemeSpec(data.cardTheme);
  const accent = data.accentColor || theme.accentColor;
  const bannerImageSrc = resolveCardBannerImage(data.bannerUrl);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setBannerFailed(false);
  }, [bannerImageSrc]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [data.avatarUrl]);

  const displayName = data.fullName.trim() || 'Your Name';
  const displayTitle = data.jobTitle.trim() || 'Role or Title';
  const displayDept = data.department.trim();
  const displayCompany = data.company.trim();
  const orgLine = [displayDept, displayCompany].filter(Boolean).join(' · ');
  const avatarSrc = !avatarFailed ? data.avatarUrl.trim() : '';

  const primaryPhone = data.mobilePhone.trim() || data.workPhone.trim();
  const cleanPhoneHref = primaryPhone ? `tel:${sanitizePhoneForHref(primaryPhone)}` : '';
  const cleanEmailHref = data.email.trim() ? `mailto:${data.email.trim()}` : '';
  const cleanWebsiteHref = data.website.trim() ? normalizeExternalUrl(data.website) : '';
  const cleanLinkedinHref = data.linkedinUrl.trim() ? normalizeExternalUrl(data.linkedinUrl) : '';
  const cleanFacebookHref = data.facebookUrl.trim() ? normalizeExternalUrl(data.facebookUrl) : '';
  const whatsappDigits = data.whatsappNumber.replace(/\D/g, '');
  const cleanWhatsappHref = whatsappDigits ? `https://wa.me/${whatsappDigits}` : '';
  const cleanViberHref = buildViberAddUri(data.viberNumber);

  const contactItems: ContactItem[] = [];

  if (data.mobilePhone.trim()) {
    contactItems.push({
      key: 'mobile',
      label: 'Mobile',
      value: data.mobilePhone.trim(),
      href: `tel:${sanitizePhoneForHref(data.mobilePhone)}`,
      icon: Phone,
    });
  }
  if (data.workPhone.trim()) {
    contactItems.push({
      key: 'work',
      label: 'Direct Line',
      value: data.workPhone.trim(),
      href: `tel:${sanitizePhoneForHref(data.workPhone)}`,
      icon: Phone,
    });
  }
  if (cleanViberHref) {
    contactItems.push({
      key: 'viber',
      label: 'Viber',
      value: data.viberNumber.trim(),
      href: cleanViberHref,
      icon: MessageCircle,
    });
  }
  if (cleanWhatsappHref) {
    contactItems.push({
      key: 'whatsapp',
      label: 'WhatsApp',
      value: data.whatsappNumber.trim(),
      href: cleanWhatsappHref,
      icon: MessageCircle,
      external: true,
    });
  }
  if (data.email.trim()) {
    contactItems.push({
      key: 'email',
      label: 'Email',
      value: data.email.trim(),
      href: cleanEmailHref,
      icon: Mail,
      fullWidth: true,
    });
  }
  if (cleanWebsiteHref) {
    contactItems.push({
      key: 'website',
      label: 'Website',
      value: data.website.trim().replace(/^https?:\/\//i, ''),
      href: cleanWebsiteHref,
      icon: Globe,
      external: true,
    });
  }
  if (data.officeLocation.trim()) {
    contactItems.push({
      key: 'office',
      label: 'Location',
      value: data.officeLocation.trim(),
      icon: MapPin,
      fullWidth: true,
    });
  }
  if (cleanLinkedinHref) {
    contactItems.push({
      key: 'linkedin',
      label: 'LinkedIn',
      value: data.linkedinUrl.trim().replace(/^https?:\/\/(www\.)?/i, ''),
      href: cleanLinkedinHref,
      icon: ExternalLink,
      external: true,
    });
  }
  if (cleanFacebookHref) {
    contactItems.push({
      key: 'facebook',
      label: 'Facebook',
      value: data.facebookUrl.trim().replace(/^https?:\/\/(www\.)?/i, ''),
      href: cleanFacebookHref,
      icon: ExternalLink,
      external: true,
    });
  }

  if (fitViewport) {
    const compactGridItems = contactItems.filter((item) => !item.fullWidth);
    if (compactGridItems.length % 2 === 1) {
      const websiteItem = compactGridItems.find((item) => item.key === 'website');
      if (websiteItem) {
        websiteItem.fullWidth = true;
      } else {
        compactGridItems[compactGridItems.length - 1].fullWidth = true;
      }
    }
  }

  return (
    <div
      className={
        fitViewport
          ? 'w-full max-w-[400px] sm:max-w-[460px] mx-auto bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-md overflow-hidden flex flex-col'
          : 'w-full max-w-[390px] mx-auto bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-md overflow-hidden'
      }
    >
      {/* Curved Brand Header */}
      <div
        className={`relative w-full shrink-0 overflow-hidden ${
          fitViewport
            ? 'h-[340px] sm:h-[350px] md:h-[360px]'
            : compact
            ? 'h-28'
            : 'h-[350px]'
        }`}
        style={{ background: theme.headerGradient }}
      >
        <AnimatedBannerEffect
          imageSrc={bannerImageSrc && !bannerFailed ? bannerImageSrc : null}
          bannerPosition={data.bannerPosition}
          animationEffect={data.bannerAnimation}
          fallbackGradient={theme.headerGradient}
          onImageError={() => setBannerFailed(true)}
        />

        {/* Curved White Divider */}
        <svg
          viewBox="0 0 400 48"
          preserveAspectRatio="none"
          className={`absolute bottom-0 left-0 z-10 pointer-events-none w-full text-white fill-current block ${
            fitViewport ? 'h-8 sm:h-10' : 'h-10'
          }`}
          aria-hidden="true"
        >
          <path d="M0,48 L0,18 Q130,52 260,22 T400,14 L400,48 Z" />
        </svg>
      </div>

      {/* Avatar & Identity Block */}
      <div
        className={`relative z-10 min-w-0 ${
          fitViewport
            ? 'px-4 pb-3.5 sm:px-6 sm:pb-5 -mt-9 sm:-mt-11 flex-1 min-h-0 flex flex-col justify-between'
            : 'px-6 pb-6 -mt-12'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-end justify-between gap-3">
            <div
              className={`${
                fitViewport ? 'w-16 h-16 sm:w-20 sm:h-20' : 'w-24 h-24'
              } rounded-full border-4 border-white shadow-sm flex items-center justify-center shrink-0 overflow-hidden`}
              style={{ backgroundColor: avatarSrc ? '#ffffff' : accent }}
            >
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover block"
                  draggable={false}
                />
              ) : (
                <span
                  className={`font-display font-bold text-white tracking-tight ${
                    fitViewport ? 'text-lg sm:text-xl' : 'text-2xl'
                  }`}
                >
                  {getInitials(displayName)}
                </span>
              )}
            </div>

            {onShare && (
              <button
                type="button"
                onClick={onShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors mb-1 whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            )}
          </div>

          <div className={fitViewport ? 'mt-2 sm:mt-3 space-y-0.5 min-w-0' : 'mt-3.5 space-y-1 min-w-0'}>
            <h2
              className={`font-display font-bold tracking-tight text-slate-900 leading-tight truncate ${
                fitViewport ? 'text-lg sm:text-xl' : 'text-xl'
              }`}
            >
              {displayName}
            </h2>
            <p
              className={`font-semibold truncate ${
                fitViewport ? 'text-xs sm:text-sm' : 'text-sm'
              }`}
              style={{ color: accent }}
            >
              {displayTitle}
            </p>
            {orgLine && (
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-600 min-w-0">
                <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{orgLine}</span>
              </div>
            )}
          </div>

          {data.bio.trim() && (
            <p
              className={
                fitViewport
                  ? 'mt-1.5 sm:mt-2 text-[11px] sm:text-xs text-slate-600 leading-snug line-clamp-2'
                  : 'mt-3 text-xs text-slate-600 leading-relaxed'
              }
            >
              {data.bio.trim()}
            </p>
          )}
        </div>

        {/* Quick Action Row: Call, Email, Web */}
        <div
          className={`grid grid-cols-3 gap-2 border-t border-slate-100 shrink-0 ${
            fitViewport ? 'mt-2.5 pt-2 sm:mt-3.5 sm:pt-3' : 'mt-5 pt-4'
          }`}
        >
          <a
            href={cleanPhoneHref || '#'}
            onClick={(e) => {
              if (!cleanPhoneHref) e.preventDefault();
            }}
            className={`flex flex-col items-center gap-1 rounded-lg transition-colors ${
              fitViewport ? 'py-1 sm:py-1.5' : 'py-2 gap-1.5'
            } ${
              cleanPhoneHref
                ? 'hover:bg-slate-50 text-slate-800'
                : 'opacity-40 cursor-not-allowed text-slate-400'
            }`}
          >
            <span
              className={`${
                fitViewport ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-9 h-9'
              } rounded-full flex items-center justify-center text-white`}
              style={{ backgroundColor: accent }}
            >
              <Phone className="w-4 h-4" />
            </span>
            <span className="text-[11px] font-medium whitespace-nowrap">Call</span>
          </a>

          <a
            href={cleanEmailHref || '#'}
            onClick={(e) => {
              if (!cleanEmailHref) e.preventDefault();
            }}
            className={`flex flex-col items-center gap-1 rounded-lg transition-colors ${
              fitViewport ? 'py-1 sm:py-1.5' : 'py-2 gap-1.5'
            } ${
              cleanEmailHref
                ? 'hover:bg-slate-50 text-slate-800'
                : 'opacity-40 cursor-not-allowed text-slate-400'
            }`}
          >
            <span
              className={`${
                fitViewport ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-9 h-9'
              } rounded-full flex items-center justify-center text-white`}
              style={{ backgroundColor: accent }}
            >
              <Mail className="w-4 h-4" />
            </span>
            <span className="text-[11px] font-medium whitespace-nowrap">Email</span>
          </a>

          <a
            href={cleanWebsiteHref || '#'}
            target={cleanWebsiteHref ? '_blank' : undefined}
            rel={cleanWebsiteHref ? 'noopener noreferrer' : undefined}
            onClick={(e) => {
              if (!cleanWebsiteHref) e.preventDefault();
            }}
            className={`flex flex-col items-center gap-1 rounded-lg transition-colors ${
              fitViewport ? 'py-1 sm:py-1.5' : 'py-2 gap-1.5'
            } ${
              cleanWebsiteHref
                ? 'hover:bg-slate-50 text-slate-800'
                : 'opacity-40 cursor-not-allowed text-slate-400'
            }`}
          >
            <span
              className={`${
                fitViewport ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-9 h-9'
              } rounded-full flex items-center justify-center text-white`}
              style={{ backgroundColor: accent }}
            >
              <Globe className="w-4 h-4" />
            </span>
            <span className="text-[11px] font-medium whitespace-nowrap">Web</span>
          </a>
        </div>

        {/* Contact Details */}
        {contactItems.length > 0 &&
          (fitViewport ? (
            <div className="mt-2 pt-2 sm:mt-3 sm:pt-3 border-t border-slate-100 grid grid-cols-2 gap-x-2.5 gap-y-2 min-w-0">
              {contactItems.map((item) => {
                const Icon = item.icon;
                const inner = (
                  <div className="flex items-start gap-2 min-w-0">
                    <div
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 bg-slate-100"
                      style={{ color: accent }}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] sm:text-[11px] font-medium text-slate-400 leading-none">
                        {item.label}
                      </div>
                      <div
                        title={item.value}
                        className={`text-[11px] sm:text-xs font-medium text-slate-800 leading-snug mt-0.5 ${
                          item.key === 'office' ? 'line-clamp-2 break-words' : 'truncate'
                        }`}
                      >
                        {item.value}
                      </div>
                    </div>
                  </div>
                );

                const spanClass = item.fullWidth ? 'col-span-2 min-w-0' : 'col-span-1 min-w-0';

                if (!item.href) {
                  return (
                    <div key={item.key} className={spanClass}>
                      {inner}
                    </div>
                  );
                }

                return (
                  <a
                    key={item.key}
                    href={item.href}
                    target={item.external ? '_blank' : undefined}
                    rel={item.external ? 'noopener noreferrer' : undefined}
                    className={`${spanClass} block hover:bg-slate-50/90 rounded-lg p-1 -m-1 transition-colors`}
                  >
                    {inner}
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 pt-3 border-t border-slate-100 divide-y divide-slate-100">
              {contactItems.map((item) => {
                const Icon = item.icon;
                const inner = (
                  <div className="flex items-start gap-3 py-2.5">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 bg-slate-100"
                      style={{ color: accent }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-slate-400">
                        {item.label}
                      </div>
                      <div className="text-xs font-medium text-slate-800 break-words leading-snug mt-0.5">
                        {item.value}
                      </div>
                    </div>
                  </div>
                );

                if (!item.href) {
                  return <div key={item.key}>{inner}</div>;
                }

                return (
                  <a
                    key={item.key}
                    href={item.href}
                    target={item.external ? '_blank' : undefined}
                    rel={item.external ? 'noopener noreferrer' : undefined}
                    className="block hover:bg-slate-50/90 -mx-2 px-2 rounded-lg transition-colors"
                  >
                    {inner}
                  </a>
                );
              })}
            </div>
          ))}
      </div>
    </div>
  );
};

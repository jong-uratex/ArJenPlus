import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mail,
  Palette,
  QrCode,
  Save,
  Sparkles,
  Upload,
  UserCog,
} from 'lucide-react';
import { AnimatedCardBackground } from '../components/AnimatedCardBackground';
import { CardShareModal } from '../components/CardShareModal';
import { DigitalCardPreview } from '../components/DigitalCardPreview';
import {
  CARD_THEMES,
  DEFAULT_CARD_BANNER_URL,
  getCardThemeSpec,
  resolveCardBannerImage,
} from '../data/cardThemes';
import { BannerAnimationId, EmployeeProfile } from '../types/suite';
import {
  BANNER_ANIMATION_OPTIONS,
  compressBannerFile,
  formatBannerPosition,
  normalizeBannerAnimation,
  normalizeBannerPosition,
  parseBannerPosition,
} from '../utils/cardBanner';
import { buildBrandedCardQrSvg, drawBrandedCardQrToCanvas } from '../utils/cardQr';
import {
  buildEmployeeVCard,
  buildViberAddUri,
  downloadEmployeeVCard,
  getPublicCardUrl,
  resolveCardViberNumber,
  sanitizeCardSlug,
} from '../utils/vcard';

interface DigitalCardViewProps {
  profile: EmployeeProfile;
  onEditProfile: () => void;
  onUpdateProfile: (next: EmployeeProfile, previousSlug?: string) => Promise<EmployeeProfile>;
  onShortenCardUrl: (url: string) => void;
  onExported: (action: string, detail: string) => void;
}

export const DigitalCardView: React.FC<DigitalCardViewProps> = ({
  profile,
  onEditProfile,
  onUpdateProfile,
  onShortenCardUrl,
  onExported,
}) => {
  const [qrMode, setQrMode] = useState<'link' | 'vcard' | 'viber'>('link');
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [slugDraft, setSlugDraft] = useState(profile.cardSlug);
  const [slugSaved, setSlugSaved] = useState(false);
  const [bannerUrlDraft, setBannerUrlDraft] = useState(
    () => profile.bannerUrl || DEFAULT_CARD_BANNER_URL
  );
  const [positionDraft, setPositionDraft] = useState(() =>
    normalizeBannerPosition(profile.bannerPosition)
  );
  const [animationDraft, setAnimationDraft] = useState<BannerAnimationId>(() =>
    normalizeBannerAnimation(profile.bannerAnimation)
  );
  const [themeDraft, setThemeDraft] = useState<EmployeeProfile['cardTheme']>(
    () => profile.cardTheme
  );
  const [accentDraft, setAccentDraft] = useState(() => profile.accentColor);
  const [savingBannerTheme, setSavingBannerTheme] = useState(false);
  const [bannerThemeSaved, setBannerThemeSaved] = useState(false);
  const [updatingMeta, setUpdatingMeta] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSlugDraft(profile.cardSlug);
  }, [profile.cardSlug]);

  useEffect(() => {
    setBannerUrlDraft(profile.bannerUrl || DEFAULT_CARD_BANNER_URL);
    setPositionDraft(normalizeBannerPosition(profile.bannerPosition));
    setAnimationDraft(normalizeBannerAnimation(profile.bannerAnimation));
    setThemeDraft(profile.cardTheme);
    setAccentDraft(profile.accentColor);
  }, [
    profile.bannerUrl,
    profile.bannerPosition,
    profile.bannerAnimation,
    profile.cardTheme,
    profile.accentColor,
  ]);

  const draftProfile = useMemo<EmployeeProfile>(
    () => ({
      ...profile,
      bannerUrl: bannerUrlDraft,
      bannerPosition: positionDraft,
      bannerAnimation: animationDraft,
      cardTheme: themeDraft,
      accentColor: accentDraft,
    }),
    [profile, bannerUrlDraft, positionDraft, animationDraft, themeDraft, accentDraft]
  );

  const shareUrl = useMemo(() => getPublicCardUrl(profile.cardSlug), [profile.cardSlug]);
  const viberUri = useMemo(
    () => buildViberAddUri(resolveCardViberNumber(profile)),
    [profile]
  );
  const qrPayload = useMemo(() => {
    if (qrMode === 'vcard') return buildEmployeeVCard(profile);
    if (qrMode === 'viber') return viberUri;
    return shareUrl;
  }, [qrMode, shareUrl, viberUri, profile]);

  const themeSpec = getCardThemeSpec(themeDraft);
  const qrForeground = accentDraft || themeSpec.accentColor;
  const resolvedBannerImage = resolveCardBannerImage(bannerUrlDraft);

  const hasBannerThemeChanges = useMemo(() => {
    const savedBanner = profile.bannerUrl || DEFAULT_CARD_BANNER_URL;
    const savedPos = normalizeBannerPosition(profile.bannerPosition);
    const savedAnim = normalizeBannerAnimation(profile.bannerAnimation);
    const savedAccent =
      profile.accentColor || getCardThemeSpec(profile.cardTheme).accentColor;
    return (
      bannerUrlDraft !== savedBanner ||
      positionDraft !== savedPos ||
      animationDraft !== savedAnim ||
      themeDraft !== profile.cardTheme ||
      accentDraft !== savedAccent
    );
  }, [
    profile.bannerUrl,
    profile.bannerPosition,
    profile.bannerAnimation,
    profile.cardTheme,
    profile.accentColor,
    bannerUrlDraft,
    positionDraft,
    animationDraft,
    themeDraft,
    accentDraft,
  ]);

  useEffect(() => {
    if (!canvasRef.current || !qrPayload) return;
    void drawBrandedCardQrToCanvas(canvasRef.current, qrPayload, qrForeground, 240);
  }, [qrPayload, qrForeground]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const qrModeLabel =
    qrMode === 'link'
      ? 'Profile Link'
      : qrMode === 'vcard'
      ? 'Save to Phone (vCard)'
      : 'Save to Viber';

  const handleDownloadQrPng = async () => {
    if (!qrPayload) return;
    const offscreen = document.createElement('canvas');
    await drawBrandedCardQrToCanvas(offscreen, qrPayload, qrForeground, 1024);
    const link = document.createElement('a');
    link.download = `${profile.cardSlug || 'arjen-card'}-${qrMode}-qr.png`;
    link.href = offscreen.toDataURL('image/png');
    link.click();
    onExported(
      `Exported Digital Card QR (${profile.fullName || profile.cardSlug})`,
      `${qrModeLabel} · 1024px PNG`
    );
  };

  const handleDownloadQrSvg = async () => {
    if (!qrPayload) return;
    const svgString = await buildBrandedCardQrSvg(qrPayload, qrForeground);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${profile.cardSlug || 'arjen-card'}-${qrMode}-qr.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    onExported(
      `Exported Digital Card QR (${profile.fullName || profile.cardSlug})`,
      `${qrModeLabel} · Vector SVG`
    );
  };

  const handleTogglePublished = async () => {
    setMetaError(null);
    setUpdatingMeta(true);
    try {
      await onUpdateProfile(
        { ...profile, cardPublished: !profile.cardPublished },
        profile.cardSlug
      );
    } catch (err) {
      setMetaError(err instanceof Error ? err.message : 'Unable to update card visibility.');
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleSaveSlug = async () => {
    const clean = sanitizeCardSlug(slugDraft, '');
    if (clean.length < 3) {
      setMetaError('Custom card link slug must be at least 3 characters (letters, numbers, or hyphens).');
      return;
    }
    if (clean === profile.cardSlug) return;
    setMetaError(null);
    setUpdatingMeta(true);
    try {
      const saved = await onUpdateProfile({ ...profile, cardSlug: clean }, profile.cardSlug);
      setSlugDraft(saved.cardSlug);
      setSlugSaved(true);
      window.setTimeout(() => setSlugSaved(false), 1800);
    } catch (err) {
      setMetaError(err instanceof Error ? err.message : 'Unable to update custom card link slug.');
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleDraftThemeSelect = (themeId: EmployeeProfile['cardTheme']) => {
    const spec = getCardThemeSpec(themeId);
    setBannerThemeSaved(false);
    setThemeDraft(spec.id);
    setAccentDraft(spec.accentColor);
  };

  const handleDraftBannerChange = (nextBannerUrl: string) => {
    setBannerThemeSaved(false);
    setBannerUrlDraft(nextBannerUrl);
  };

  const handleBannerFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMetaError(null);
    setBannerThemeSaved(false);
    try {
      const compressed = await compressBannerFile(file);
      setBannerUrlDraft(compressed);
    } catch (err) {
      setMetaError(err instanceof Error ? err.message : 'Unable to read banner photo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDraftPositionChange = (nextPos: string) => {
    setBannerThemeSaved(false);
    setPositionDraft(normalizeBannerPosition(nextPos));
  };

  const handleDraftAnimationSelect = (nextAnim: BannerAnimationId) => {
    setBannerThemeSaved(false);
    setAnimationDraft(nextAnim);
  };

  const handleSaveBannerAndTheme = async () => {
    if (!hasBannerThemeChanges || savingBannerTheme) return;
    setMetaError(null);
    setSavingBannerTheme(true);
    try {
      await onUpdateProfile(
        {
          ...profile,
          bannerUrl: bannerUrlDraft,
          bannerPosition: normalizeBannerPosition(positionDraft),
          bannerAnimation: normalizeBannerAnimation(animationDraft),
          cardTheme: themeDraft,
          accentColor: accentDraft,
        },
        profile.cardSlug
      );
      setBannerThemeSaved(true);
      window.setTimeout(() => setBannerThemeSaved(false), 2400);
    } catch (err) {
      setMetaError(
        err instanceof Error ? err.message : 'Unable to save banner and theme settings.'
      );
    } finally {
      setSavingBannerTheme(false);
    }
  };

  const parsedDraftPosition = useMemo(
    () => parseBannerPosition(positionDraft),
    [positionDraft]
  );

  const mailtoShareHref = `mailto:?subject=${encodeURIComponent(
    `${profile.fullName || 'Digital'} Business Card`
  )}&body=${encodeURIComponent(
    `Connect with ${profile.fullName || 'me'}${profile.company ? ` at ${profile.company}` : ''}:\n${shareUrl}`
  )}`;

  const needsProfileCompletion = !profile.fullName.trim() || (!profile.email.trim() && !profile.mobilePhone.trim());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            Digital Business Card
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Share your interactive digital contact card via QR scan, custom link, or instant vCard download.
          </p>
        </div>

        <button
          type="button"
          onClick={onEditProfile}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-[#161b22] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <UserCog className="w-3.5 h-3.5" />
          <span>Edit Profile Details</span>
        </button>
      </div>

      {needsProfileCompletion && (
        <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
          <span>
            Complete your Profile (Full Name, Role, and Phone/Email) and click{' '}
            <strong>Save Profile</strong> to update your live business card.
          </span>
          <button
            type="button"
            onClick={onEditProfile}
            className="px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap self-start sm:self-auto"
          >
            Complete Profile
          </button>
        </div>
      )}

      {metaError && (
        <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
          {metaError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 relative overflow-hidden flex flex-col items-center bg-[#04152d] border border-[#dee2e6] dark:border-slate-800 rounded-lg p-5 sm:p-6">
          <AnimatedCardBackground
            cardTheme={themeDraft}
            accentColor={accentDraft}
            className="absolute inset-0 z-0"
          />
          <div className="relative z-10 w-full">
            <DigitalCardPreview
              data={draftProfile}
              onShare={() => setShowShareModal(true)}
            />
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#dee2e6] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Card Banner &amp; Theme
              </h2>
              <div className="flex items-center gap-2.5">
                {bannerThemeSaved && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved across browsers</span>
                  </span>
                )}
                {!bannerThemeSaved && hasBannerThemeChanges && (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                    Unsaved changes
                  </span>
                )}
                <button
                  type="button"
                  disabled={savingBannerTheme || !hasBannerThemeChanges}
                  onClick={handleSaveBannerAndTheme}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap"
                >
                  {savingBannerTheme ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : bannerThemeSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Settings</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="p-5 space-y-5">
              <div className="space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Header Photo Banner
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                  <div
                    className="w-28 h-24 rounded-lg overflow-hidden border border-[#dee2e6] dark:border-slate-700 relative shrink-0"
                    style={{ background: themeSpec.headerGradient }}
                  >
                    {resolvedBannerImage && (
                      <img
                        src={resolvedBannerImage}
                        alt="Card banner preview"
                        referrerPolicy="no-referrer"
                        style={{ objectPosition: positionDraft }}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={bannerInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleBannerFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={savingBannerTheme}
                      onClick={() => bannerInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Photo Banner</span>
                    </button>

                    {bannerUrlDraft !== DEFAULT_CARD_BANNER_URL && (
                      <button
                        type="button"
                        disabled={savingBannerTheme}
                        onClick={() => handleDraftBannerChange(DEFAULT_CARD_BANNER_URL)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Default Sky Photo</span>
                      </button>
                    )}

                    {bannerUrlDraft !== 'none' && (
                      <button
                        type="button"
                        disabled={savingBannerTheme}
                        onClick={() => handleDraftBannerChange('none')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Solid Theme Only</span>
                      </button>
                    )}
                  </div>
                </div>

                {bannerUrlDraft !== 'none' && (
                  <div className="pt-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Banner Image Position
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {positionDraft}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { label: 'Top', value: '50% 0%' },
                        { label: 'Center', value: '50% 50%' },
                        { label: 'Bottom', value: '50% 100%' },
                        { label: 'Left', value: '0% 50%' },
                        { label: 'Right', value: '100% 50%' },
                      ].map((preset) => {
                        const active = positionDraft === preset.value;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            disabled={savingBannerTheme}
                            onClick={() => handleDraftPositionChange(preset.value)}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              active
                                ? 'border-[#0054A6] bg-[#0054A6] text-white dark:border-blue-500 dark:bg-blue-600'
                                : 'border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          <span>Horizontal (Left → Right)</span>
                          <span className="font-mono tabular-nums">{parsedDraftPosition.x}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={parsedDraftPosition.x}
                          onChange={(e) =>
                            handleDraftPositionChange(
                              formatBannerPosition(Number(e.target.value), parsedDraftPosition.y)
                            )
                          }
                          className="w-full accent-[#0054A6]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                          <span>Vertical (Top → Bottom)</span>
                          <span className="font-mono tabular-nums">{parsedDraftPosition.y}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={parsedDraftPosition.y}
                          onChange={(e) =>
                            handleDraftPositionChange(
                              formatBannerPosition(parsedDraftPosition.x, Number(e.target.value))
                            )
                          }
                          className="w-full accent-[#0054A6]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#0054A6] dark:text-blue-400" />
                    <span>Banner Animation Effect</span>
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Live preview on card
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {BANNER_ANIMATION_OPTIONS.map((effect) => {
                    const active = animationDraft === effect.id;
                    return (
                      <button
                        key={effect.id}
                        type="button"
                        disabled={savingBannerTheme}
                        onClick={() => handleDraftAnimationSelect(effect.id)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-[#0054A6] bg-[#0054A6]/5 dark:border-blue-400 dark:bg-blue-500/10'
                            : 'border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {effect.name}
                          </span>
                          {active && (
                            <Check className="w-3.5 h-3.5 text-[#0054A6] dark:text-blue-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {effect.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Accent &amp; Fallback Color Theme
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {CARD_THEMES.map((themeItem) => {
                    const active = themeDraft === themeItem.id;
                    return (
                      <button
                        key={themeItem.id}
                        type="button"
                        disabled={savingBannerTheme}
                        onClick={() => handleDraftThemeSelect(themeItem.id)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-[#0054A6] bg-[#0054A6]/5 dark:border-blue-400 dark:bg-blue-500/10'
                            : 'border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div
                          className="h-5 w-full rounded mb-2"
                          style={{ background: themeItem.headerGradient }}
                        />
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {themeItem.name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {hasBannerThemeChanges
                    ? 'Preview updates live. Click Save Settings to sync across browsers and your public card.'
                    : 'Your banner photo, position, animation, and color theme are saved to your account.'}
                </p>
                <button
                  type="button"
                  disabled={savingBannerTheme || !hasBannerThemeChanges}
                  onClick={handleSaveBannerAndTheme}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap self-start sm:self-auto"
                >
                  {savingBannerTheme ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : bannerThemeSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Banner &amp; Theme Saved</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Banner &amp; Theme</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Shareable Link & Quick Distribution */}
          <div className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#dee2e6] dark:border-slate-800 flex items-center justify-between gap-3">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Share &amp; Distribute
              </h2>
              <button
                type="button"
                onClick={handleTogglePublished}
                disabled={updatingMeta}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                  profile.cardPublished
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {updatingMeta ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : profile.cardPublished ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span>{profile.cardPublished ? 'Published Publicly' : 'Hidden Draft'}</span>
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Custom Card Link Slug
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={slugDraft}
                    onChange={(e) =>
                      setSlugDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                    }
                    placeholder="alex-rivera"
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                  <button
                    type="button"
                    disabled={updatingMeta || !slugDraft.trim() || slugDraft === profile.cardSlug}
                    onClick={handleSaveSlug}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                  >
                    {slugSaved ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Slug Updated</span>
                      </>
                    ) : (
                      <span>Update Slug</span>
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Public Card Link
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Live Card</span>
                </a>

                <button
                  type="button"
                  onClick={() => onShortenCardUrl(shareUrl)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Shorten Card Link</span>
                </button>

                <a
                  href={mailtoShareHref}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email My Card</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    downloadEmployeeVCard(profile, profile.cardSlug);
                    onExported(
                      `Downloaded Card Contact (${profile.fullName || profile.cardSlug})`,
                      'vCard (.vcf)'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .vcf</span>
                </button>
              </div>
            </div>
          </div>

          {/* Scan to Connect QR Code */}
          <div className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#dee2e6] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#0054A6] dark:text-blue-400" />
                <span>Scan to Save Contact</span>
              </h2>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
                <button
                  type="button"
                  onClick={() => setQrMode('link')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    qrMode === 'link'
                      ? 'bg-white dark:bg-slate-700 text-[#0054A6] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Profile Link
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('vcard')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    qrMode === 'vcard'
                      ? 'bg-white dark:bg-slate-700 text-[#0054A6] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Save to Phone
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('viber')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    qrMode === 'viber'
                      ? 'bg-white dark:bg-slate-700 text-[#0054A6] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Save to Viber
                </button>
              </div>
            </div>

            <div className="p-5 flex flex-col sm:flex-row items-center gap-6">
              {qrPayload ? (
                <div className="p-3 bg-white rounded-xl border border-[#dee2e6] shadow-xs shrink-0">
                  <canvas ref={canvasRef} className="w-[180px] h-[180px] block" />
                </div>
              ) : (
                <div className="w-[206px] h-[206px] p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 flex items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  Add a Viber or mobile number in My Profile first.
                </div>
              )}

              <div className="flex-1 space-y-3 min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {qrMode === 'link'
                    ? 'QR for Profile Link'
                    : qrMode === 'vcard'
                    ? 'QR to Save Contact to Phone'
                    : 'QR to Save Contact to Viber'}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {qrMode === 'link'
                    ? 'Scanning opens your mobile business card in any browser with clickable phone, messaging, and one-tap Save Contact.'
                    : qrMode === 'vcard'
                    ? 'Encodes your phone number and contact details directly inside the QR matrix so phones save your contact without internet.'
                    : viberUri
                    ? `Scanning launches Viber directly using ${viberUri} so contacts can save and chat immediately.`
                    : 'Add a Viber or mobile number in My Profile to generate a direct Viber contact QR code.'}
                </p>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!qrPayload}
                    onClick={handleDownloadQrPng}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] disabled:opacity-45 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={!qrPayload}
                    onClick={handleDownloadQrSvg}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed text-white dark:text-slate-900 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR SVG</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <CardShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        card={draftProfile}
        initialOption={qrMode === 'vcard' ? 'phone' : qrMode}
        onExported={onExported}
      />
    </div>
  );
};

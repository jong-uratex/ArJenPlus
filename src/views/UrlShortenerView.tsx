import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Link2,
  MousePointerClick,
  PauseCircle,
  Pencil,
  PlayCircle,
  QrCode,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ShortenedLinkItem, ShortenerProvider } from '../types/suite';
import { encodePortableUrl } from '../utils/storage';
import { sanitizeCardSlug } from '../utils/vcard';
import {
  EMPTY_UTM_PARAMS,
  UTM_CHANNEL_PRESETS,
  UtmParams,
  buildUtmCampaignUrl,
} from '../utils/utmBuilder';
import {
  SlugConflictError,
  generateRandomShortSlug,
} from '../services/suiteApiService';

interface UrlShortenerViewProps {
  links: ShortenedLinkItem[];
  prefillUrl?: string;
  onClearPrefill?: () => void;
  onAddLink: (link: ShortenedLinkItem) => void;
  onUpdateLink: (params: {
    id: string;
    slug: string;
    provider: ShortenerProvider;
    title: string;
    originalUrl: string;
    isActive: boolean;
  }) => Promise<void>;
  onDeleteLink: (id: string) => void;
  onIncrementClick: (id: string) => void;
  onGenerateQrForUrl: (url: string) => void;
  onCreateNativeShortUrl: (params: {
    slug: string;
    originalUrl: string;
    title: string;
  }) => Promise<{ slug: string; shortUrl: string }>;
  onCheckSlugAvailability?: (
    slug: string
  ) => Promise<{ available: boolean; ownedByMe: boolean; normalizedSlug: string }>;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const UrlShortenerView: React.FC<UrlShortenerViewProps> = ({
  links,
  prefillUrl,
  onClearPrefill,
  onAddLink,
  onUpdateLink,
  onDeleteLink,
  onIncrementClick,
  onGenerateQrForUrl,
  onCreateNativeShortUrl,
  onCheckSlugAvailability,
}) => {
  const [originalUrl, setOriginalUrl] = useState('');
  const [title, setTitle] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [mode, setMode] = useState<'native' | 'portable'>('native');

  // UTM tagging
  const [utmOpen, setUtmOpen] = useState(false);
  const [utmParams, setUtmParams] = useState<UtmParams>(EMPTY_UTM_PARAMS);

  // Slug availability feedback
  const [slugCheckState, setSlugCheckState] = useState<{
    status: 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
    message?: string;
  }>({ status: 'idle' });

  // Submit & UI states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [lastCreatedUrl, setLastCreatedUrl] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'paused' | 'native' | 'portable'>(
    'all'
  );

  // Edit modal / inline row state
  const [editingItem, setEditingItem] = useState<ShortenedLinkItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  useEffect(() => {
    if (prefillUrl) {
      setOriginalUrl(prefillUrl);
      onClearPrefill?.();
    }
  }, [prefillUrl, onClearPrefill]);

  const effectiveDestinationUrl = useMemo(() => {
    const normalized = normalizeUrlInput(originalUrl);
    if (!normalized) return '';
    const hasUtm = Object.values(utmParams).some((v) => v.trim().length > 0);
    if (!hasUtm) return normalized;
    const built = buildUtmCampaignUrl(normalized, utmParams, true);
    return built.isValidBaseUrl ? built.url : normalized;
  }, [originalUrl, utmParams]);

  const previewShortUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://arjenplus.app';
    if (mode === 'portable') {
      return `${origin}/?u=...`;
    }
    const clean = customSlug.trim()
      ? sanitizeCardSlug(customSlug.trim(), '')
      : 'xxxxxx';
    return `${origin}/r/${clean || 'xxxxxx'}`;
  }, [mode, customSlug]);

  const handleCheckSlug = async (slugToCheck: string) => {
    const trimmed = slugToCheck.trim();
    if (!trimmed) {
      setSlugCheckState({ status: 'idle' });
      return;
    }
    const normalized = sanitizeCardSlug(trimmed, '');
    if (!/^[a-z0-9-]{3,64}$/.test(normalized)) {
      setSlugCheckState({
        status: 'invalid',
        message: 'Use 3–64 lowercase letters, numbers, or hyphens.',
      });
      return;
    }
    if (!onCheckSlugAvailability) return;
    setSlugCheckState({ status: 'checking' });
    try {
      const res = await onCheckSlugAvailability(normalized);
      if (res.available) {
        setSlugCheckState({
          status: 'available',
          message: res.ownedByMe
            ? `/${res.normalizedSlug} is yours (saving will update it)`
            : `/r/${res.normalizedSlug} is available`,
        });
      } else {
        setSlugCheckState({
          status: 'taken',
          message: `/r/${res.normalizedSlug} is already claimed by another user`,
        });
      }
    } catch {
      setSlugCheckState({ status: 'idle' });
    }
  };

  const filteredLinks = useMemo(() => {
    return links.filter((link) => {
      const activeFlag = link.isActive !== false;
      if (filterMode === 'active' && !activeFlag) return false;
      if (filterMode === 'paused' && activeFlag) return false;
      if (filterMode === 'native' && link.provider !== 'native') return false;
      if (
        filterMode === 'portable' &&
        link.provider !== 'portable' &&
        link.provider !== 'uratex-portable'
      ) {
        return false;
      }

      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        link.title.toLowerCase().includes(q) ||
        link.originalUrl.toLowerCase().includes(q) ||
        link.shortUrl.toLowerCase().includes(q) ||
        link.slug.toLowerCase().includes(q)
      );
    });
  }, [links, searchTerm, filterMode]);

  const handleShorten = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    setLastCreatedUrl('');

    const targetUrl = effectiveDestinationUrl;
    if (!targetUrl || !isSafeHttpUrl(targetUrl)) {
      setErrorMsg('Please enter a valid http:// or https:// destination URL.');
      return;
    }

    const rawSlug = customSlug.trim();
    if (mode === 'native' && rawSlug) {
      const sanitized = sanitizeCardSlug(rawSlug, '');
      if (!/^[a-z0-9-]{3,64}$/.test(sanitized)) {
        setErrorMsg(
          'Custom slug must be 3–64 characters using lowercase letters, numbers, or hyphens.'
        );
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const displayTitle =
        title.trim() ||
        (() => {
          try {
            return new URL(targetUrl).hostname.replace(/^www\./, '');
          } catch {
            return 'Shortened Link';
          }
        })();

      if (mode === 'native') {
        const requestedSlug = rawSlug
          ? sanitizeCardSlug(rawSlug, generateRandomShortSlug(6))
          : generateRandomShortSlug(6);

        const created = await onCreateNativeShortUrl({
          slug: requestedSlug,
          originalUrl: targetUrl,
          title: displayTitle,
        });

        const item: ShortenedLinkItem = {
          id: `lnk-${Date.now()}`,
          title: displayTitle,
          originalUrl: targetUrl,
          shortUrl: created.shortUrl,
          slug: created.slug,
          provider: 'native',
          clicks: 0,
          isActive: true,
          createdAt: new Date().toISOString(),
        };

        onAddLink(item);
        setLastCreatedUrl(created.shortUrl);
        setStatusMsg(`Short link ready: ${created.shortUrl}`);
        setOriginalUrl('');
        setTitle('');
        setCustomSlug('');
        setUtmParams(EMPTY_UTM_PARAMS);
        setSlugCheckState({ status: 'idle' });
        return;
      }

      // Portable zero-backend link
      const encoded = encodePortableUrl(targetUrl);
      const portableUrl = `${window.location.origin}/?u=${encoded}`;
      const item: ShortenedLinkItem = {
        id: `lnk-${Date.now()}`,
        title: displayTitle,
        originalUrl: targetUrl,
        shortUrl: portableUrl,
        slug: encoded.slice(0, 10),
        provider: 'portable',
        clicks: 0,
        isActive: true,
        createdAt: new Date().toISOString(),
      };

      onAddLink(item);
      setLastCreatedUrl(portableUrl);
      setStatusMsg('Portable redirect link created and saved.');
      setOriginalUrl('');
      setTitle('');
      setCustomSlug('');
      setUtmParams(EMPTY_UTM_PARAMS);
    } catch (err) {
      if (err instanceof SlugConflictError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Unable to create this short link right now. Please try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const openEditor = (item: ShortenedLinkItem) => {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditUrl(item.originalUrl);
    setEditActive(item.isActive !== false);
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const normalized = normalizeUrlInput(editUrl);
    if (!normalized || !isSafeHttpUrl(normalized)) {
      setEditError('Please enter a valid http:// or https:// destination URL.');
      return;
    }

    setEditSaving(true);
    setEditError('');
    try {
      await onUpdateLink({
        id: editingItem.id,
        slug: editingItem.slug,
        provider: editingItem.provider,
        title: editTitle.trim() || editingItem.title,
        originalUrl: normalized,
        isActive: editActive,
      });
      setEditingItem(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save link changes.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleQuickToggleActive = async (item: ShortenedLinkItem) => {
    const nextActive = item.isActive === false;
    try {
      await onUpdateLink({
        id: item.id,
        slug: item.slug,
        provider: item.provider,
        title: item.title,
        originalUrl: item.originalUrl,
        isActive: nextActive,
      });
    } catch {
      // Errors surface via Firestore handler / console
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Title',
      'Status',
      'Short URL',
      'Destination URL',
      'Slug',
      'Type',
      'Clicks',
      'Created',
    ];
    const rows = filteredLinks.map((l) => [
      `"${l.title.replace(/"/g, '""')}"`,
      l.isActive === false ? 'Paused' : 'Active',
      `"${l.shortUrl.replace(/"/g, '""')}"`,
      `"${l.originalUrl.replace(/"/g, '""')}"`,
      `"${l.slug.replace(/"/g, '""')}"`,
      l.provider,
      String(l.clicks),
      l.createdAt,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `arjen-plus-short-links-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const formatProviderLabel = (p: ShortenerProvider): string => {
    if (p === 'native') return 'ArJen /r/ Link';
    if (p === 'portable' || p === 'uratex-portable') return 'Portable (?u=)';
    if (p === 'shlink') return 'Shlink (Legacy)';
    if (p === 'kutt') return 'Kutt (Legacy)';
    return 'Legacy Link';
  };

  return (
    <div className="space-y-4">
      {/* Create Short Link Card */}
      <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs">
        <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              ArJen Plus URL Shortener
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Built-in first-party shortener with custom slugs, live destination editing, UTM tagging, and click tracking.
            </p>
          </div>

          <div
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-md border border-[#dee2e6] dark:border-slate-800"
            role="tablist"
            aria-label="Short link mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'native'}
              onClick={() => {
                setMode('native');
                setErrorMsg('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'native'
                  ? 'bg-white dark:bg-[#1e2631] text-[#0054A6] dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Managed Short Link (/r/)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'portable'}
              onClick={() => {
                setMode('portable');
                setErrorMsg('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'portable'
                  ? 'bg-white dark:bg-[#1e2631] text-[#0054A6] dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Stateless Portable (?u=)
            </button>
          </div>
        </div>

        <form onSubmit={handleShorten} className="p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6">
              <label
                htmlFor="shortener-destination-url"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Destination URL <span className="text-rose-500">*</span>
              </label>
              <input
                id="shortener-destination-url"
                type="text"
                value={originalUrl}
                onChange={(e) => setOriginalUrl(e.target.value)}
                placeholder="https://example.com/your-landing-page"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6]"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="shortener-title"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Link Title (Optional)
              </label>
              <input
                id="shortener-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Summer Campaign"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6]"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="shortener-custom-slug"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Custom Slug {mode === 'portable' ? '(Auto-Encoded)' : '(Optional)'}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="shortener-custom-slug"
                  type="text"
                  value={customSlug}
                  onChange={(e) => {
                    const val = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
                    setCustomSlug(val);
                    setSlugCheckState({ status: 'idle' });
                  }}
                  onBlur={() => {
                    if (mode === 'native' && customSlug.trim()) {
                      void handleCheckSlug(customSlug);
                    }
                  }}
                  disabled={mode === 'portable'}
                  placeholder={mode === 'portable' ? 'Encoded' : 'summer-2026'}
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6] disabled:opacity-50"
                />
                {mode === 'native' && (
                  <button
                    type="button"
                    title="Generate random short slug"
                    onClick={() => {
                      const generated = generateRandomShortSlug(6);
                      setCustomSlug(generated);
                      void handleCheckSlug(generated);
                    }}
                    className="p-2 rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                    aria-label="Generate random short slug"
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                )}
              </div>
              {mode === 'native' && slugCheckState.message && (
                <p
                  className={`mt-1 text-[11px] ${
                    slugCheckState.status === 'available'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {slugCheckState.message}
                </p>
              )}
            </div>
          </div>

          {/* Collapsible UTM Builder */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => setUtmOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#0054A6] dark:hover:text-blue-400 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Campaign UTM Tagging (Optional)</span>
              {utmOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {utmOpen && (
              <div className="mt-3 p-3.5 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-[#dee2e6] dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Quick channel presets:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {UTM_CHANNEL_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setUtmParams((prev) => ({
                            ...prev,
                            ...preset.params,
                          }))
                        }
                        className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#0054A6] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      utm_source
                    </label>
                    <input
                      type="text"
                      value={utmParams.utmSource}
                      onChange={(e) =>
                        setUtmParams((prev) => ({ ...prev, utmSource: e.target.value }))
                      }
                      placeholder="instagram"
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      utm_medium
                    </label>
                    <input
                      type="text"
                      value={utmParams.utmMedium}
                      onChange={(e) =>
                        setUtmParams((prev) => ({ ...prev, utmMedium: e.target.value }))
                      }
                      placeholder="social_bio"
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      utm_campaign
                    </label>
                    <input
                      type="text"
                      value={utmParams.utmCampaign}
                      onChange={(e) =>
                        setUtmParams((prev) => ({ ...prev, utmCampaign: e.target.value }))
                      }
                      placeholder="launch_2026"
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {effectiveDestinationUrl && effectiveDestinationUrl !== normalizeUrlInput(originalUrl) && (
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
                    Tagged destination: {effectiveDestinationUrl}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#0054A6] dark:text-blue-400 shrink-0" />
              <span className="truncate font-mono">Preview: {previewShortUrl}</span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              {isSubmitting ? 'Creating Short Link...' : 'Create Short Link'}
            </button>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <span className="font-medium break-all">{statusMsg}</span>
              {lastCreatedUrl && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy('latest', lastCreatedUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    {copiedId === 'latest' ? (
                      <>
                        <Check className="w-3 h-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy Link
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onGenerateQrForUrl(lastCreatedUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0054A6] text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="w-3 h-3" /> Make QR
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      </div>

      {/* Links Table */}
      <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs">
        <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Your Short Links ({filteredLinks.length})
            </h3>
            <div className="flex flex-wrap rounded-md border border-[#dee2e6] dark:border-slate-700 overflow-hidden">
              {(
                [
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['paused', 'Paused'],
                  ['native', 'Managed (/r/)'],
                  ['portable', 'Portable'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterMode(key)}
                  className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    filterMode === key
                      ? 'bg-[#0054A6] text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search title, URL, slug..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#0054A6]"
              />
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredLinks.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#dee2e6] dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4">Title &amp; Status</th>
                <th className="py-2.5 px-4">Short URL</th>
                <th className="py-2.5 px-4">Destination URL</th>
                <th className="py-2.5 px-4 text-right">Clicks</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#dee2e6] dark:divide-slate-800 text-xs">
              {filteredLinks.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-slate-500 dark:text-slate-400"
                  >
                    No short links match your filter. Create your first short link above.
                  </td>
                </tr>
              ) : (
                filteredLinks.map((item) => {
                  const safeShort = isSafeHttpUrl(item.shortUrl);
                  const safeOrig = isSafeHttpUrl(item.originalUrl);
                  const isActive = item.isActive !== false;
                  const canEdit = item.provider === 'native' || item.provider === 'portable';

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                          <span>{formatProviderLabel(item.provider)}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isActive
                                ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                : 'text-amber-600 dark:text-amber-400 font-medium'
                            }
                          >
                            {isActive ? 'Active' : 'Paused'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono text-xs">
                        {safeShort ? (
                          <a
                            href={item.shortUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onIncrementClick(item.id)}
                            className={`inline-flex items-center gap-1 hover:underline max-w-[230px] truncate ${
                              isActive
                                ? 'text-[#0054A6] dark:text-blue-400'
                                : 'text-slate-400 line-through'
                            }`}
                          >
                            <span className="truncate">{item.shortUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="text-slate-500 truncate max-w-[230px] inline-block">
                            {item.shortUrl}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 max-w-[260px]">
                        {safeOrig ? (
                          <a
                            href={item.originalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline truncate block"
                            title={item.originalUrl}
                          >
                            {item.originalUrl}
                          </a>
                        ) : (
                          <div className="truncate" title={item.originalUrl}>
                            {item.originalUrl}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        <span className="inline-flex items-center gap-1">
                          <MousePointerClick className="w-3 h-3 text-slate-400" />
                          {item.clicks}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => handleCopy(item.id, item.shortUrl)}
                            title="Copy short URL"
                            className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {item.provider === 'native' && (
                            <button
                              type="button"
                              onClick={() => handleQuickToggleActive(item)}
                              title={isActive ? 'Pause redirect' : 'Resume redirect'}
                              className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {isActive ? (
                                <PauseCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              ) : (
                                <PlayCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              )}
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditor(item)}
                              title="Edit title or destination URL"
                              className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onGenerateQrForUrl(item.shortUrl)}
                            title="Generate QR code for this short URL"
                            className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 text-[#0054A6] dark:text-blue-400 hover:bg-[#0054A6]/10 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteLink(item.id)}
                            title="Delete link"
                            className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Short Link Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Short Link"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingItem(null);
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#dee2e6] dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
                  Edit Short Link
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {editingItem.shortUrl}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Close edit dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Link Title
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Destination URL
                </label>
                <input
                  type="text"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>

              {editingItem.provider === 'native' && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="rounded border-slate-300 text-[#0054A6] focus:ring-[#0054A6]"
                  />
                  Active (uncheck to pause redirect temporarily)
                </label>
              )}

              {editError && (
                <div className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
                  {editError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#dee2e6] dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white disabled:opacity-60 cursor-pointer"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

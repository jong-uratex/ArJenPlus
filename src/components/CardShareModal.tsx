import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  QrCode,
  Smartphone,
  X,
} from 'lucide-react';
import { getCardThemeSpec } from '../data/cardThemes';
import { buildBrandedCardQrSvg, drawBrandedCardQrToCanvas } from '../utils/cardQr';
import {
  buildEmployeeVCard,
  buildViberAddUri,
  downloadEmployeeVCard,
  getPublicCardUrl,
  resolveCardViberNumber,
} from '../utils/vcard';
import { DigitalCardDisplayData } from './DigitalCardPreview';

export type CardShareQrOption = 'link' | 'phone' | 'viber';

interface CardShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  card: DigitalCardDisplayData;
  initialOption?: CardShareQrOption;
  onExported?: (action: string, detail: string) => void;
}

export const CardShareModal: React.FC<CardShareModalProps> = ({
  isOpen,
  onClose,
  card,
  initialOption = 'link',
  onExported,
}) => {
  const [selectedOption, setSelectedOption] = useState<CardShareQrOption>(initialOption);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedOption(initialOption);
      setCopiedPayload(false);
    }
  }, [isOpen, initialOption]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const themeSpec = getCardThemeSpec(card.cardTheme);
  const qrForeground = card.accentColor || themeSpec.accentColor || '#0054A6';
  const shareUrl = useMemo(() => getPublicCardUrl(card.cardSlug), [card.cardSlug]);
  const vcardPayload = useMemo(() => buildEmployeeVCard(card), [card]);
  const viberRawNumber = useMemo(() => resolveCardViberNumber(card), [card]);
  const viberAddUri = useMemo(() => buildViberAddUri(viberRawNumber), [viberRawNumber]);

  const activeConfig = useMemo(() => {
    if (selectedOption === 'phone') {
      const phoneSummary =
        card.mobilePhone.trim() || card.workPhone.trim() || card.email.trim();
      return {
        title: 'QR to Save Contact to Phone',
        description:
          'Scanning adds this contact number and details directly into iOS or Android Contacts without needing internet access.',
        payload: vcardPayload,
        previewValue: phoneSummary
          ? `${card.fullName || 'Contact'} · ${phoneSummary}`
          : `${card.fullName || 'Contact'} (vCard)`,
        copyLabel: 'Copy vCard',
        fileSuffix: 'contact-qr',
        exportLabel: 'Save to Phone (vCard)',
        unavailableMessage: '',
      };
    }

    if (selectedOption === 'viber') {
      return {
        title: 'QR to Save Contact to Viber',
        description:
          'Scanning opens Viber and adds this number directly as a Viber contact.',
        payload: viberAddUri,
        previewValue: viberAddUri,
        copyLabel: 'Copy Viber Link',
        fileSuffix: 'viber-qr',
        exportLabel: 'Save to Viber',
        unavailableMessage:
          'Add a Viber or mobile phone number to this profile to generate a Viber QR code.',
      };
    }

    return {
      title: 'QR for Profile Link',
      description:
        'Scanning opens this interactive digital business card in any mobile browser.',
      payload: shareUrl,
      previewValue: shareUrl,
      copyLabel: 'Copy Link',
      fileSuffix: 'profile-qr',
      exportLabel: 'Profile Link',
      unavailableMessage: '',
    };
  }, [selectedOption, card, vcardPayload, viberAddUri, shareUrl]);

  useEffect(() => {
    if (!isOpen || !canvasRef.current || !activeConfig.payload) return;
    let cancelled = false;

    const render = async () => {
      if (!canvasRef.current || cancelled) return;
      await drawBrandedCardQrToCanvas(
        canvasRef.current,
        activeConfig.payload,
        qrForeground,
        260
      );
    };

    void render();
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeConfig.payload, qrForeground]);

  if (!isOpen) return null;

  const handleCopyPayload = async () => {
    if (!activeConfig.payload) return;
    try {
      await navigator.clipboard.writeText(activeConfig.payload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadPng = async () => {
    if (!activeConfig.payload) return;
    const offscreen = document.createElement('canvas');
    await drawBrandedCardQrToCanvas(offscreen, activeConfig.payload, qrForeground, 1024);
    const link = document.createElement('a');
    link.download = `${card.cardSlug || 'arjen-card'}-${activeConfig.fileSuffix}.png`;
    link.href = offscreen.toDataURL('image/png');
    link.click();
    onExported?.(
      `Shared Card QR (${card.fullName || card.cardSlug})`,
      `${activeConfig.exportLabel} · 1024px PNG`
    );
  };

  const handleDownloadSvg = async () => {
    if (!activeConfig.payload) return;
    const svgString = await buildBrandedCardQrSvg(activeConfig.payload, qrForeground);
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${card.cardSlug || 'arjen-card'}-${activeConfig.fileSuffix}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    onExported?.(
      `Shared Card QR (${card.fullName || card.cardSlug})`,
      `${activeConfig.exportLabel} · Vector SVG`
    );
  };

  const options: {
    id: CardShareQrOption;
    label: string;
    hint: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'link',
      label: 'Profile Link',
      hint: 'Card URL',
      icon: QrCode,
    },
    {
      id: 'phone',
      label: 'Save to Phone',
      hint: 'Phone Contacts',
      icon: Smartphone,
    },
    {
      id: 'viber',
      label: 'Save to Viber',
      hint: 'Direct Viber Add',
      icon: MessageCircle,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Share Digital Business Card"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dee2e6] dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white truncate">
              Share {card.fullName ? `${card.fullName}'s Card` : 'Digital Card'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose how recipients scan and save this contact.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div
            className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg"
            role="tablist"
            aria-label="Share QR mode"
          >
            {options.map((opt) => {
              const Icon = opt.icon;
              const active = selectedOption === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedOption(opt.id);
                    setCopiedPayload(false);
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 px-2 py-2 rounded-md text-center transition-colors ${
                    active
                      ? 'bg-white dark:bg-[#1e2631] text-[#0054A6] dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold whitespace-nowrap">{opt.label}</span>
                  <span className="text-[11px] opacity-75 whitespace-nowrap">{opt.hint}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center text-center space-y-2.5 py-2">
            {activeConfig.payload ? (
              <div className="p-3 bg-white rounded-xl border border-[#dee2e6] shadow-xs">
                <canvas ref={canvasRef} className="w-[216px] h-[216px] block" />
              </div>
            ) : (
              <div className="w-full py-10 px-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400">
                {activeConfig.unavailableMessage}
              </div>
            )}

            <div className="space-y-1 max-w-sm">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                {activeConfig.title}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {activeConfig.description}
              </p>
            </div>
          </div>

          {activeConfig.payload && (
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={activeConfig.previewValue}
                aria-label={activeConfig.title}
                className="flex-1 min-w-0 px-3 py-2 text-xs font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200"
              />
              <button
                type="button"
                onClick={handleCopyPayload}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedPayload ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{activeConfig.copyLabel}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {activeConfig.payload && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#dee2e6] dark:border-slate-800">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadSvg}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download SVG</span>
              </button>

              {selectedOption === 'phone' && (
                <button
                  type="button"
                  onClick={() => {
                    downloadEmployeeVCard(card, card.cardSlug);
                    onExported?.(
                      `Downloaded Card Contact (${card.fullName || card.cardSlug})`,
                      'vCard (.vcf)'
                    );
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Save .vcf Contact Directly</span>
                </button>
              )}

              {selectedOption === 'viber' && viberAddUri && (
                <a
                  href={viberAddUri}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Viber</span>
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

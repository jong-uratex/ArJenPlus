import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  History,
  ImagePlus,
  Mail,
  QrCode,
  Sparkles,
  Trash2,
  Type,
  UserSquare2,
  Wifi,
  X,
} from 'lucide-react';
import { EmployeeProfile, QrPayloadType, SavedQrItem } from '../types/suite';

interface QrGeneratorViewProps {
  prefillUrl?: string;
  onClearPrefill?: () => void;
  history: SavedQrItem[];
  employeeProfile?: EmployeeProfile;
  onGenerated: (item: SavedQrItem) => void;
  onDeleteHistory: (id: string) => void;
}

const COLOR_PRESETS = [
  { name: 'ArJen Blue', fg: '#0054A6', bg: '#FFFFFF' },
  { name: 'Deep Navy', fg: '#0F172A', bg: '#FFFFFF' },
  { name: 'Classic Black', fg: '#111827', bg: '#FFFFFF' },
  { name: 'Reversed White', fg: '#FFFFFF', bg: '#0054A6' },
];

export const QrGeneratorView: React.FC<QrGeneratorViewProps> = ({
  prefillUrl,
  onClearPrefill,
  history,
  employeeProfile,
  onGenerated,
  onDeleteHistory,
}) => {
  const [payloadType, setPayloadType] = useState<QrPayloadType>('url');
  const [label, setLabel] = useState('Website Link QR');

  // URL fields
  const [urlValue, setUrlValue] = useState('https://example.com');
  // Text fields
  const [textValue, setTextValue] = useState('Welcome! Scan to view shared info or event details.');
  // Wi-Fi fields
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiEncryption, setWifiEncryption] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  // vCard fields
  const [vcardName, setVcardName] = useState(employeeProfile?.fullName || '');
  const [vcardOrg, setVcardOrg] = useState(employeeProfile?.company || '');
  const [vcardPhone, setVcardPhone] = useState(
    employeeProfile?.mobilePhone || employeeProfile?.workPhone || ''
  );
  const [vcardEmail, setVcardEmail] = useState(employeeProfile?.email || '');
  const [vcardUrl, setVcardUrl] = useState(employeeProfile?.website || '');
  // Email fields
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('Quick Follow-Up');
  const [emailBody, setEmailBody] = useState('');

  // Styling
  const [fgColor, setFgColor] = useState('#0054A6');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [includeLogo, setIncludeLogo] = useState(false);
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string>('');
  const [sizePx, setSizePx] = useState<number>(512);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedPayload, setCopiedPayload] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (prefillUrl) {
      setPayloadType('url');
      setUrlValue(prefillUrl);
      setLabel('Short Link QR');
      onClearPrefill?.();
    }
  }, [prefillUrl, onClearPrefill]);

  useEffect(() => {
    if (!employeeProfile) return;
    setVcardName((prev) => prev || employeeProfile.fullName || '');
    setVcardOrg((prev) => prev || employeeProfile.company || '');
    setVcardPhone(
      (prev) => prev || employeeProfile.mobilePhone || employeeProfile.workPhone || ''
    );
    setVcardEmail((prev) => prev || employeeProfile.email || '');
    setVcardUrl((prev) => prev || employeeProfile.website || '');
  }, [employeeProfile]);

  const computedPayload = useMemo(() => {
    if (payloadType === 'url') {
      const trimmed = urlValue.trim();
      if (!trimmed) return 'https://example.com';
      if (/^https?:\/\//i.test(trimmed)) return trimmed;
      return `https://${trimmed}`;
    }
    if (payloadType === 'text') {
      return textValue.trim() || 'ArJen Plus QR';
    }
    if (payloadType === 'wifi') {
      const esc = (s: string) => s.replace(/([\\;,:])/g, '\\$1');
      return `WIFI:T:${wifiEncryption};S:${esc(wifiSsid)};P:${
        wifiEncryption === 'nopass' ? '' : esc(wifiPassword)
      };;`;
    }
    if (payloadType === 'vcard') {
      return [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${vcardName.trim()}`,
        vcardOrg.trim() ? `ORG:${vcardOrg.trim()}` : '',
        vcardPhone.trim() ? `TEL;TYPE=CELL:${vcardPhone.trim()}` : '',
        vcardEmail.trim() ? `EMAIL:${vcardEmail.trim()}` : '',
        vcardUrl.trim() ? `URL:${vcardUrl.trim()}` : '',
        'END:VCARD',
      ]
        .filter(Boolean)
        .join('\n');
    }
    const params = new URLSearchParams();
    if (emailSubject.trim()) params.set('subject', emailSubject.trim());
    if (emailBody.trim()) params.set('body', emailBody.trim());
    const qs = params.toString();
    return `mailto:${emailTo.trim()}${qs ? `?${qs}` : ''}`;
  }, [
    payloadType,
    urlValue,
    textValue,
    wifiEncryption,
    wifiSsid,
    wifiPassword,
    vcardName,
    vcardOrg,
    vcardPhone,
    vcardEmail,
    vcardUrl,
    emailTo,
    emailSubject,
    emailBody,
  ]);

  const drawCenterBadge = async (
    ctx: CanvasRenderingContext2D,
    targetSize: number,
    fg: string,
    bg: string,
    logoDataUrl: string
  ) => {
    const badgeSize = Math.round(targetSize * 0.22);
    const pad = Math.max(4, Math.round(targetSize * 0.02));
    const cx = targetSize / 2;
    const cy = targetSize / 2;
    const radius = Math.round(badgeSize * 0.22);

    ctx.save();
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(
      cx - badgeSize / 2 - pad,
      cy - badgeSize / 2 - pad,
      badgeSize + pad * 2,
      badgeSize + pad * 2,
      radius + 2
    );
    ctx.fill();

    if (logoDataUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(
            cx - badgeSize / 2,
            cy - badgeSize / 2,
            badgeSize,
            badgeSize,
            radius
          );
          ctx.clip();
          ctx.drawImage(
            img,
            cx - badgeSize / 2,
            cy - badgeSize / 2,
            badgeSize,
            badgeSize
          );
          ctx.restore();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = logoDataUrl;
      });
    } else {
      ctx.fillStyle = fg === '#FFFFFF' ? '#0054A6' : fg;
      ctx.beginPath();
      ctx.roundRect(
        cx - badgeSize / 2,
        cy - badgeSize / 2,
        badgeSize,
        badgeSize,
        radius
      );
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(badgeSize * 0.46)}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A+', cx, cy + Math.round(badgeSize * 0.03));
    }
    ctx.restore();
  };

  useEffect(() => {
    let active = true;
    const renderPreview = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        setErrorMsg('');
        const previewDim = 280;
        canvas.width = previewDim;
        canvas.height = previewDim;
        await QRCode.toCanvas(canvas, computedPayload, {
          width: previewDim,
          margin: 2,
          errorCorrectionLevel: includeLogo ? 'H' : 'M',
          color: {
            dark: fgColor,
            light: bgColor,
          },
        });

        if (includeLogo && active) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await drawCenterBadge(ctx, previewDim, fgColor, bgColor, customLogoDataUrl);
          }
        }
      } catch {
        if (active) {
          setErrorMsg('Input exceeds QR capacity. Please shorten the text.');
        }
      }
    };
    void renderPreview();
    return () => {
      active = false;
    };
  }, [computedPayload, fgColor, bgColor, includeLogo, customLogoDataUrl]);

  const handleUploadCenterLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setErrorMsg('Logo image must be smaller than 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomLogoDataUrl(reader.result);
        setIncludeLogo(true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const buildHistoryRecord = (): SavedQrItem => ({
    id: `qr-${Date.now()}`,
    label: label.trim() || `${payloadType.toUpperCase()} QR Code`,
    type: payloadType,
    payload: computedPayload,
    fgColor,
    bgColor,
    includeLogo,
    createdAt: new Date().toISOString(),
  });

  const handleDownloadPng = async () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = sizePx;
    offscreen.height = sizePx;
    await QRCode.toCanvas(offscreen, computedPayload, {
      width: sizePx,
      margin: 2,
      errorCorrectionLevel: includeLogo ? 'H' : 'M',
      color: {
        dark: fgColor,
        light: bgColor,
      },
    });

    if (includeLogo) {
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        await drawCenterBadge(ctx, sizePx, fgColor, bgColor, customLogoDataUrl);
      }
    }

    const dataUrl = offscreen.toDataURL('image/png');
    const link = document.createElement('a');
    const safeSlug = (label || payloadType).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `qr-${safeSlug}-${sizePx}px.png`;
    link.href = dataUrl;
    link.click();

    onGenerated(buildHistoryRecord());
  };

  const handleDownloadSvg = async () => {
    let svgString = await QRCode.toString(computedPayload, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: includeLogo ? 'H' : 'M',
      color: {
        dark: fgColor,
        light: bgColor,
      },
    });

    if (includeLogo) {
      const viewBoxMatch = svgString.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
      if (viewBoxMatch) {
        const vbSize = Number(viewBoxMatch[1]);
        const badgeSize = vbSize * 0.22;
        const pad = vbSize * 0.022;
        const outerSize = badgeSize + pad * 2;
        const cx = vbSize / 2;
        const cy = vbSize / 2;
        const radius = badgeSize * 0.22;
        const badgeFill = fgColor === '#FFFFFF' ? '#0054A6' : fgColor;

        const innerBadge = customLogoDataUrl
          ? `<image href="${customLogoDataUrl}" x="${cx - badgeSize / 2}" y="${
              cy - badgeSize / 2
            }" width="${badgeSize}" height="${badgeSize}" preserveAspectRatio="xMidYMid slice" />`
          : `<rect x="${cx - badgeSize / 2}" y="${cy - badgeSize / 2}" width="${badgeSize}" height="${badgeSize}" rx="${radius}" fill="${badgeFill}" />
             <text x="${cx}" y="${cy + badgeSize * 0.16}" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, sans-serif" font-weight="700" font-size="${badgeSize * 0.46}">A+</text>`;

        const logoOverlay = `
          <rect x="${cx - outerSize / 2}" y="${cy - outerSize / 2}" width="${outerSize}" height="${outerSize}" rx="${radius * 1.1}" fill="${bgColor}" />
          ${innerBadge}
        `;
        svgString = svgString.replace('</svg>', `${logoOverlay}</svg>`);
      }
    }

    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeSlug = (label || payloadType).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.download = `qr-${safeSlug}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);

    onGenerated(buildHistoryRecord());
  };

  const handleSavePreset = () => {
    onGenerated(buildHistoryRecord());
  };

  const handleCopyPayload = async () => {
    try {
      await navigator.clipboard.writeText(computedPayload);
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const loadFromHistory = (item: SavedQrItem) => {
    setPayloadType(item.type);
    setLabel(item.label);
    setFgColor(item.fgColor);
    setBgColor(item.bgColor);
    setIncludeLogo(item.includeLogo);
    if (item.type === 'url') setUrlValue(item.payload);
    if (item.type === 'text') setTextValue(item.payload);
  };

  const typeTabs: {
    id: QrPayloadType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'url', label: 'Website URL', icon: QrCode },
    { id: 'vcard', label: 'Contact vCard', icon: UserSquare2 },
    { id: 'wifi', label: 'Wi-Fi Access', icon: Wifi },
    { id: 'email', label: 'Email', icon: Mail },
    { id: 'text', label: 'Plain Text', icon: Type },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left: Configuration */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs">
          <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                QR Payload &amp; Styling
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure high-contrast scannable QR codes with optional center logo embedding.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSavePreset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-[#0054A6] dark:border-blue-500 text-[#0054A6] dark:text-blue-400 hover:bg-[#0054A6]/5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Save to History
            </button>
          </div>

          <div className="p-4 space-y-4">
            {/* Payload Type Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {typeTabs.map((tab) => {
                const Icon = tab.icon;
                const active = payloadType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPayloadType(tab.id)}
                    className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#0054A6] text-white border-[#0054A6]'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-[#dee2e6] dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Label */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                QR Title / Reference Label
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g., Event Registration Link"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6]"
              />
            </div>

            {/* Dynamic Payload Inputs */}
            {payloadType === 'url' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Destination URL
                </label>
                <input
                  type="url"
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  placeholder="https://example.com/your-link"
                  className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6]"
                />
              </div>
            )}

            {payloadType === 'text' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Plain Text Message
                </label>
                <textarea
                  rows={3}
                  value={textValue}
                  onChange={(e) => setTextValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6]"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[
                    ['Welcome Note', 'Welcome! Thank you for connecting with us.'],
                    ['Event Pass', 'CHECK-IN PASS · Show this confirmation at the registration desk.'],
                    ['Support Info', 'Need assistance? Reach out to support@example.com.'],
                  ].map(([presetTitle, presetBody]) => (
                    <button
                      key={presetTitle}
                      type="button"
                      onClick={() => {
                        setLabel(presetTitle);
                        setTextValue(presetBody);
                      }}
                      className="px-2 py-1 text-[11px] font-medium rounded border border-[#dee2e6] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      {presetTitle}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {payloadType === 'wifi' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Network Name (SSID)
                  </label>
                  <input
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    placeholder="Office-Guest-WiFi"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Security Type
                  </label>
                  <select
                    value={wifiEncryption}
                    onChange={(e) => setWifiEncryption(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    <option value="WPA">WPA / WPA2</option>
                    <option value="WEP">WEP</option>
                    <option value="nopass">Open (No Password)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    type="text"
                    disabled={wifiEncryption === 'nopass'}
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    placeholder="Enter Wi-Fi key"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white disabled:opacity-50"
                  />
                </div>
              </div>
            )}

            {payloadType === 'vcard' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={vcardName}
                    onChange={(e) => setVcardName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Company / Organization
                  </label>
                  <input
                    type="text"
                    value={vcardOrg}
                    onChange={(e) => setVcardOrg(e.target.value)}
                    placeholder="Acme Studio"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={vcardPhone}
                    onChange={(e) => setVcardPhone(e.target.value)}
                    placeholder="+1 555 014 8920"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={vcardEmail}
                    onChange={(e) => setVcardEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Website
                  </label>
                  <input
                    type="url"
                    value={vcardUrl}
                    onChange={(e) => setVcardUrl(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {payloadType === 'email' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Recipient Email
                  </label>
                  <input
                    type="email"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="hello@example.com"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Subject Line
                  </label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prefilled Message
                  </label>
                  <textarea
                    rows={2}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {/* Color & Center Badge Options */}
            <div className="pt-3 border-t border-[#dee2e6] dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Color Palette &amp; Export Size
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => {
                        setFgColor(preset.fg);
                        setBgColor(preset.bg);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#dee2e6] dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: preset.fg }}
                      />
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Foreground Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                      className="w-9 h-9 rounded border border-[#dee2e6] dark:border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Background Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="w-9 h-9 rounded border border-[#dee2e6] dark:border-slate-700 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    PNG Resolution
                  </label>
                  <select
                    value={sizePx}
                    onChange={(e) => setSizePx(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                  >
                    <option value={256}>256 × 256 px (Web)</option>
                    <option value={512}>512 × 512 px (Standard)</option>
                    <option value={1024}>1024 × 1024 px (Print HD)</option>
                    <option value={2048}>2048 × 2048 px (Large Signage)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLogo}
                    onChange={(e) => setIncludeLogo(e.target.checked)}
                    className="rounded border-slate-300 text-[#0054A6] focus:ring-[#0054A6]"
                  />
                  Embed center badge / custom logo (ECC Level H)
                </label>

                <div className="flex items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleUploadCenterLogo}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {customLogoDataUrl ? 'Replace Logo' : 'Upload Center Logo'}
                  </button>
                  {customLogoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setCustomLogoDataUrl('')}
                      title="Remove custom center logo"
                      className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 text-slate-500 hover:text-rose-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* History Card */}
        <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs">
          <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800 flex items-center gap-2">
            <History className="w-4 h-4 text-[#0054A6] dark:text-blue-400" />
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Recent QR History
            </h3>
          </div>
          <div className="divide-y divide-[#dee2e6] dark:divide-slate-800">
            {history.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Export or save a QR code to populate your quick history list.
              </div>
            ) : (
              history.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => loadFromHistory(item)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                      {item.payload}
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                      {item.type}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteHistory(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Delete QR history item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Right: Live Preview & Export */}
      <div className="lg:col-span-5 lg:sticky lg:top-20">
        <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs">
          <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Live Scannable Preview
            </h3>
          </div>

          <div className="p-5 flex flex-col items-center">
            <div className="p-4 rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60">
              <canvas
                ref={canvasRef}
                className="w-[240px] h-[240px] rounded shadow-xs block"
              />
            </div>

            {errorMsg && (
              <div className="mt-3 text-xs text-rose-600 dark:text-rose-400 font-medium">
                {errorMsg}
              </div>
            )}

            <div className="w-full mt-4 p-2.5 rounded bg-slate-50 dark:bg-slate-900 border border-[#dee2e6] dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Encoded Payload
                </span>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0054A6] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {copiedPayload ? (
                    <>
                      <Check className="w-3 h-3" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all max-h-20 overflow-y-auto">
                {computedPayload}
              </pre>
            </div>

            <div className="w-full mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Download PNG ({sizePx}px)
              </button>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Download Vector SVG
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

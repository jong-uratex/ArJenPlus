import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Mail,
  RotateCcw,
  Save,
} from 'lucide-react';
import { SignatureProfile } from '../types/suite';
import { DEFAULT_SIGNATURE_PROFILE } from '../utils/storage';

interface EmailSignatureViewProps {
  profile: SignatureProfile;
  websiteUrl?: string;
  onSaveProfile: (profile: SignatureProfile) => void;
  onExported: (action: string, detail: string) => void;
}

const ACCENT_PRESETS = ['#0054A6', '#0F766E', '#1E293B', '#7C3AED', '#B91C1C'];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export const EmailSignatureView: React.FC<EmailSignatureViewProps> = ({
  profile,
  websiteUrl = '',
  onSaveProfile,
  onExported,
}) => {
  const [form, setForm] = useState<SignatureProfile>(profile);
  const [website, setWebsite] = useState(websiteUrl);
  const [customLogoUrl, setCustomLogoUrl] = useState('');
  const [accentColor, setAccentColor] = useState('#0054A6');
  const [includeDisclaimer, setIncludeDisclaimer] = useState(false);

  const [copiedRich, setCopiedRich] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  useEffect(() => {
    if (websiteUrl) {
      setWebsite((prev) => prev || websiteUrl);
    }
  }, [websiteUrl]);

  const signatureHtml = useMemo(() => {
    const fullName = escapeHtml(form.fullName.trim() || 'Your Name');
    const jobTitle = escapeHtml(form.jobTitle.trim());
    const department = escapeHtml(form.department.trim());
    const contactNumber = escapeHtml(form.contactNumber.trim());
    const email = escapeHtml(form.email.trim());
    const company = escapeHtml(form.company.trim());
    const address = escapeHtml(form.address.trim());
    const cleanAccent = /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#0054A6';
    const cleanWebsite = sanitizeHttpUrl(website);
    const cleanLogo = sanitizeHttpUrl(customLogoUrl);

    const initials = (form.fullName.trim() || company || 'A+')
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');

    const roleLine = [jobTitle, department].filter(Boolean).join(' · ');
    const websiteDisplay = cleanWebsite
      ? escapeHtml(cleanWebsite.replace(/^https?:\/\//i, '').replace(/\/$/, ''))
      : '';

    const avatarBlock = cleanLogo
      ? `<td style="vertical-align:top;padding:4px 16px 4px 0;width:76px;">
           <img src="${escapeHtml(cleanLogo)}" alt="${company || fullName}" width="68" style="width:68px;max-width:68px;height:auto;display:block;border:0;border-radius:8px;" />
         </td>`
      : `<td style="vertical-align:top;padding:4px 16px 4px 0;width:64px;">
           <div style="width:56px;height:56px;border-radius:10px;background-color:${cleanAccent};color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;line-height:56px;text-align:center;">
             ${escapeHtml(initials || 'A+')}
           </div>
         </td>`;

    const disclaimerBlock = includeDisclaimer
      ? `<tr>
           <td colspan="3" style="padding-top:10px;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.45;color:#6c757d;">
             This email and any attachments are confidential and intended solely for the named recipient(s). If you received this message in error, please notify the sender and delete it.
           </td>
         </tr>`
      : '';

    return `<table cellpadding="0" cellspacing="0" border="0" style="font-family:Arial,Helvetica,sans-serif;color:#212529;border-collapse:collapse;max-width:600px;">
  <tr>
    ${avatarBlock}
    <td style="width:3px;background-color:${cleanAccent};padding:0;font-size:0;line-height:0;">&nbsp;</td>
    <td style="vertical-align:top;padding:2px 0 2px 16px;font-family:Arial,Helvetica,sans-serif;">
      <div style="font-size:16px;font-weight:700;color:${cleanAccent};line-height:1.25;margin:0;">${fullName}</div>
      ${
        roleLine
          ? `<div style="font-size:12.5px;font-weight:600;color:#334155;line-height:1.4;margin-top:2px;">${roleLine}</div>`
          : ''
      }
      ${
        company
          ? `<div style="font-size:12px;font-weight:700;color:#111827;line-height:1.4;margin-top:3px;">${company}</div>`
          : ''
      }
      <table cellpadding="0" cellspacing="0" border="0" style="margin-top:6px;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#475569;line-height:1.5;">
        ${
          contactNumber
            ? `<tr><td style="padding:1px 0;"><strong style="color:${cleanAccent};">Tel:</strong> <a href="tel:${escapeHtml(
                contactNumber.replace(/[^+\d]/g, '')
              )}" style="color:#334155;text-decoration:none;">${contactNumber}</a></td></tr>`
            : ''
        }
        ${
          email
            ? `<tr><td style="padding:1px 0;"><strong style="color:${cleanAccent};">Email:</strong> <a href="mailto:${email}" style="color:${cleanAccent};text-decoration:none;">${email}</a></td></tr>`
            : ''
        }
        ${
          cleanWebsite
            ? `<tr><td style="padding:1px 0;"><strong style="color:${cleanAccent};">Web:</strong> <a href="${escapeHtml(
                cleanWebsite
              )}" style="color:#334155;text-decoration:none;">${websiteDisplay}</a></td></tr>`
            : ''
        }
        ${
          address
            ? `<tr><td style="padding:1px 0;"><strong style="color:${cleanAccent};">Location:</strong> ${address}</td></tr>`
            : ''
        }
      </table>
    </td>
  </tr>
  ${disclaimerBlock}
</table>`;
  }, [form, website, customLogoUrl, accentColor, includeDisclaimer]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(form);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleCopyRichSignature = async () => {
    onSaveProfile(form);
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const htmlBlob = new Blob([signatureHtml], { type: 'text/html' });
        const textBlob = new Blob(
          [
            `${form.fullName || 'Your Name'}\n${[form.jobTitle, form.department]
              .filter(Boolean)
              .join(' · ')}\n${form.company}\n${form.contactNumber}\n${form.email}\n${
              website || ''
            }\n${form.address}`
              .replace(/\n{2,}/g, '\n')
              .trim(),
          ],
          { type: 'text/plain' }
        );
        await navigator.clipboard.write([
          new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob }),
        ]);
      } else {
        await navigator.clipboard.writeText(signatureHtml);
      }
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2000);
      onExported('Copied Email Signature', `${form.fullName || 'Custom'} · Rich HTML`);
    } catch {
      await navigator.clipboard.writeText(signatureHtml);
      setCopiedRich(true);
      setTimeout(() => setCopiedRich(false), 2000);
    }
  };

  const handleCopyHtmlCode = async () => {
    onSaveProfile(form);
    await navigator.clipboard.writeText(signatureHtml);
    setCopiedHtml(true);
    setTimeout(() => setCopiedHtml(false), 1800);
    onExported('Copied Signature HTML', form.fullName || 'Custom');
  };

  const handleDownloadHtml = () => {
    onSaveProfile(form);
    const fullDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(
      form.fullName || 'Email'
    )} Signature</title></head><body style="margin:24px;background:#ffffff;">${signatureHtml}</body></html>`;
    const blob = new Blob([fullDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(form.fullName || 'email')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-signature.html`;
    link.click();
    URL.revokeObjectURL(url);
    onExported('Downloaded Signature HTML', form.fullName || 'Custom');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Form */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-5 bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs"
      >
        <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Signature Details
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Table-safe layout tested for Gmail, Outlook, and Apple Mail.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm(DEFAULT_SIGNATURE_PROFILE);
              setWebsite('');
              setCustomLogoUrl('');
              setAccentColor('#0054A6');
            }}
            className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full Name
            </label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="Alex Morgan"
              className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]/30 focus:border-[#0054A6]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Job Title / Role
              </label>
              <input
                type="text"
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                placeholder="Product Designer"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Department / Team
              </label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Design Systems"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Company / Organization
              </label>
              <input
                type="text"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="Northstar Labs"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Website URL
              </label>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Number
              </label>
              <input
                type="text"
                value={form.contactNumber}
                onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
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
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="alex@example.com"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Office / Location Address
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Suite 400, 120 Market St, San Francisco, CA"
              className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
          </div>

          <div className="pt-2 border-t border-[#dee2e6] dark:border-slate-800 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Hosted Logo Image URL (Optional)
              </label>
              <input
                type="url"
                value={customLogoUrl}
                onChange={(e) => setCustomLogoUrl(e.target.value)}
                placeholder="https://example.com/logo.png (leave blank for monogram badge)"
                className="w-full px-3 py-2 text-xs font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Accent Color
              </span>
              <div className="flex items-center gap-1.5">
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccentColor(hex)}
                    aria-label={`Use accent ${hex}`}
                    className={`w-6 h-6 rounded-md border-2 transition-transform cursor-pointer ${
                      accentColor.toLowerCase() === hex.toLowerCase()
                        ? 'border-slate-900 dark:border-white scale-105'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  className="w-7 h-6 rounded border border-[#dee2e6] dark:border-slate-700 cursor-pointer"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDisclaimer}
                onChange={(e) => setIncludeDisclaimer(e.target.checked)}
                className="rounded border-slate-300 text-[#0054A6] focus:ring-[#0054A6]"
              />
              Include standard email confidentiality notice
            </label>
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Save Signature Defaults
            </button>
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Saved to profile
              </span>
            )}
          </div>
        </div>
      </form>

      {/* Live Preview */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-xs">
          <div className="px-4 py-3 border-b border-[#dee2e6] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0054A6] dark:text-blue-400" />
              <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Email Client Preview
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyRichSignature}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedRich ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Copied Signature
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy for Gmail / Outlook
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyHtmlCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedHtml ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied HTML
                  </>
                ) : (
                  <>
                    <Code2 className="w-3.5 h-3.5" /> Copy HTML
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadHtml}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" /> .html
              </button>
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-900/60">
            <div className="rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-800">Subject:</span> Partnership &amp; Project Update
                </div>
                <span className="text-[11px] text-slate-400">Preview</span>
              </div>
              <div className="p-5 text-xs text-slate-600 space-y-4">
                <p>Hello,</p>
                <p>
                  Thank you for your note. Please find the updated materials attached below and let me know if you need anything else.
                </p>
                <p>Best regards,</p>
                <div
                  className="pt-2 border-t border-slate-100 overflow-x-auto"
                  dangerouslySetInnerHTML={{ __html: signatureHtml }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
          <div className="font-semibold text-slate-800 dark:text-slate-200">
            How to install in Gmail or Outlook
          </div>
          <ol className="list-decimal list-inside space-y-1">
            <li>
              Click <strong className="text-slate-800 dark:text-slate-200">Copy for Gmail / Outlook</strong> above.
            </li>
            <li>
              In <strong className="text-slate-800 dark:text-slate-200">Gmail</strong>: Settings → See all settings → Signature → Create new → Paste (<code className="font-mono">Ctrl+V</code> / <code className="font-mono">Cmd+V</code>) → Save Changes.
            </li>
            <li>
              In <strong className="text-slate-800 dark:text-slate-200">Outlook</strong>: Settings → Mail → Compose and reply → Email signature → Paste → Save.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
};

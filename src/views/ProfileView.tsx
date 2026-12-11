import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Save,
  Trash2,
  Upload,
  UserCircle2,
} from 'lucide-react';
import { EmployeeProfile } from '../types/suite';
import { sanitizeCardSlug } from '../utils/vcard';

interface ProfileViewProps {
  profile: EmployeeProfile;
  accountPhotoUrl: string | null;
  onSaveProfile: (next: EmployeeProfile, previousSlug?: string) => Promise<EmployeeProfile>;
}

async function compressAvatarFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not supported.');

    const srcMin = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.max(0, (img.naturalWidth - srcMin) / 2);
    const sy = Math.max(0, (img.naturalHeight - srcMin) / 2);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, size, size);

    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  accountPhotoUrl,
  onSaveProfile,
}) => {
  const [form, setForm] = useState<EmployeeProfile>(profile);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  const updateField = <K extends keyof EmployeeProfile>(key: K, value: EmployeeProfile[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'fullName' && !profile.updatedAt && typeof value === 'string') {
        const auto = sanitizeCardSlug(value, prev.cardSlug);
        if (auto.length >= 3) next.cardSlug = auto;
      }
      return next;
    });
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      updateField('avatarUrl', compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process profile photo.');
    } finally {
      e.target.value = '';
    }
  };

  const validateBeforeSave = (): string | null => {
    if (!form.fullName.trim()) {
      return 'Please enter your Full Name before saving your profile.';
    }
    if (!form.email.trim() && !form.mobilePhone.trim() && !form.workPhone.trim()) {
      return 'Please provide at least an Email address or Phone number.';
    }
    return null;
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const validationErr = validateBeforeSave();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const saved = await onSaveProfile(form, profile.cardSlug);
      setForm(saved);
      setStatusMsg(
        'Profile saved and synced to your Digital Business Card, Email Signature, and QR tools.'
      );
      window.setTimeout(() => setStatusMsg(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
            My Profile
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Update your details once — saving automatically syncs your Digital Business Card, Email Signature, and vCard QR tools.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {profile.updatedAt
              ? `Saved ${new Date(profile.updatedAt).toLocaleDateString()}`
              : 'Not yet saved'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save Profile</span>
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {statusMsg && (
        <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Card 1: Identity & Role */}
      <div className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#dee2e6] dark:border-slate-800">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            1. Identity &amp; Organization
          </h2>
        </div>

        <div className="p-5 space-y-5">
          {/* Avatar Row */}
          <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            {form.avatarUrl ? (
              <img
                src={form.avatarUrl}
                alt={form.fullName || 'Profile avatar'}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-[#dee2e6] dark:border-slate-700 bg-slate-100 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-[#0054A6]/10 text-[#0054A6] dark:bg-blue-500/15 dark:text-blue-400 flex items-center justify-center shrink-0">
                <UserCircle2 className="w-9 h-9" />
              </div>
            )}

            <div className="space-y-2 min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Profile Photo (Square Headshot)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photo</span>
                </button>
                {accountPhotoUrl && form.avatarUrl !== accountPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => updateField('avatarUrl', accountPhotoUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span>Use Account Photo</span>
                  </button>
                )}
                {form.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => updateField('avatarUrl', '')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                placeholder="e.g., Alex Rivera"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Role / Job Title
              </label>
              <input
                type="text"
                value={form.jobTitle}
                onChange={(e) => updateField('jobTitle', e.target.value)}
                placeholder="e.g., Product Designer"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Department / Practice
              </label>
              <input
                type="text"
                value={form.department}
                onChange={(e) => updateField('department', e.target.value)}
                placeholder="e.g., Creative & Digital"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Company / Organization
              </label>
              <input
                type="text"
                value={form.company}
                onChange={(e) => updateField('company', e.target.value)}
                placeholder="e.g., Northstar Studio or Freelance"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Office / City Address
              </label>
              <input
                type="text"
                value={form.officeLocation}
                onChange={(e) => updateField('officeLocation', e.target.value)}
                placeholder="e.g., Suite 400, 120 Market St, Manila"
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Short Headline / Bio
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {form.bio.length}/280
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={280}
                value={form.bio}
                onChange={(e) => updateField('bio', e.target.value)}
                placeholder="e.g., Helping teams launch modern web products and seamless digital workflows."
                className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Card 2: Contact & Social Channels */}
      <div className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#dee2e6] dark:border-slate-800">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
            2. Direct Contact &amp; Social Channels
          </h2>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Mobile Number
            </label>
            <input
              type="tel"
              value={form.mobilePhone}
              onChange={(e) => updateField('mobilePhone', e.target.value)}
              placeholder="+1 555 234 5678"
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Direct / Office Line
            </label>
            <input
              type="tel"
              value={form.workPhone}
              onChange={(e) => updateField('workPhone', e.target.value)}
              placeholder="+1 555 987 6543"
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Website / Portfolio
            </label>
            <input
              type="url"
              value={form.website}
              onChange={(e) => updateField('website', e.target.value)}
              placeholder="https://yourwebsite.com"
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Viber Number
            </label>
            <input
              type="text"
              value={form.viberNumber}
              onChange={(e) => updateField('viberNumber', e.target.value)}
              placeholder="+1 555 234 5678"
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              WhatsApp Number
            </label>
            <input
              type="text"
              value={form.whatsappNumber}
              onChange={(e) => updateField('whatsappNumber', e.target.value)}
              placeholder="+1 555 234 5678"
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              LinkedIn Profile URL
            </label>
            <input
              type="url"
              value={form.linkedinUrl}
              onChange={(e) => updateField('linkedinUrl', e.target.value)}
              placeholder="https://linkedin.com/in/..."
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Facebook Profile / Page URL
            </label>
            <input
              type="url"
              value={form.facebookUrl}
              onChange={(e) => updateField('facebookUrl', e.target.value)}
              placeholder="https://facebook.com/..."
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>
        </div>

        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-[#dee2e6] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Changes sync immediately to your Digital Business Card, Email Signature, and QR Contact tools upon saving.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors disabled:opacity-60 whitespace-nowrap self-end sm:self-auto"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving Profile...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save Profile</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
};

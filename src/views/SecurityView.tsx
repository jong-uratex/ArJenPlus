import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  beginTotpEnrollment,
  confirmTotpEnrollment,
  disableTotpAuthenticator,
  regenerateTotpBackupCodes,
} from '../services/totpService';
import { AppUser, AuthenticatorStatus } from '../types/suite';

interface SecurityViewProps {
  user: AppUser;
  totpStatus: AuthenticatorStatus;
  onTwoFactorActivated: (
    sessionToken: string,
    status: AuthenticatorStatus,
    nextAuthToken?: string
  ) => void;
  onTwoFactorDisabled: (nextAuthToken?: string) => void;
  onRefreshTotpStatus: () => Promise<void>;
  onSendVerificationEmail: () => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onSecurityEvent: (action: string, detail: string) => void;
}

function formatBase32Groups(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

export const SecurityView: React.FC<SecurityViewProps> = ({
  user,
  totpStatus,
  onTwoFactorActivated,
  onTwoFactorDisabled,
  onRefreshTotpStatus,
  onSendVerificationEmail,
  onChangePassword,
  onSecurityEvent,
}) => {
  const [setupData, setSetupData] = useState<{
    otpauthUrl: string;
    manualKey: string;
    setupToken: string;
    qrDataUrl: string;
  } | null>(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [confirmCode, setConfirmCode] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const [showRegenerate, setShowRegenerate] = useState(false);
  const [regenCode, setRegenCode] = useState('');
  const [regenLoading, setRegenLoading] = useState(false);

  const [showDisable, setShowDisable] = useState(false);
  const [disableCode, setDisableCode] = useState('');
  const [disableLoading, setDisableLoading] = useState(false);

  const [totpError, setTotpError] = useState<string | null>(null);
  const [totpNotice, setTotpNotice] = useState<string | null>(null);

  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const hasPasswordProvider = user.hasPassword;

  useEffect(() => {
    setTotpError(null);
  }, [totpStatus.enabled]);

  const handleStartSetup = async () => {
    setTotpError(null);
    setTotpNotice(null);
    setSetupLoading(true);
    try {
      const res = await beginTotpEnrollment();
      const qrDataUrl = await QRCode.toDataURL(res.otpauthUrl, {
        width: 220,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      setSetupData({
        otpauthUrl: res.otpauthUrl,
        manualKey: res.manualKey,
        setupToken: res.setupToken,
        qrDataUrl,
      });
      setConfirmCode('');
    } catch (err) {
      setTotpError(err instanceof Error ? err.message : 'Unable to start authenticator setup.');
    } finally {
      setSetupLoading(false);
    }
  };

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupData) return;
    setTotpError(null);

    if (!/^\d{6}$/.test(confirmCode.trim())) {
      setTotpError('Enter the 6-digit code shown in your authenticator app.');
      return;
    }

    setConfirming(true);
    try {
      const result = await confirmTotpEnrollment(setupData.setupToken, confirmCode.trim());
      setSetupData(null);
      setConfirmCode('');
      setBackupCodes(result.backupCodes);
      onTwoFactorActivated(result.sessionToken, result.status, result.authToken);
      onSecurityEvent('Enabled 2FA Authenticator', 'TOTP app & 8 backup codes active');
      setTotpNotice('Authenticator enabled. Save your backup recovery codes in a safe place.');
    } catch (err) {
      setTotpError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setConfirming(false);
    }
  };

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setTotpError(null);
    if (!/^\d{6}$/.test(regenCode.trim())) {
      setTotpError('Enter your current 6-digit authenticator code.');
      return;
    }

    setRegenLoading(true);
    try {
      const res = await regenerateTotpBackupCodes(regenCode.trim());
      setBackupCodes(res.backupCodes);
      setRegenCode('');
      setShowRegenerate(false);
      await onRefreshTotpStatus();
      onSecurityEvent('Regenerated 2FA Backup Codes', '8 new recovery codes issued');
      setTotpNotice('New backup recovery codes generated. Previous codes are now invalid.');
    } catch (err) {
      setTotpError(err instanceof Error ? err.message : 'Unable to regenerate backup codes.');
    } finally {
      setRegenLoading(false);
    }
  };

  const handleDisableAuthenticator = async (e: React.FormEvent) => {
    e.preventDefault();
    setTotpError(null);
    if (!disableCode.trim()) {
      setTotpError('Enter your 6-digit authenticator code or a backup recovery code.');
      return;
    }

    setDisableLoading(true);
    try {
      const res = await disableTotpAuthenticator(disableCode.trim());
      setDisableCode('');
      setShowDisable(false);
      setBackupCodes(null);
      onTwoFactorDisabled(res.authToken);
      onSecurityEvent('Disabled 2FA Authenticator', 'Two-factor authentication turned off');
      setTotpNotice('Authenticator 2FA has been turned off for your account.');
    } catch (err) {
      setTotpError(err instanceof Error ? err.message : 'Unable to disable authenticator.');
    } finally {
      setDisableLoading(false);
    }
  };

  const handleCopyManualKey = async () => {
    if (!setupData) return;
    try {
      await navigator.clipboard.writeText(setupData.manualKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyBackupCodes = async () => {
    if (!backupCodes) return;
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'));
      setCopiedBackup(true);
      window.setTimeout(() => setCopiedBackup(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownloadBackupCodes = () => {
    if (!backupCodes) return;
    const content = [
      'ArJen Plus — Backup Recovery Codes',
      `Account: ${user.email || user.uid}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Each code can be used once if you lose access to your authenticator app:',
      ...backupCodes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'arjen-plus-backup-codes.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSendEmailVerification = async () => {
    setVerificationError(null);
    setVerificationLoading(true);
    try {
      await onSendVerificationEmail();
      setVerificationSent(true);
    } catch (err) {
      setVerificationError(
        err instanceof Error ? err.message : 'Unable to send verification email.'
      );
    } finally {
      setVerificationLoading(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);

    if (!currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setPasswordSaving(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onSecurityEvent('Updated Account Password', user.email || 'Email account');
      setPasswordNotice('Your password has been updated.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
          Security &amp; Authenticator
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Protect your ArJen Plus login with an Authenticator app (2FA) and manage your email &amp; password settings.
        </p>
      </div>

      {/* Card 1: Two-Factor Authenticator */}
      <section className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dee2e6] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                totpStatus.enabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#0054A6] text-white'
              }`}
            >
              {totpStatus.enabled ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Smartphone className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
                Authenticator App (Two-Factor Authentication)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {totpStatus.enabled
                  ? 'Active — a 6-digit verification code is required at sign-in.'
                  : 'Require a 6-digit code from Google Authenticator, Authy, or 1Password when signing in.'}
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
              totpStatus.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60'
            }`}
          >
            {totpStatus.enabled ? 'Enabled' : 'Not Enabled'}
          </span>
        </div>

        <div className="p-5 space-y-5">
          {totpError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{totpError}</span>
            </div>
          )}

          {totpNotice && (
            <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{totpNotice}</span>
            </div>
          )}

          {/* Backup Recovery Codes Display (after setup or regeneration) */}
          {backupCodes && (
            <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    Save Your Backup Recovery Codes
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                    Each single-use code unlocks your account if you lose your phone. They are shown only once.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyBackupCodes}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {copiedBackup ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBackupCodes}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-[#0054A6] dark:hover:bg-blue-500 dark:hover:text-white whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .txt</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {backupCodes.map((code) => (
                  <div
                    key={code}
                    className="px-3 py-2 text-center font-mono text-xs font-semibold rounded bg-white dark:bg-slate-900 border border-[#dee2e6] dark:border-slate-800 text-slate-900 dark:text-slate-100 select-all"
                  >
                    {code}
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setBackupCodes(null)}
                  className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Done, I have saved these codes
                </button>
              </div>
            </div>
          )}

          {/* State 1: Not Enabled & Setup Not Started */}
          {!totpStatus.enabled && !setupData && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-[#dee2e6] dark:border-slate-800">
              <div className="space-y-1">
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Add an extra layer of protection
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Compatible with Google Authenticator, Microsoft Authenticator, Authy, 1Password, and Apple Passwords.
                </p>
              </div>
              <button
                type="button"
                onClick={handleStartSetup}
                disabled={setupLoading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {setupLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Preparing QR...</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="w-4 h-4" />
                    <span>Set Up Authenticator</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* State 2: Enrollment QR & 6-Digit Verification */}
          {!totpStatus.enabled && setupData && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-5 flex flex-col items-center p-4 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-[#dee2e6] dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  1. Scan QR Code
                </div>
                <div className="p-2 bg-white rounded-lg border border-[#dee2e6]">
                  <img
                    src={setupData.qrDataUrl}
                    alt="Authenticator setup QR code"
                    className="w-44 h-44"
                  />
                </div>
                <div className="w-full space-y-1.5 text-center">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Or enter this setup key manually:
                  </div>
                  <div className="flex items-center justify-center gap-1.5">
                    <code className="px-2.5 py-1 text-[11px] font-mono bg-white dark:bg-slate-900 border border-[#dee2e6] dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 break-all">
                      {formatBase32Groups(setupData.manualKey)}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyManualKey}
                      className="p-1.5 rounded border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      title="Copy setup key"
                    >
                      {copiedKey ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <form onSubmit={handleConfirmSetup} className="md:col-span-7 space-y-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    2. Enter Verification Code
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Enter the 6-digit code displayed in your authenticator app to confirm and activate two-factor login.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    6-Digit Authenticator Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={confirmCode}
                    onChange={(e) => setConfirmCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full max-w-xs px-4 py-2.5 text-center text-lg font-mono tracking-[0.35em] rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={confirming}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {confirming ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Activating...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Verify &amp; Enable 2FA</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSetupData(null);
                      setConfirmCode('');
                      setTotpError(null);
                    }}
                    className="px-3 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* State 3: Enabled Management */}
          {totpStatus.enabled && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-[#dee2e6] dark:border-slate-800">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Enrolled
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1">
                    {totpStatus.enrolledAt
                      ? new Date(totpStatus.enrolledAt).toLocaleDateString()
                      : 'Active'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-[#dee2e6] dark:border-slate-800">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Last Verified
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1">
                    {totpStatus.lastVerifiedAt
                      ? new Date(totpStatus.lastVerifiedAt).toLocaleString()
                      : 'Current session'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-[#dee2e6] dark:border-slate-800">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Backup Codes Left
                  </div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {totpStatus.backupCodesRemaining} of 8 remaining
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowRegenerate((prev) => !prev);
                    setShowDisable(false);
                    setTotpError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate Backup Codes</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDisable((prev) => !prev);
                    setShowRegenerate(false);
                    setTotpError(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Disable Authenticator</span>
                </button>
              </div>

              {showRegenerate && (
                <form
                  onSubmit={handleRegenerateCodes}
                  className="p-4 rounded-lg border border-[#dee2e6] dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-3"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Confirm with your current 6-digit authenticator code
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={regenCode}
                      onChange={(e) => setRegenCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-36 px-3 py-2 text-center font-mono tracking-[0.25em] text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={regenLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white disabled:opacity-60 whitespace-nowrap"
                    >
                      {regenLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Issue New Codes</span>
                    </button>
                  </div>
                </form>
              )}

              {showDisable && (
                <form
                  onSubmit={handleDisableAuthenticator}
                  className="p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 space-y-3"
                >
                  <div className="flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Enter a 6-digit authenticator code or backup code to disable two-factor authentication.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      maxLength={9}
                      value={disableCode}
                      onChange={(e) =>
                        setDisableCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                      }
                      placeholder="000000 or XXXX-XXXX"
                      className="w-44 px-3 py-2 text-center font-mono text-sm rounded-md border border-red-300 dark:border-red-900 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={disableLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-red-600 hover:bg-red-700 text-white disabled:opacity-60 whitespace-nowrap"
                    >
                      {disableLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Confirm Disable</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Card 2: Email Verification & Password */}
      <section className="bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dee2e6] dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-white">
              Account Credentials
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Manage email verification and password updates for your ArJen Plus login.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-6">
          {/* Account email row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg bg-slate-50 dark:bg-slate-900/50 border border-[#dee2e6] dark:border-slate-800">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {user.email || 'Signed-in Account'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Primary login email · Stored on your self-hosted database
                </div>
              </div>
            </div>
          </div>

          {/* Password update form */}
          {hasPasswordProvider ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Change Password
              </div>

              {passwordError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2 text-xs text-red-700 dark:text-red-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{passwordError}</span>
                </div>
              )}

              {passwordNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{passwordNotice}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Min 8 characters"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-[#0054A6] dark:hover:bg-blue-500 dark:hover:text-white transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {passwordSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  <span>Update Password</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Password updates are only available for email and password accounts.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

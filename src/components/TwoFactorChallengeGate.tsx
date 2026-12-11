import React, { useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { BrandMark } from './BrandMark';

interface TwoFactorChallengeGateProps {
  userEmail: string | null;
  onVerifyCode: (code: string) => Promise<{ method: 'totp' | 'recovery' }>;
  onSignOut: () => void;
}

export const TwoFactorChallengeGate: React.FC<TwoFactorChallengeGateProps> = ({
  userEmail,
  onVerifyCode,
  onSignOut,
}) => {
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = code.trim();

    if (!useRecovery && !/^\d{6}$/.test(cleaned)) {
      setErrorMsg('Enter the 6-digit code from your authenticator app.');
      return;
    }
    if (useRecovery && !/^[A-Z0-9]{4}-?[A-Z0-9]{4}$/i.test(cleaned)) {
      setErrorMsg('Enter an 8-character backup recovery code (e.g., ABCD-EFGH).');
      return;
    }

    setVerifying(true);
    try {
      await onVerifyCode(cleaned);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to verify authenticator code.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] dark:bg-[#0d1117] px-4 py-10">
      <div className="w-full max-w-md bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-xl shadow-lg overflow-hidden">
        <div className="bg-[#212529] px-6 py-5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-display font-bold text-white truncate">
                Two-Factor Verification
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {userEmail || 'Protected ArJen Plus Account'}
              </div>
            </div>
          </div>
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0054A6] dark:text-blue-400">
              {useRecovery ? (
                <KeyRound className="w-3.5 h-3.5" />
              ) : (
                <Smartphone className="w-3.5 h-3.5" />
              )}
              <span>
                {useRecovery ? 'Backup Recovery Code' : 'Authenticator App Required'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {useRecovery
                ? 'Enter one of your single-use 8-character backup recovery codes to unlock your workspace.'
                : 'Open Google Authenticator, Microsoft Authenticator, Authy, or 1Password and enter the 6-digit code for ArJen Plus.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2 text-xs text-red-700 dark:text-red-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {useRecovery ? 'Backup Recovery Code' : '6-Digit Verification Code'}
            </label>
            <input
              type="text"
              inputMode={useRecovery ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              autoFocus
              maxLength={useRecovery ? 9 : 6}
              value={code}
              onChange={(e) => {
                const val = e.target.value;
                setCode(
                  useRecovery
                    ? val.toUpperCase().replace(/[^A-Z0-9-]/g, '')
                    : val.replace(/\D/g, '').slice(0, 6)
                );
              }}
              placeholder={useRecovery ? 'XXXX-XXXX' : '000000'}
              className="w-full px-4 py-3 text-center text-xl font-mono tracking-[0.35em] rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
            />
          </div>

          <button
            type="submit"
            disabled={verifying}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0054A6] hover:bg-[#004488] text-white transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {verifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying Code...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Verify &amp; Unlock Workspace</span>
              </>
            )}
          </button>

          <div className="pt-3 border-t border-[#dee2e6] dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => {
                setUseRecovery((prev) => !prev);
                setCode('');
                setErrorMsg(null);
              }}
              className="font-medium text-[#0054A6] dark:text-blue-400 hover:underline"
            >
              {useRecovery ? 'Use 6-digit app code instead' : 'Use a backup recovery code'}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

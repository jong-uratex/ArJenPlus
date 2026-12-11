import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { BrandMark } from './BrandMark';

interface LoginGateProps {
  signingIn: boolean;
  authError: string | null;
  onClearError: () => void;
  onSignInWithEmail: (email: string, password: string) => Promise<void>;
  onSignUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<string | void>;
}

const SUITE_TOOLS_PREVIEW = [
  {
    icon: CreditCard,
    label: 'Digital Business Card',
    detail: 'Shareable contact page, QR & .vcf card',
  },
  {
    icon: QrCode,
    label: 'QR Code Generator',
    detail: 'Custom PNG & vector SVG QR exports',
  },
  {
    icon: Link2,
    label: 'Built-in URL Shortener',
    detail: 'Custom /r/ links, UTM builder & live editing',
  },
  {
    icon: Mail,
    label: 'Email Signature Builder',
    detail: 'Clean Gmail & Outlook HTML templates',
  },
];

function computePasswordStrength(password: string): {
  score: number;
  label: string;
  barClass: string;
} {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  if (score <= 1) return { score, label: 'Weak', barClass: 'bg-red-500' };
  if (score === 2) return { score, label: 'Fair', barClass: 'bg-amber-500' };
  if (score === 3) return { score, label: 'Good', barClass: 'bg-blue-500' };
  return { score, label: 'Strong', barClass: 'bg-emerald-500' };
}

export const LoginGate: React.FC<LoginGateProps> = ({
  signingIn,
  authError,
  onClearError,
  onSignInWithEmail,
  onSignUpWithEmail,
  onSendPasswordReset,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [resetPending, setResetPending] = useState(false);

  const switchMode = (next: 'signin' | 'signup' | 'reset') => {
    setMode(next);
    setLocalError(null);
    setStatusMessage(null);
    onClearError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setStatusMessage(null);
    onClearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      setResetPending(true);
      try {
        const msg = await onSendPasswordReset(trimmedEmail);
        setStatusMessage(
          typeof msg === 'string' && msg.trim()
            ? msg
            : `Password reset request submitted for ${trimmedEmail}.`
        );
      } catch {
        // Error surfaced via authError
      } finally {
        setResetPending(false);
      }
      return;
    }

    if (mode === 'signin') {
      if (!password) {
        setLocalError('Please enter your password.');
        return;
      }
      try {
        await onSignInWithEmail(trimmedEmail, password);
      } catch {
        // Error surfaced via authError
      }
      return;
    }

    // Create account validation
    if (!fullName.trim()) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    try {
      await onSignUpWithEmail(fullName.trim(), trimmedEmail, password);
    } catch {
      // Error surfaced via authError
    }
  };

  const displayError = localError || authError;
  const strength = computePasswordStrength(password);

  return (
    <div className="min-h-screen flex flex-col justify-center items-center bg-[#f4f6f9] dark:bg-[#0d1117] px-4 py-10">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-xl overflow-hidden shadow-lg">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 bg-[#212529] text-slate-100 p-8 sm:p-9 flex flex-col justify-between gap-7 border-b lg:border-b-0 lg:border-r border-slate-800">
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <BrandMark className="w-11 h-11 shrink-0" />
              <div>
                <div className="font-display font-bold text-xl tracking-tight text-white">
                  ArJen Plus
                </div>
                <div className="text-xs text-slate-400">
                  Smart Digital Identity &amp; Productivity Hub
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed pt-1">
              Sign in with your email and password, and protect your account with two-factor Authenticator app verification.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Included Tools
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {SUITE_TOOLS_PREVIEW.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="flex items-center gap-3 p-2.5 rounded-lg bg-white/5 border border-white/10"
                  >
                    <div className="w-8 h-8 rounded-md bg-[#0054A6] text-white flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {item.detail}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400 pt-2 border-t border-white/10">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Protected by Email Sign-In &amp; 2FA Authenticator</span>
          </div>
        </div>

        {/* Right Sign-In / Sign-Up Panel */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0054A6] dark:text-blue-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Account Access</span>
                </div>
                <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                  {mode === 'signin'
                    ? 'Sign in to ArJen Plus'
                    : mode === 'signup'
                    ? 'Create your account'
                    : 'Reset password'}
                </h1>
              </div>

              {mode !== 'reset' && (
                <div className="inline-flex rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'signin'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === 'signup'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Register
                  </button>
                </div>
              )}
            </div>

            {displayError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>{displayError}</div>
              </div>
            )}

            {statusMessage && (
              <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{statusMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Alex Rivera"
                    autoComplete="name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-xs font-medium text-[#0054A6] dark:text-blue-400 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {mode === 'signup' && password.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className={`h-1 rounded-full ${
                              step <= strength.score
                                ? strength.barClass
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Strength: {strength.label}</span>
                        <span>Use 8+ chars with letters &amp; numbers</span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0054A6]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn || resetPending}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#0054A6] hover:bg-[#004488] text-white shadow-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {signingIn || resetPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {mode === 'signup'
                        ? 'Creating Account...'
                        : mode === 'reset'
                        ? 'Sending Reset Link...'
                        : 'Signing In...'}
                    </span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {mode === 'signup'
                        ? 'Create Account'
                        : mode === 'reset'
                        ? 'Send Password Reset Email'
                        : 'Sign In'}
                    </span>
                  </>
                )}
              </button>
            </form>

            {mode === 'reset' && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="text-xs font-medium text-[#0054A6] dark:text-blue-400 hover:underline"
                >
                  Back to Sign In
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-[#dee2e6] dark:border-slate-800 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Enable Authenticator 2FA inside Security settings after signing in.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

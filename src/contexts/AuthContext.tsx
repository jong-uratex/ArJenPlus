import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  changeAccountPasswordApi,
  loginWithAccount,
  registerAccount,
  requestPasswordReset,
  sendAccountVerificationEmail,
  setAuthToken,
} from '../services/suiteApiService';
import { fetchAuthenticatorStatus, verifyTotpLoginCode } from '../services/totpService';
import { AppUser, AuthenticatorStatus } from '../types/suite';

const DEFAULT_TOTP_STATUS: AuthenticatorStatus = {
  enabled: false,
  backupCodesRemaining: 0,
  serverEncrypted: false,
};

interface AuthContextValue {
  user: AppUser | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  totpChecking: boolean;
  totpStatus: AuthenticatorStatus;
  totpSessionToken: string | null;
  requiresTwoFactor: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<string>;
  sendVerificationEmail: () => Promise<void>;
  changeAccountPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  verifyTwoFactorCode: (code: string) => Promise<{ method: 'totp' | 'recovery' }>;
  refreshTotpStatus: () => Promise<void>;
  setTwoFactorSession: (
    sessionToken: string,
    status: AuthenticatorStatus,
    nextAuthToken?: string
  ) => void;
  clearTwoFactorSession: (nextAuthToken?: string) => void;
  updateUserDisplayName: (displayName: string) => void;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authReady] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [totpChecking, setTotpChecking] = useState(false);
  const [totpStatus, setTotpStatus] = useState<AuthenticatorStatus>(DEFAULT_TOTP_STATUS);
  const [totpSessionToken, setTotpSessionToken] = useState<string | null>(null);

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await loginWithAccount(email.trim(), password);
      setAuthToken(res.authToken);
      setTotpSessionToken(null);
      setTotpStatus(res.totpStatus);
      setUser(res.user);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to sign in. Please try again.';
      setAuthError(message);
      throw new Error(message);
    } finally {
      setSigningIn(false);
    }
  };

  const signUpWithEmail = async (fullName: string, email: string, password: string) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await registerAccount(fullName.trim(), email.trim(), password);
      setAuthToken(res.authToken);
      setTotpSessionToken(null);
      setTotpStatus(res.totpStatus);
      setUser(res.user);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to create account. Please try again.';
      setAuthError(message);
      throw new Error(message);
    } finally {
      setSigningIn(false);
    }
  };

  const sendPasswordReset = async (email: string): Promise<string> => {
    setAuthError(null);
    try {
      const res = await requestPasswordReset(email.trim());
      return res.message;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to process password reset request.';
      setAuthError(message);
      throw new Error(message);
    }
  };

  const sendVerificationEmail = async () => {
    await sendAccountVerificationEmail();
  };

  const changeAccountPassword = async (currentPassword: string, newPassword: string) => {
    const res = await changeAccountPasswordApi(currentPassword, newPassword);
    if (res.authToken) {
      setAuthToken(res.authToken);
    }
  };

  const verifyTwoFactorCode = async (code: string) => {
    if (!user) throw new Error('Not authenticated.');
    const result = await verifyTotpLoginCode(code);
    if (result.authToken) {
      setAuthToken(result.authToken);
    }
    setTotpSessionToken(result.sessionToken);
    setTotpStatus((prev) => ({
      ...prev,
      lastVerifiedAt: new Date().toISOString(),
      backupCodesRemaining:
        result.backupCodesRemaining !== undefined
          ? result.backupCodesRemaining
          : prev.backupCodesRemaining,
    }));
    return { method: result.method };
  };

  const refreshTotpStatus = useCallback(async () => {
    if (!user) return;
    setTotpChecking(true);
    try {
      const status = await fetchAuthenticatorStatus();
      setTotpStatus(status);
    } catch (err) {
      console.error('Failed to check authenticator status:', err);
    } finally {
      setTotpChecking(false);
    }
  }, [user]);

  const setTwoFactorSession = (
    sessionToken: string,
    status: AuthenticatorStatus,
    nextAuthToken?: string
  ) => {
    if (nextAuthToken) {
      setAuthToken(nextAuthToken);
    }
    setTotpSessionToken(sessionToken);
    setTotpStatus(status);
  };

  const clearTwoFactorSession = (nextAuthToken?: string) => {
    if (nextAuthToken) {
      setAuthToken(nextAuthToken);
    }
    setTotpSessionToken(null);
    setTotpStatus(DEFAULT_TOTP_STATUS);
  };

  const updateUserDisplayName = (displayName: string) => {
    setUser((prev) => (prev ? { ...prev, displayName } : prev));
  };

  const signOut = async () => {
    setAuthError(null);
    setAuthToken(null);
    setTotpSessionToken(null);
    setTotpStatus(DEFAULT_TOTP_STATUS);
    setUser(null);
  };

  const requiresTwoFactor = Boolean(
    user && !totpChecking && totpStatus.enabled && !totpSessionToken
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        totpChecking,
        totpStatus,
        totpSessionToken,
        requiresTwoFactor,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        sendVerificationEmail,
        changeAccountPassword,
        verifyTwoFactorCode,
        refreshTotpStatus,
        setTwoFactorSession,
        clearTwoFactorSession,
        updateUserDisplayName,
        signOut,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

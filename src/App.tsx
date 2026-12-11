/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ExternalLink, ArrowLeft, Loader2 } from 'lucide-react';
import { AdminLayout } from './components/AdminLayout';
import { BrandMark } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginGate } from './components/LoginGate';
import { TwoFactorChallengeGate } from './components/TwoFactorChallengeGate';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { OverviewView } from './views/OverviewView';
import { ProfileView } from './views/ProfileView';
import { SecurityView } from './views/SecurityView';
import { DigitalCardView } from './views/DigitalCardView';
import { PublicCardPage } from './views/PublicCardPage';
import { QrGeneratorView } from './views/QrGeneratorView';
import { UrlShortenerView } from './views/UrlShortenerView';
import { EmailSignatureView } from './views/EmailSignatureView';
import {
  ActivityEntry,
  EmployeeProfile,
  SavedQrItem,
  ShortenedLinkItem,
  SignatureProfile,
  SuiteMetrics,
  ToolId,
} from './types/suite';
import { DEFAULT_CARD_BANNER_URL } from './data/cardThemes';
import {
  DEFAULT_SIGNATURE_PROFILE,
  decodePortableUrl,
  loadThemePreference,
  saveThemePreference,
} from './utils/storage';
import {
  addActivityDoc,
  checkShortSlugAvailability,
  createNativeShortUrl,
  deleteQrPresetDoc,
  deleteShortLinkDoc,
  fetchPublicShortUrl,
  incrementMetricDoc,
  incrementShortLinkClickDoc,
  loadUserSuiteWorkspace,
  saveEmployeeProfileAndCard,
  saveQrPresetDoc,
  saveShortLinkDoc,
  saveSignatureProfileDoc,
  updateShortLinkDoc,
} from './services/suiteApiService';
import { ShortenerProvider } from './types/suite';

const EMPTY_METRICS: SuiteMetrics = {
  qrGenerated: 0,
  linksShortened: 0,
  signaturesCreated: 0,
  logosDownloaded: 0,
};

const EMPTY_EMPLOYEE_PROFILE: EmployeeProfile = {
  fullName: '',
  jobTitle: '',
  department: '',
  company: '',
  officeLocation: '',
  email: '',
  mobilePhone: '',
  workPhone: '',
  website: '',
  bio: '',
  linkedinUrl: '',
  facebookUrl: '',
  viberNumber: '',
  whatsappNumber: '',
  avatarUrl: '',
  bannerUrl: DEFAULT_CARD_BANNER_URL,
  cardSlug: 'arjen-card',
  cardTheme: 'classic-blue',
  accentColor: '#0054A6',
  cardPublished: true,
};

function SuiteWorkspace() {
  const {
    user,
    authReady,
    signingIn,
    authError,
    totpChecking,
    totpStatus,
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
    clearAuthError,
  } = useAuth();

  const [activeTool, setActiveTool] = useState<ToolId>('overview');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [metrics, setMetrics] = useState<SuiteMetrics>(EMPTY_METRICS);
  const [qrHistory, setQrHistory] = useState<SavedQrItem[]>([]);
  const [shortLinks, setShortLinks] = useState<ShortenedLinkItem[]>([]);
  const [signatureProfile, setSignatureProfile] = useState<SignatureProfile>(
    DEFAULT_SIGNATURE_PROFILE
  );
  const [employeeProfile, setEmployeeProfile] =
    useState<EmployeeProfile>(EMPTY_EMPLOYEE_PROFILE);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [prefillQrUrl, setPrefillQrUrl] = useState<string>('');
  const [prefillShortUrl, setPrefillShortUrl] = useState<string>('');

  // Public ?u= portable redirect, ?s= native short link, or ?card=<slug> digital business card route
  const [initialUrlParams] = useState(() => new URLSearchParams(window.location.search));
  const [cardSlugParam, setCardSlugParam] = useState<string | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('card');
    return raw ? raw.trim().toLowerCase() : null;
  });
  const [shortSlugParam, setShortSlugParam] = useState<string | null>(() => {
    const querySlug = new URLSearchParams(window.location.search).get('s');
    if (querySlug?.trim()) return querySlug.trim().toLowerCase();
    const pathMatch = window.location.pathname.match(/^\/r\/([a-z0-9-]+)\/?$/i);
    return pathMatch ? pathMatch[1].toLowerCase() : null;
  });
  const [shortResolveState, setShortResolveState] = useState<{
    status: 'idle' | 'loading' | 'found' | 'paused' | 'not-found';
    targetUrl?: string;
    title?: string;
  }>(() => {
    const querySlug = new URLSearchParams(window.location.search).get('s');
    const pathMatch = window.location.pathname.match(/^\/r\/([a-z0-9-]+)\/?$/i);
    return {
      status: querySlug?.trim() || pathMatch ? 'loading' : 'idle',
    };
  });
  const [portableRedirectTarget, setPortableRedirectTarget] = useState<string | null>(() => {
    const uParam = initialUrlParams.get('u');
    return uParam ? decodePortableUrl(uParam) : null;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  useEffect(() => {
    if (!portableRedirectTarget) return;
    const timer = window.setTimeout(() => {
      window.location.replace(portableRedirectTarget);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [portableRedirectTarget]);

  useEffect(() => {
    if (!shortSlugParam) return;
    let cancelled = false;
    setShortResolveState({ status: 'loading' });

    fetchPublicShortUrl(shortSlugParam)
      .then((res) => {
        if (cancelled) return;
        if (!res) {
          setShortResolveState({ status: 'not-found' });
          return;
        }
        if (!res.isActive) {
          setShortResolveState({ status: 'paused', title: res.title });
          return;
        }
        if (/^https?:\/\//i.test(res.originalUrl)) {
          setShortResolveState({
            status: 'found',
            targetUrl: res.originalUrl,
            title: res.title,
          });
          window.setTimeout(() => {
            if (!cancelled) {
              window.location.replace(res.originalUrl);
            }
          }, 500);
        } else {
          setShortResolveState({ status: 'not-found' });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setShortResolveState({ status: 'not-found' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shortSlugParam]);

  useEffect(() => {
    if (!user || totpChecking || requiresTwoFactor) {
      setMetrics(EMPTY_METRICS);
      setQrHistory([]);
      setShortLinks([]);
      setSignatureProfile(DEFAULT_SIGNATURE_PROFILE);
      setEmployeeProfile(EMPTY_EMPLOYEE_PROFILE);
      setActivity([]);
      return;
    }

    let cancelled = false;
    setWorkspaceLoading(true);
    loadUserSuiteWorkspace()
      .then((data) => {
        if (cancelled) return;
        setMetrics(data.metrics);
        setQrHistory(data.qrHistory);
        setShortLinks(data.shortLinks);
        setSignatureProfile(data.signatureProfile);
        setEmployeeProfile(data.employeeProfile);
        setActivity(data.activity);
      })
      .finally(() => {
        if (!cancelled) setWorkspaceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, totpChecking, requiresTwoFactor]);

  const recordActivity = (
    tool: ActivityEntry['tool'],
    action: string,
    detail: string
  ) => {
    const optimistic: ActivityEntry = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool,
      action,
      detail,
      timestamp: new Date().toISOString(),
    };
    setActivity((prev) => [optimistic, ...prev].slice(0, 20));
    if (user) {
      void addActivityDoc({ tool, action, detail });
    }
  };

  const handleQrGenerated = (item: SavedQrItem) => {
    setQrHistory((prev) => [item, ...prev.filter((q) => q.id !== item.id)].slice(0, 15));
    setMetrics((prev) => ({ ...prev, qrGenerated: prev.qrGenerated + 1 }));
    recordActivity('qr', `Generated ${item.type.toUpperCase()} QR`, item.label);

    if (user) {
      void saveQrPresetDoc(item);
      void incrementMetricDoc('qrGenerated');
    }
  };

  const handleDeleteQr = (id: string) => {
    setQrHistory((prev) => prev.filter((item) => item.id !== id));
    if (user) {
      void deleteQrPresetDoc(id);
    }
  };

  const handleAddShortLink = (link: ShortenedLinkItem) => {
    setShortLinks((prev) => [link, ...prev]);
    setMetrics((prev) => ({ ...prev, linksShortened: prev.linksShortened + 1 }));
    recordActivity(
      'shortener',
      `Shortened link (${link.provider === 'native' ? 'ArJen' : link.provider})`,
      link.shortUrl
    );

    if (user) {
      void saveShortLinkDoc(link);
      void incrementMetricDoc('linksShortened');
    }
  };

  const handleUpdateShortLink = async (params: {
    id: string;
    slug: string;
    provider: ShortenerProvider;
    title: string;
    originalUrl: string;
    isActive: boolean;
  }) => {
    if (!user) return;
    const updated = await updateShortLinkDoc(params);
    setShortLinks((prev) =>
      prev.map((item) =>
        item.id === params.id
          ? {
              ...item,
              title: updated.title,
              originalUrl: updated.originalUrl,
              isActive: updated.isActive,
            }
          : item
      )
    );
    recordActivity(
      'shortener',
      updated.isActive ? 'Updated Short Link' : 'Paused Short Link',
      `/r/${params.slug}`
    );
  };

  const handleDeleteShortLink = (id: string) => {
    setShortLinks((prev) => prev.filter((item) => item.id !== id));
    if (user) {
      void deleteShortLinkDoc(id);
    }
  };

  const handleIncrementClick = (id: string) => {
    setShortLinks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, clicks: item.clicks + 1 } : item))
    );
    if (user) {
      void incrementShortLinkClickDoc(id);
    }
  };

  const handleSaveSignatureProfile = (profile: SignatureProfile) => {
    setSignatureProfile(profile);
    if (user) {
      void saveSignatureProfileDoc(profile);
    }
  };

  const handleSignatureExported = (action: string, detail: string) => {
    setMetrics((prev) => ({ ...prev, signaturesCreated: prev.signaturesCreated + 1 }));
    recordActivity('signature', action, detail);

    if (user) {
      void incrementMetricDoc('signaturesCreated');
    }
  };

  const handleSaveEmployeeProfile = async (
    nextProfile: EmployeeProfile,
    previousSlug?: string,
    syncSignature = false
  ): Promise<EmployeeProfile> => {
    if (!user) return nextProfile;
    const saved = await saveEmployeeProfileAndCard(
      nextProfile,
      previousSlug ?? employeeProfile.cardSlug
    );
    setEmployeeProfile(saved);
    if (saved.fullName) {
      updateUserDisplayName(saved.fullName);
    }

    if (syncSignature) {
      const syncedSig: SignatureProfile = {
        fullName: saved.fullName,
        jobTitle: saved.jobTitle,
        department: saved.department,
        contactNumber: saved.mobilePhone || saved.workPhone,
        email: saved.email,
        company: saved.company,
        address: saved.officeLocation,
      };
      setSignatureProfile(syncedSig);
      void saveSignatureProfileDoc(syncedSig);
    }

    recordActivity(
      'profile',
      'Updated Profile & Digital Card',
      `${saved.fullName || 'User'} · ?card=${saved.cardSlug}`
    );
    return saved;
  };

  const handleClearShortParam = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('s');
    if (/^\/r\/[a-z0-9-]+\/?$/i.test(url.pathname)) {
      url.pathname = '/';
    }
    window.history.replaceState({}, '', url.toString());
    setShortSlugParam(null);
    setShortResolveState({ status: 'idle' });
  };

  // Native /r/<slug> or ?s=<slug> short link resolver
  if (shortSlugParam) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#0d1117] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-sm p-6 text-center space-y-4">
          <div className="flex justify-center">
            <BrandMark className="w-11 h-11" />
          </div>

          {shortResolveState.status === 'loading' && (
            <>
              <h1 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Resolving Short Link...
              </h1>
              <div className="flex justify-center text-[#0054A6] dark:text-blue-400">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                /r/{shortSlugParam}
              </p>
            </>
          )}

          {shortResolveState.status === 'found' && shortResolveState.targetUrl && (
            <>
              <h1 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Redirecting to Destination...
              </h1>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all bg-slate-50 dark:bg-slate-900 p-2.5 rounded border border-[#dee2e6] dark:border-slate-800">
                {shortResolveState.targetUrl}
              </p>
              <div className="flex items-center justify-center gap-2">
                <a
                  href={shortResolveState.targetUrl}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] text-white"
                >
                  Continue Now <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={handleClearShortParam}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Open ArJen Plus
                </button>
              </div>
            </>
          )}

          {shortResolveState.status === 'paused' && (
            <>
              <h1 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Short Link Paused
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                The link <span className="font-mono font-semibold">/r/{shortSlugParam}</span>
                {shortResolveState.title ? ` (${shortResolveState.title})` : ''} has been temporarily paused by its owner.
              </p>
              <button
                type="button"
                onClick={handleClearShortParam}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Open ArJen Plus
              </button>
            </>
          )}

          {shortResolveState.status === 'not-found' && (
            <>
              <h1 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Short Link Not Found
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                The short slug <span className="font-mono font-semibold">/r/{shortSlugParam}</span> does not exist or may have been deleted.
              </p>
              <button
                type="button"
                onClick={handleClearShortParam}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Open ArJen Plus
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Public Digital Business Card route (?card=<slug>)
  if (cardSlugParam) {
    return (
      <PublicCardPage
        cardSlug={cardSlugParam}
        onOpenSuite={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('card');
          window.history.replaceState({}, '', url.toString());
          setCardSlugParam(null);
        }}
      />
    );
  }

  // Handle ?u= portable redirect links cleanly before login gate
  if (portableRedirectTarget) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#0d1117] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-[#161b22] rounded-md border border-[#dee2e6] dark:border-slate-800 shadow-sm p-6 text-center space-y-4">
          <div className="flex justify-center">
            <BrandMark className="w-11 h-11" />
          </div>
          <h1 className="text-base font-display font-bold text-slate-900 dark:text-white">
            Redirecting via ArJen Plus...
          </h1>
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 break-all bg-slate-50 dark:bg-slate-900 p-2.5 rounded border border-[#dee2e6] dark:border-slate-800">
            {portableRedirectTarget}
          </p>
          <div className="flex items-center justify-center gap-2">
            <a
              href={portableRedirectTarget}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] text-white"
            >
              Continue Now <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => {
                const url = new URL(window.location.href);
                url.searchParams.delete('u');
                window.history.replaceState({}, '', url.toString());
                setPortableRedirectTarget(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Open Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#0d1117] flex flex-col items-center justify-center gap-3 p-4">
        <BrandMark className="w-10 h-10" />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#0054A6]" />
          Loading ArJen Plus...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginGate
        signingIn={signingIn}
        authError={authError}
        onClearError={clearAuthError}
        onSignInWithEmail={signInWithEmail}
        onSignUpWithEmail={signUpWithEmail}
        onSendPasswordReset={sendPasswordReset}
      />
    );
  }

  if (totpChecking) {
    return (
      <div className="min-h-screen bg-[#f4f6f9] dark:bg-[#0d1117] flex flex-col items-center justify-center gap-3 p-4">
        <BrandMark className="w-10 h-10" />
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#0054A6]" />
          Verifying security status...
        </div>
      </div>
    );
  }

  if (requiresTwoFactor) {
    return (
      <TwoFactorChallengeGate
        userEmail={user.email}
        onVerifyCode={verifyTwoFactorCode}
        onSignOut={signOut}
      />
    );
  }

  return (
    <AdminLayout
      activeTool={activeTool}
      onSelectTool={setActiveTool}
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      user={user}
      onSignOut={signOut}
    >
      {workspaceLoading && (
        <div className="mb-3 px-3 py-2 rounded-md border border-[#dee2e6] dark:border-slate-800 bg-white dark:bg-[#161b22] flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0054A6]" />
          Loading your workspace...
        </div>
      )}

      {activeTool === 'overview' && (
        <OverviewView
          metrics={metrics}
          shortLinks={shortLinks}
          activity={activity}
          employeeProfile={employeeProfile}
          authenticatorEnabled={totpStatus.enabled}
          onSelectTool={setActiveTool}
          onDeleteShortLink={handleDeleteShortLink}
          onIncrementLinkClick={handleIncrementClick}
        />
      )}

      {activeTool === 'profile' && (
        <ProfileView
          profile={employeeProfile}
          accountPhotoUrl={user.photoURL}
          onSaveProfile={(next, prevSlug) => handleSaveEmployeeProfile(next, prevSlug, true)}
        />
      )}

      {activeTool === 'security' && (
        <SecurityView
          user={user}
          totpStatus={totpStatus}
          onTwoFactorActivated={setTwoFactorSession}
          onTwoFactorDisabled={clearTwoFactorSession}
          onRefreshTotpStatus={refreshTotpStatus}
          onSendVerificationEmail={sendVerificationEmail}
          onChangePassword={changeAccountPassword}
          onSecurityEvent={(action, detail) => recordActivity('security', action, detail)}
        />
      )}

      {activeTool === 'card' && (
        <DigitalCardView
          profile={employeeProfile}
          onEditProfile={() => setActiveTool('profile')}
          onUpdateProfile={(next, prevSlug) => handleSaveEmployeeProfile(next, prevSlug, false)}
          onShortenCardUrl={(cardUrl) => {
            setPrefillShortUrl(cardUrl);
            setActiveTool('shortener');
          }}
          onExported={(action, detail) => recordActivity('card', action, detail)}
        />
      )}

      {activeTool === 'qr' && (
        <QrGeneratorView
          prefillUrl={prefillQrUrl}
          onClearPrefill={() => setPrefillQrUrl('')}
          history={qrHistory}
          employeeProfile={employeeProfile}
          onGenerated={handleQrGenerated}
          onDeleteHistory={handleDeleteQr}
        />
      )}

      {activeTool === 'shortener' && (
        <UrlShortenerView
          links={shortLinks}
          prefillUrl={prefillShortUrl}
          onClearPrefill={() => setPrefillShortUrl('')}
          onAddLink={handleAddShortLink}
          onUpdateLink={handleUpdateShortLink}
          onDeleteLink={handleDeleteShortLink}
          onIncrementClick={handleIncrementClick}
          onGenerateQrForUrl={(url) => {
            setPrefillQrUrl(url);
            setActiveTool('qr');
          }}
          onCreateNativeShortUrl={(params) => createNativeShortUrl(params)}
          onCheckSlugAvailability={(slug) => checkShortSlugAvailability(slug)}
        />
      )}

      {activeTool === 'signature' && (
        <EmailSignatureView
          profile={signatureProfile}
          websiteUrl={employeeProfile.website}
          onSaveProfile={handleSaveSignatureProfile}
          onExported={handleSignatureExported}
        />
      )}
    </AdminLayout>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SuiteWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;

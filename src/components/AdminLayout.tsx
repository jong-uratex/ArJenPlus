import React, { useState } from 'react';
import {
  LayoutDashboard,
  QrCode,
  Link2,
  Mail,
  Menu,
  X,
  Sun,
  Moon,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  UserCircle2,
  CreditCard,
  ShieldCheck,
} from 'lucide-react';
import { ToolId } from '../types/suite';
import { BrandMark } from './BrandMark';

interface NavItem {
  id: ToolId;
  label: string;
  section: 'workspace' | 'tools';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Dashboard', section: 'workspace', icon: LayoutDashboard },
  { id: 'profile', label: 'My Profile', section: 'workspace', icon: UserCircle2 },
  { id: 'security', label: 'Security & 2FA', section: 'workspace', icon: ShieldCheck },
  { id: 'card', label: 'Digital Business Card', section: 'tools', icon: CreditCard },
  { id: 'qr', label: 'QR Code Generator', section: 'tools', icon: QrCode },
  { id: 'shortener', label: 'URL Shortener', section: 'tools', icon: Link2 },
  { id: 'signature', label: 'Email Signature', section: 'tools', icon: Mail },
];

const TOOL_TITLES: Record<ToolId, string> = {
  overview: 'Dashboard Overview',
  profile: 'My Profile',
  security: 'Security & Authenticator',
  card: 'Digital Business Card',
  qr: 'QR Code Generator',
  shortener: 'URL Shortener',
  signature: 'Email Signature Generator',
};

interface AdminLayoutUser {
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

interface AdminLayoutProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  user?: AdminLayoutUser | null;
  onSignOut?: () => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  activeTool,
  onSelectTool,
  theme,
  onToggleTheme,
  user,
  onSignOut,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (tool: ToolId) => {
    onSelectTool(tool);
    setMobileMenuOpen(false);
  };

  const workspaceNav = NAV_ITEMS.filter((n) => n.section === 'workspace');
  const toolsNav = NAV_ITEMS.filter((n) => n.section === 'tools');

  return (
    <div className="min-h-screen flex bg-[#f4f6f9] text-[#212529] dark:bg-[#0d1117] dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-[#212529] text-slate-200 border-r border-slate-800 transition-all duration-200 lg:static ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[256px]'
        } ${mobileMenuOpen ? 'translate-x-0 w-[256px]' : '-translate-x-full lg:translate-x-0'}`}
        aria-label="Primary Sidebar"
      >
        {/* Sidebar Brand Header */}
        <div className="h-[57px] flex items-center justify-between px-4 border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded-md min-w-0"
          >
            <BrandMark className="w-8 h-8 shrink-0" />
            {!sidebarCollapsed && (
              <span className="font-display font-semibold text-[16px] tracking-tight text-white whitespace-nowrap truncate">
                ArJen Plus
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sidebar Navigation Menu */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            {!sidebarCollapsed && (
              <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Workspace
              </div>
            )}
            <ul className="space-y-1">
              {workspaceNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTool === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[14px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                        isActive
                          ? 'bg-[#0054A6] text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/8 hover:text-white'
                      } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            {!sidebarCollapsed && (
              <div className="px-3 mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Productivity Tools
              </div>
            )}
            <ul className="space-y-1">
              {toolsNav.map((item) => {
                const Icon = item.icon;
                const isActive = activeTool === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-[14px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                        isActive
                          ? 'bg-[#0054A6] text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/8 hover:text-white'
                      } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        {/* Sidebar Footer User / Info */}
        <div className="p-3 border-t border-white/10 shrink-0">
          {user ? (
            !sidebarCollapsed ? (
              <div className="flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-md bg-white/5 border border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'User'}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/20"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-[#0054A6] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {(user.displayName || user.email || 'A').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">
                      {user.displayName || 'ArJen Plus Member'}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {user.email}
                    </div>
                  </div>
                </div>
                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    title="Sign out"
                    aria-label="Sign out"
                    className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded transition-colors shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-white/20"
                    title={`${user.displayName || 'User'} (${user.email || ''})`}
                  />
                ) : (
                  <div
                    className="w-8 h-8 rounded-full bg-[#0054A6] text-white text-xs font-bold flex items-center justify-center"
                    title={user.email || 'ArJen Plus Member'}
                  >
                    {(user.displayName || user.email || 'A').charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
            )
          ) : !sidebarCollapsed ? (
            <div className="px-2 py-1.5 text-xs text-slate-400 leading-relaxed">
              <div className="font-medium text-slate-200 truncate">ArJen Plus</div>
              <div className="truncate">Open Productivity Hub</div>
            </div>
          ) : (
            <div className="flex justify-center py-1 text-[11px] font-semibold text-slate-400">
              A+
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navbar */}
        <header className="h-[57px] sticky top-0 z-30 bg-white dark:bg-[#161b22] border-b border-[#dee2e6] dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              className="hidden lg:inline-flex p-2 -ml-2 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-[18px] h-[18px]" />
              ) : (
                <PanelLeftClose className="w-[18px] h-[18px]" />
              )}
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              <button
                type="button"
                onClick={() => onSelectTool('overview')}
                className="text-slate-500 hover:text-[#0054A6] dark:text-slate-400 dark:hover:text-blue-400 font-medium whitespace-nowrap transition-colors"
              >
                ArJen Plus
              </button>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {TOOL_TITLES[activeTool]}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light Mode</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden sm:inline">Dark Mode</span>
                </>
              )}
            </button>

            {user && onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#dee2e6] dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
                title={`Signed in as ${user.email || 'User'}`}
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Footer */}
        <footer className="bg-white dark:bg-[#161b22] border-t border-[#dee2e6] dark:border-slate-800 px-4 lg:px-6 py-3.5 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div>
            Copyright © {new Date().getFullYear()}{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">ArJen Plus</span>. All rights reserved.
          </div>
          <div className="flex items-center gap-3">
            <span>Open Digital Identity &amp; Productivity Hub</span>
            <span aria-hidden="true">·</span>
            <span>2FA Authenticator Protected</span>
          </div>
        </footer>
      </div>
    </div>
  );
};

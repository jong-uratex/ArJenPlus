import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('ArJen Plus ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string };
        if (parsed && parsed.error) {
          friendlyMessage = `${parsed.error}${parsed.operationType ? ` (${parsed.operationType})` : ''}`;
        }
      } catch {
        // Use raw message when not JSON
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] dark:bg-[#0d1117] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#161b22] border border-[#dee2e6] dark:border-slate-800 rounded-lg p-6 text-center space-y-4 shadow-sm">
            <div className="flex justify-center">
              <BrandMark className="w-12 h-12" />
            </div>
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                Something went wrong
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 break-words">
                {friendlyMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#0054A6] hover:bg-[#004488] text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload ArJen Plus</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

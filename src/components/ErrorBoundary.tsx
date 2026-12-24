import React from 'react';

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
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090F1D] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-lg border border-slate-300 dark:border-slate-800 bg-white dark:bg-[#11192B] p-6 space-y-4">
            <h1 className="text-lg font-bold text-slate-950 dark:text-slate-100">
              Sync or Storage Error Encountered
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              L.E.O reviewer encountered an unexpected error. Your offline local archive remains
              intact. Reload the page to continue.
            </p>
            <pre className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 p-3 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-40">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[40px] rounded-md bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-white cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

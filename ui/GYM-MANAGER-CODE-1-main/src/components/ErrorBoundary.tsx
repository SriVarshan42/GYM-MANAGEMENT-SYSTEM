import React from 'react';

/** Without this, one render error (like the undefined `plans` in OverviewView)
 *  blanks the whole app with no explanation. */
export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('UI crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-surface">
        <div className="max-w-md bg-surface-container-lowest border border-outline-variant rounded-2xl p-6 text-center shadow">
          <h1 className="text-xl font-bold text-on-surface mb-2">Something went wrong</h1>
          <p className="text-sm text-on-surface-variant mb-4">
            The screen hit an unexpected error. Your data is safe. Reload to continue.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="rounded-lg bg-primary text-on-primary font-bold px-5 py-2"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}

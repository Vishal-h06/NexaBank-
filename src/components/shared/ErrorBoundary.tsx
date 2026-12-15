import React from 'react';
import { STORAGE_KEY } from '../../data/seedData';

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
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  handleReset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem('nexabank_theme_mode');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--nb-bg)] text-[var(--nb-ink)] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-[var(--nb-surface)] border border-[var(--nb-border)] rounded-lg p-6 space-y-4">
            <h1 className="text-lg font-bold text-[var(--nb-brand-text)]">
              NexaBank encountered a display error
            </h1>
            <p className="text-xs text-[var(--nb-muted)] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--nb-primary)] hover:bg-[var(--nb-secondary)] rounded-md"
            >
              Reset Local Demo Storage &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

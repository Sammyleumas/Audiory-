import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Something unexpected happened.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Audiory boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF6F1] dark:bg-[#141210] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#1E1B18] rounded-3xl p-8 text-center shadow-[0_12px_40px_-16px_rgba(30,27,24,0.18)]">
            <h1 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] mb-2">
              Something interrupted playback
            </h1>
            <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mb-6 leading-relaxed">
              We ran into a temporary issue loading this view. Your library and saved progress remain safe.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-3 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Reload Audiory
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

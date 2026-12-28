import React from 'react';
import { RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendly = 'Something went wrong while syncing with your Second Brain.';
    try {
      const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
      if (parsed?.error?.includes('Quota exceeded')) {
        friendly = 'Daily database quota has been reached. It resets at midnight Pacific.';
      } else if (parsed?.error?.includes('permission') || parsed?.error?.includes('PERMISSION_DENIED')) {
        friendly = `Permission denied while running ${parsed.operationType ?? 'a request'} on ${parsed.path ?? 'your records'}. Please make sure your Google account email is verified and try again.`;
      }
    } catch {
      friendly = this.state.message;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#F7F8F9] p-6">
        <div className="max-w-md w-full bg-white border border-[#E3E6EA] rounded-xl p-8">
          <h1 className="text-xl font-semibold text-[#11161A] mb-2">Unable to load view</h1>
          <p className="text-sm text-[#525B63] leading-relaxed mb-6">{friendly}</p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E5641] hover:bg-[#164232] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Reload workspace
          </button>
        </div>
      </div>
    );
  }
}

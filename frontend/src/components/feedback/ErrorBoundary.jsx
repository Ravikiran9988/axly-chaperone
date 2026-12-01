import { Component } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';
import { Button } from '../ui/Button';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
          <div className="max-w-md rounded-panel border border-[var(--status-danger-border)] bg-surface p-6 text-center shadow-floating">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-panel border status-badge-danger">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-base font-semibold text-ink">
              Interface Error Encountered
            </h1>
            <p className="mt-2 text-xs text-ink-secondary">
              {this.state.error?.message || 'An unexpected rendering error occurred.'}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button variant="outline" size="sm" onClick={this.handleReset}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Try Again
              </Button>
              <Button size="sm" onClick={() => window.location.assign('/')}>
                Reload Console
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

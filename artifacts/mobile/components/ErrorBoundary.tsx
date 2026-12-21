import React, { Component, ComponentType, PropsWithChildren } from 'react';
import { AppState, StyleSheet, View, type AppStateStatus } from 'react-native';
import { ErrorFallback, ErrorFallbackProps } from '@/components/ErrorFallback';

export type ErrorBoundaryProps = PropsWithChildren<{
  FallbackComponent?: ComponentType<ErrorFallbackProps>;
  onError?: (error: Error, stackTrace: string) => void;
}>;

type ErrorBoundaryState = { error: Error | null; retrying: boolean };

const MAX_SILENT_RETRIES = 3;

/**
 * This is a special case for using class components. Error boundaries must be class components because React only
 * provides error boundary functionality through lifecycle methods (componentDidCatch and getDerivedStateFromError)
 * which are not available in functional components.
 * https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null, retrying: false };
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private resetRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private appStateSub: { remove: () => void } | null = null;

  static defaultProps: {
    FallbackComponent: ComponentType<ErrorFallbackProps>;
  } = {
    FallbackComponent: ErrorFallback,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error, retrying: true };
  }

  componentDidMount(): void {
    // A transient render error during app start or while the app goes to the
    // background must not stay on screen. Auto-recover when the app is active.
    this.appStateSub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active' && this.state.error) {
        this.clearTimers();
        this.retryCount = 0;
        this.setState({ error: null, retrying: false });
      }
    });
  }

  componentWillUnmount(): void {
    this.clearTimers();
    this.appStateSub?.remove();
    this.appStateSub = null;
  }

  componentDidUpdate(_prevProps: ErrorBoundaryProps, prevState: ErrorBoundaryState): void {
    // After a successful recovery, reset the retry budget once the tree is stable.
    if (prevState.error && !this.state.error) {
      if (this.resetRetryTimer) clearTimeout(this.resetRetryTimer);
      this.resetRetryTimer = setTimeout(() => {
        this.resetRetryTimer = null;
        this.retryCount = 0;
      }, 4000);
    }
  }

  private clearTimers(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.resetRetryTimer) {
      clearTimeout(this.resetRetryTimer);
      this.resetRetryTimer = null;
    }
  }

  componentDidCatch(error: Error, info: { componentStack: string }): void {
    console.error('[Arya ErrorBoundary]', error?.message, info?.componentStack);
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, info.componentStack);
    }

    // Retry the render silently a few times before showing the recovery screen.
    // Race errors during app close/open usually succeed on the next commit.
    if (this.retryCount < MAX_SILENT_RETRIES) {
      this.retryCount += 1;
      const delayMs = 40 * this.retryCount;
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        this.setState({ error: null, retrying: false });
      }, delayMs);
      return;
    }
    // Persistent error: stop retrying and show the recovery screen.
    if (this.state.retrying) {
      this.setState({ retrying: false });
    }
  }

  resetError = (): void => {
    this.clearTimers();
    this.retryCount = 0;
    this.setState({ error: null, retrying: false });
  };

  render() {
    const { FallbackComponent } = this.props;
    if (this.state.error) {
      // While a silent retry is pending, keep the dark root background instead of
      // flashing the "Session Recovering" screen.
      if (this.state.retrying) {
        return <View style={styles.retryBlank} />;
      }
      return FallbackComponent ? (
        <FallbackComponent
          error={this.state.error}
          resetError={this.resetError}
        />
      ) : null;
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  retryBlank: {
    flex: 1,
    backgroundColor: '#0D0018',
  },
});

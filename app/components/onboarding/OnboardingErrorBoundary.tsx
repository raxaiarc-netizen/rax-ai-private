import { Component, type ReactNode } from 'react';

interface Props {
    children: ReactNode;
    fallback?: ReactNode;
}

interface State {
    hasError: boolean;
    error?: Error;
}

/**
 * Error Boundary for Onboarding Flow
 * Prevents the entire app from crashing if a slide fails
 */
export class OnboardingErrorBoundary extends Component<Props, State> {
    constructor(props: Props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: any) {
        console.error('Onboarding error:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }

            return (
                <div className="onboarding-error-fallback">
                    <div className="onboarding-error-content">
                        <div className="onboarding-error-icon">⚠️</div>
                        <h2 className="onboarding-error-title">Something went wrong</h2>
                        <p className="onboarding-error-message">
                            We encountered an issue loading this screen.
                        </p>
                        <button
                            type="button"
                            className="onboarding-error-btn"
                            onClick={() => {
                                window.location.href = '/';
                            }}
                        >
                            Continue to App
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

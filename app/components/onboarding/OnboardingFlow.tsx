import { useState, useCallback, useEffect, useRef } from 'react';
import { WelcomeSlide } from './WelcomeSlide';
import { ComponentDemoSlide } from './ComponentDemoSlide';
import { AuthSlide } from './AuthSlide';
import { OnboardingErrorBoundary } from './OnboardingErrorBoundary';

/**
 * OnboardingFlow — Main container for the onboarding experience
 *
 * Manages:
 * - Slide navigation (current slide state)
 * - Navigation dots (right side)
 * - Skip button
 * - Keyboard navigation (arrow keys, escape)
 * - Persistence (marks onboarding as complete)
 * - Focus management for accessibility
 *
 * Architecture:
 * - Each slide is a self-contained component
 * - Slides receive `isActive` and `onNext` props
 * - CSS class toggling handles transitions (not React unmount)
 * - Error boundaries wrap each slide to prevent crashes
 */

interface OnboardingFlowProps {
    onComplete: () => void;
    totalSlides?: number;
}

const SLIDE_LABELS = [
    'Welcome',
    'AI Power',
    'Get Started',
];

export function OnboardingFlow({ onComplete, totalSlides = 3 }: OnboardingFlowProps) {
    const [currentSlide, setCurrentSlide] = useState(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const dotRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const goToSlide = useCallback((index: number) => {
        if (index >= 0 && index < totalSlides) {
            setCurrentSlide(index);
            // Focus management: focus the corresponding dot
            if (dotRefs.current[index]) {
                dotRefs.current[index]?.focus();
            }
        }
    }, [totalSlides]);

    const nextSlide = useCallback(() => {
        if (currentSlide < totalSlides - 1) {
            setCurrentSlide((prev) => prev + 1);
        } else {
            onComplete();
        }
    }, [currentSlide, totalSlides, onComplete]);

    const prevSlide = useCallback(() => {
        if (currentSlide > 0) {
            setCurrentSlide((prev) => prev - 1);
        }
    }, [currentSlide]);

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Don't capture keyboard if user is typing in an input
            const target = e.target as HTMLElement;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
                return;
            }

            switch (e.key) {
                case 'ArrowRight':
                case 'ArrowDown':
                case 'Enter':
                case ' ':
                    e.preventDefault();
                    nextSlide();
                    break;
                case 'ArrowLeft':
                case 'ArrowUp':
                    e.preventDefault();
                    prevSlide();
                    break;
                case 'Escape':
                    e.preventDefault();
                    onComplete();
                    break;
                // Number keys for direct slide access
                case '1':
                case '2':
                case '3':
                    e.preventDefault();
                    const slideNum = parseInt(e.key) - 1;
                    if (slideNum < totalSlides) {
                        goToSlide(slideNum);
                    }
                    break;
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [nextSlide, prevSlide, onComplete, goToSlide, totalSlides]);

    // Focus management: ensure focus is within onboarding container
    useEffect(() => {
        if (containerRef.current) {
            containerRef.current.focus();
        }
    }, [currentSlide]);

    return (
        <div
            ref={containerRef}
            className="onboarding-container"
            tabIndex={-1}
            role="region"
            aria-label="Onboarding wizard"
        >
            {/* ── Skip Button ── */}
            <button
                className="onboarding-skip"
                onClick={onComplete}
                type="button"
                aria-label="Skip onboarding"
            >
                Skip
            </button>

            {/* ── Navigation Dots ── */}
            <nav className="onboarding-nav" aria-label="Onboarding progress">
                {Array.from({ length: totalSlides }, (_, i) => (
                    <button
                        key={i}
                        ref={(el) => (dotRefs.current[i] = el)}
                        className={`onboarding-nav-dot ${currentSlide === i ? 'active' : ''}`}
                        onClick={() => goToSlide(i)}
                        type="button"
                        aria-label={`Go to slide ${i + 1}: ${SLIDE_LABELS[i] || ''}`}
                        aria-current={currentSlide === i ? 'step' : undefined}
                        title={SLIDE_LABELS[i]}
                    />
                ))}
            </nav>

            {/* ── Slides with Error Boundaries ── */}
            <OnboardingErrorBoundary>
                <WelcomeSlide
                    isActive={currentSlide === 0}
                    onNext={nextSlide}
                />
            </OnboardingErrorBoundary>

            {/* Slide 2: Component Demo */}
            <OnboardingErrorBoundary>
                <ComponentDemoSlide
                    isActive={currentSlide === 1}
                    onNext={nextSlide}
                />
            </OnboardingErrorBoundary>

            {/* Slide 3: Auth (Sign In / Sign Up) */}
            <OnboardingErrorBoundary>
                <AuthSlide
                    isActive={currentSlide === 2}
                    onNext={nextSlide}
                />
            </OnboardingErrorBoundary>

            {/* ── Screen Reader Announcements ── */}
            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
                Slide {currentSlide + 1} of {totalSlides}: {SLIDE_LABELS[currentSlide]}
            </div>
        </div>
    );
}

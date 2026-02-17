import { useEffect, useRef, useMemo, useCallback, useState } from 'react';

/**
 * OnboardingBackground — Shared background for all onboarding slides
 *
 * Features:
 * - Starfield video background (shared across slides)
 * - Aurora glow effects
 * - Floating ambient particles
 * - Floating decorative elements
 * - Edge gradients
 */

interface OnboardingBackgroundProps {
    isActive: boolean;
}

// Performance detection: reduce particles on low-end devices
const getOptimalParticleCount = (): number => {
    // Check for low-end device indicators
    const isLowEnd =
        navigator.hardwareConcurrency !== undefined && navigator.hardwareConcurrency <= 2 ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    return isLowEnd ? 20 : 35;
};

export function OnboardingBackground({ isActive }: OnboardingBackgroundProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [videoLoaded, setVideoLoaded] = useState(false);
    const [videoError, setVideoError] = useState(false);

    // Optimized particle count based on device capability
    const bgParticles = useMemo(() => {
        const count = getOptimalParticleCount();
        return Array.from({ length: count }, (_, i) => ({
            id: i,
            size: Math.random() * 2 + 0.5,
            top: Math.random() * 100,
            left: Math.random() * 100,
            duration: Math.random() * 4 + 3,
            delay: Math.random() * 5,
        }));
    }, []);

    // Play video when active
    useEffect(() => {
        if (isActive && videoRef.current && !videoError) {
            videoRef.current.play().catch((error) => {
                console.warn('Video autoplay blocked or failed:', error);
                // Silently handle - background will show fallback gradient
            });
        } else if (!isActive && videoRef.current) {
            videoRef.current.pause();
        }
    }, [isActive, videoError]);

    const handleVideoLoaded = useCallback(() => {
        setVideoLoaded(true);
    }, []);

    const handleVideoError = useCallback(() => {
        console.warn('Background video failed to load, using fallback');
        setVideoError(true);
    }, []);

    return (
        <>
            {/* ── Starfield Video Background ── */}
            <div className="welcome-video-bg">
                {!videoError ? (
                    <video
                        ref={videoRef}
                        loop
                        muted
                        playsInline
                        preload="auto"
                        className={videoLoaded ? 'loaded' : ''}
                        onCanPlayThrough={handleVideoLoaded}
                        onError={handleVideoError}
                    >
                        <source
                            src="https://framerusercontent.com/assets/1g8IkhtJmlWcC4zEYWKUmeGWzI.mp4"
                            type="video/mp4"
                        />
                    </video>
                ) : (
                    // Fallback gradient if video fails
                    <div className="welcome-video-fallback" />
                )}
            </div>

            {/* ── Aurora Glow ── */}
            <div className="welcome-aurora welcome-aurora--primary" />
            <div className="welcome-aurora welcome-aurora--secondary" />

            {/* ── Particles ── */}
            <div className="welcome-particles">
                {bgParticles.map((p) => (
                    <div
                        key={p.id}
                        className="welcome-particle"
                        style={{
                            width: `${p.size}px`,
                            height: `${p.size}px`,
                            top: `${p.top}%`,
                            left: `${p.left}%`,
                            ['--duration' as string]: `${p.duration}s`,
                            ['--delay' as string]: `${p.delay}s`,
                        }}
                    />
                ))}
            </div>

            {/* ── Floating Elements ── */}
            <div className="welcome-float-elements">
                <div className="welcome-float-element welcome-float-element--1" />
                <div className="welcome-float-element welcome-float-element--2" />
                <div className="welcome-float-element welcome-float-element--3" />
            </div>

            {/* ── Edge Gradients ── */}
            <div className="welcome-top-gradient" />
            <div className="welcome-bottom-gradient" />
        </>
    );
}

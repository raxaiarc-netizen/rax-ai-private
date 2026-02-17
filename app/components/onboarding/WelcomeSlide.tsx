import { useEffect, useRef, useState } from 'react';
import { OnboardingBackground } from './OnboardingBackground';

/**
 * Welcome Slide (Slide 1) — Helixar / Nexgen AI Summit Style
 *
 * Key Effects:
 * 1. Particle assembly logo reveal (Framer-style: particles fly from edges → assemble into logo)
 * 2. Character-by-character blur reveal animation (each letter: blur(8.8px) → blur(0))
 * 3. Rotating circular dots around an arrow CTA button
 * 4. Shine/glow text layers (duplicated text with blur for luminous halo)
 * 5. Info bar with thin separator lines
 * 6. Starfield video background + radial aurora glow + blue edge vignette
 */

// ── Constants ──
const PARTICLE_ANIMATION = {
    DURATION_MS: 2000,
    COUNT: 2000,
    SIZE: 1.5,
    ALPHA: 0.5,
    FADE_START_MS: 3000,  // Starts after all particles assemble (max offset 1000 + duration 2000)
    FADE_DURATION_MS: 300,
    TOTAL_MS: 3300,
    START_DELAY_MS: 1500,
} as const;

const ANIMATION_DELAYS = {
    ELEMENTS_VISIBLE: 300,
    TITLE_FIRST_LINE: 200,
    TITLE_SECOND_LINE: 700,
    STAGGER_PER_CHAR: 35,
} as const;

interface WelcomeSlideProps {
    isActive: boolean;
    onNext: () => void;
}

/* ── Character Blur Reveal Component ── */
interface BlurRevealTextProps {
    text: string;
    className?: string;
    delayMs?: number;
    staggerMs?: number;
    isVisible: boolean;
}

function BlurRevealText({ text, className = '', delayMs = 0, staggerMs = ANIMATION_DELAYS.STAGGER_PER_CHAR, isVisible }: BlurRevealTextProps) {
    // Split text into words, then characters within words
    const words = text.split(' ');

    return (
        <span className={`blur-reveal-text ${className}`} aria-label={text}>
            {words.map((word, wIdx) => {
                // Calculate the character offset for this word
                const charOffset = words.slice(0, wIdx).reduce((acc, w) => acc + w.length + 1, 0);

                return (
                    <span key={wIdx} className="blur-reveal-word">
                        {word.split('').map((char, cIdx) => {
                            const globalIdx = charOffset + cIdx;
                            const charDelay = delayMs + globalIdx * staggerMs;

                            return (
                                <span
                                    key={cIdx}
                                    className={`blur-reveal-char ${isVisible ? 'revealed' : ''}`}
                                    style={{
                                        transitionDelay: `${charDelay}ms`,
                                    }}
                                    aria-hidden="true"
                                >
                                    {char}
                                </span>
                            );
                        })}
                        {/* Space between words */}
                        {wIdx < words.length - 1 && (
                            <span className="blur-reveal-char blur-reveal-space" aria-hidden="true">
                                {'\u00A0'}
                            </span>
                        )}
                    </span>
                );
            })}
        </span>
    );
}

/* ── Rotating Dots Arrow Button ── */
interface RotatingDotsButtonProps {
    onClick: () => void;
    isVisible: boolean;
}

function RotatingDotsButton({ onClick, isVisible }: RotatingDotsButtonProps) {
    return (
        <button
            className={`rotating-dots-btn ${isVisible ? 'visible' : ''}`}
            onClick={onClick}
            type="button"
            aria-label="Get Started"
        >
            {/* Rotating dots ring */}
            <svg
                className="rotating-dots-ring"
                viewBox="0 0 100 100"
                overflow="visible"
            >
                <path
                    id="dots-circle-path"
                    d="M 50 2 A 48 48 0 1 1 49.99 2"
                    fill="none"
                    stroke="none"
                />
                <text>
                    <textPath
                        href="#dots-circle-path"
                        startOffset="0"
                        dominantBaseline="hanging"
                        className="rotating-dots-text"
                    >
                        . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp; . &nbsp;
                    </textPath>
                </text>
            </svg>

            {/* Arrow icon in center */}
            <div className="rotating-dots-arrow">
                <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                >
                    <path
                        d="M7 17L17 7M17 7H7M17 7V17"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </div>
        </button>
    );
}

/* ── Main Welcome Slide ── */
export function WelcomeSlide({ isActive, onNext }: WelcomeSlideProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const logoImgRef = useRef<HTMLImageElement>(null);
    const slideRef = useRef<HTMLDivElement>(null);
    const animFrameRef = useRef<number>(0);
    const particleAnimRanRef = useRef(false);
    const [elementsVisible, setElementsVisible] = useState(false);
    const [logoAnimDone, setLogoAnimDone] = useState(false);

    // Reset and cleanup when slide becomes inactive
    useEffect(() => {
        if (!isActive) {
            // Reset all animation states
            particleAnimRanRef.current = false;
            setElementsVisible(false);
            setLogoAnimDone(false);

            // Cancel any running animations
            if (animFrameRef.current) {
                cancelAnimationFrame(animFrameRef.current);
                animFrameRef.current = 0;
            }

            // Clear canvas
            const canvas = canvasRef.current;
            if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
                canvas.style.opacity = '0';
            }

            // Reset logo opacity
            if (logoImgRef.current) {
                logoImgRef.current.style.opacity = '0';
            }

            return;
        }

        // Show elements after a delay when slide becomes active
        const timer = setTimeout(() => setElementsVisible(true), ANIMATION_DELAYS.ELEMENTS_VISIBLE);
        return () => clearTimeout(timer);
    }, [isActive]);

    /* ── Framer-style Particle Assembly Animation ── */
    useEffect(() => {
        if (!isActive || particleAnimRanRef.current) return;
        particleAnimRanRef.current = true;

        // Delay start until text animations are done
        const startDelay = setTimeout(() => {
            const canvas = canvasRef.current;
            const logoImg = logoImgRef.current;
            const slide = slideRef.current;
            if (!canvas || !logoImg || !slide) return;

            const dpr = window.devicePixelRatio || 1;

            canvas.style.opacity = '1';
            logoImg.style.opacity = '0';

            // Easing function
            const easeInOutQuad = (t: number) =>
                t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

            // Load image for pixel sampling
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.src = '/ai.v2.png';
            img.onload = () => {
                const renderedW = 256;
                const aspectRatio = img.naturalWidth / img.naturalHeight;
                const renderedH = renderedW / aspectRatio;

                // ── FIX: Wait for the DOM <img> to fully load before measuring ──
                // When the DOM image hasn't loaded, height:auto resolves to 0.
                // Flexbox centering then places the 0-height placeholder at a
                // different Y than the final loaded image, causing particles to
                // assemble at the wrong position.
                const waitForLogoReady = () => {
                    if (!logoImg.complete || logoImg.naturalHeight === 0) {
                        // DOM image hasn't loaded yet — poll on next frame
                        animFrameRef.current = requestAnimationFrame(waitForLogoReady);
                        return;
                    }

                    // Double rAF ensures the browser has fully processed layout
                    // after the image load (paint → composite cycle)
                    animFrameRef.current = requestAnimationFrame(() => {
                        animFrameRef.current = requestAnimationFrame(() => {
                            // ── Measure EVERYTHING at the exact same moment ──
                            // Canvas sizing + logo position in one callback eliminates
                            // any timing gap that could cause misalignment.
                            const slideRect = slide.getBoundingClientRect();
                            const w = slideRect.width;
                            const h = slideRect.height;
                            if (w === 0 || h === 0) return;

                            // Size canvas to match current slide dimensions
                            canvas.width = w * dpr;
                            canvas.height = h * dpr;
                            const ctx = canvas.getContext('2d');
                            if (!ctx) return;
                            ctx.scale(dpr, dpr);

                            // Measure logo position relative to the slide
                            const logoRect = logoImg.getBoundingClientRect();
                            const logoOffsetX = logoRect.left - slideRect.left;
                            const logoOffsetY = logoRect.top - slideRect.top;

                            // Sample pixels — use willReadFrequently ONLY here (offscreen canvas)
                            const offscreen = document.createElement('canvas');
                            const sampleW = Math.floor(renderedW * dpr);
                            const sampleH = Math.floor(renderedH * dpr);
                            offscreen.width = sampleW;
                            offscreen.height = sampleH;
                            const offCtx = offscreen.getContext('2d', { willReadFrequently: true });
                            if (!offCtx) return;
                            offCtx.drawImage(img, 0, 0, sampleW, sampleH);
                            const imageData = offCtx.getImageData(0, 0, sampleW, sampleH);

                            // Collect non-transparent pixel positions
                            const pixelTargets: { x: number; y: number; color: string }[] = [];
                            const gap = Math.max(1, Math.ceil(dpr), Math.floor((renderedW * renderedH) / (PARTICLE_ANIMATION.COUNT * 5)));

                            for (let py = 0; py < sampleH; py += gap) {
                                for (let px = 0; px < sampleW; px += gap) {
                                    const idx = (py * sampleW + px) * 4;
                                    if (imageData.data[idx + 3] > 128) {
                                        pixelTargets.push({
                                            x: px / dpr + logoOffsetX,
                                            y: py / dpr + logoOffsetY,
                                            color: `rgb(${imageData.data[idx]},${imageData.data[idx + 1]},${imageData.data[idx + 2]})`,
                                        });
                                    }
                                }
                            }

                            // Shuffle & limit
                            for (let i = pixelTargets.length - 1; i > 0; i--) {
                                const j = Math.floor(Math.random() * (i + 1));
                                [pixelTargets[i], pixelTargets[j]] = [pixelTargets[j], pixelTargets[i]];
                            }

                            // Particle class — defined here so it captures the correct w, h
                            // measured at the same instant as the logo position
                            class Particle {
                                originX: number; originY: number;
                                startX: number; startY: number;
                                x: number; y: number;
                                color: string; size: number;
                                startTimeOffset: number;

                                constructor(ox: number, oy: number, color: string) {
                                    this.originX = ox;
                                    this.originY = oy;
                                    this.color = color;
                                    this.size = PARTICLE_ANIMATION.SIZE;
                                    const edge = Math.floor(Math.random() * 4);
                                    if (edge === 0) {
                                        this.startX = Math.random() * w;
                                        this.startY = -100;
                                    } else if (edge === 1) {
                                        this.startX = w + 100;
                                        this.startY = Math.random() * h;
                                    } else if (edge === 2) {
                                        this.startX = Math.random() * w;
                                        this.startY = h + 100;
                                    } else {
                                        this.startX = -100;
                                        this.startY = Math.random() * h;
                                    }
                                    this.x = this.startX;
                                    this.y = this.startY;
                                    this.startTimeOffset = Math.random() * (PARTICLE_ANIMATION.DURATION_MS * 0.5);
                                }

                                draw(c: CanvasRenderingContext2D) {
                                    c.fillStyle = this.color;
                                    c.fillRect(this.x, this.y, this.size, this.size);
                                }

                                update(elapsed: number) {
                                    if (elapsed <= this.startTimeOffset) return;
                                    const progress = Math.min(1, (elapsed - this.startTimeOffset) / PARTICLE_ANIMATION.DURATION_MS);
                                    const eased = easeInOutQuad(progress);
                                    this.x = this.startX + (this.originX - this.startX) * eased;
                                    this.y = this.startY + (this.originY - this.startY) * eased;
                                }
                            }

                            const assembled = pixelTargets
                                .slice(0, PARTICLE_ANIMATION.COUNT)
                                .map(t => new Particle(t.x, t.y, t.color));

                            const len = assembled.length;
                            let startTime: number | null = null;

                            const animate = (timestamp: number) => {
                                if (!startTime) startTime = timestamp;
                                const elapsed = timestamp - startTime;

                                ctx.clearRect(0, 0, w, h);

                                // Set opacity once via globalAlpha (much faster than per-particle rgba)
                                ctx.globalAlpha = PARTICLE_ANIMATION.ALPHA;
                                for (let i = 0; i < len; i++) {
                                    assembled[i].update(elapsed);
                                    assembled[i].draw(ctx);
                                }
                                ctx.globalAlpha = 1;

                                // Crossfade: only starts AFTER all particles have assembled
                                if (elapsed > PARTICLE_ANIMATION.FADE_START_MS) {
                                    const fadeProgress = Math.min(1, (elapsed - PARTICLE_ANIMATION.FADE_START_MS) / PARTICLE_ANIMATION.FADE_DURATION_MS);
                                    canvas.style.opacity = `${1 - fadeProgress}`;
                                    logoImg.style.opacity = `${fadeProgress}`;
                                }

                                if (elapsed >= PARTICLE_ANIMATION.TOTAL_MS) {
                                    logoImg.style.opacity = '1';
                                    canvas.style.opacity = '0';
                                    ctx.clearRect(0, 0, w, h);
                                    setLogoAnimDone(true);
                                    return;
                                }

                                animFrameRef.current = requestAnimationFrame(animate);
                            };

                            animFrameRef.current = requestAnimationFrame(animate);
                        });
                    });
                };

                waitForLogoReady();
            };

            img.onerror = () => {
                console.error('Failed to load logo image for particle animation');
                // Fallback: just show the logo without animation
                logoImg.style.opacity = '1';
                canvas.style.opacity = '0';
                setLogoAnimDone(true);
            };
        }, PARTICLE_ANIMATION.START_DELAY_MS);

        return () => {
            clearTimeout(startDelay);
            if (animFrameRef.current) {
                cancelAnimationFrame(animFrameRef.current);
            }
        };
    }, [isActive]);

    return (
        <div ref={slideRef} className={`onboarding-slide ${isActive ? 'active' : ''}`}>
            {/* ── Full-Viewport Particle Assembly Canvas ── */}
            <canvas
                ref={canvasRef}
                className="particle-canvas-fullscreen"
                style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    zIndex: 5,
                    pointerEvents: 'none',
                    opacity: 0,
                }}
            />

            {/* ── Shared Background ── */}
            <OnboardingBackground isActive={isActive} />

            {/* ── Main Content ── */}
            <div className="welcome-content">
                {/* Logo — particles fly here from the full-screen canvas */}
                <div className="welcome-logo-container">
                    <div className="welcome-logo-glow" style={{ opacity: logoAnimDone ? 1 : 0, transition: 'opacity 0.8s ease' }} />
                    <img
                        ref={logoImgRef}
                        src="/ai.v2.png"
                        alt="Rax AI"
                        className="welcome-logo"
                        style={{
                            width: '256px',
                            height: 'auto',
                            opacity: 0,
                            transform: 'scale(1)',
                            transition: 'none',
                            filter: 'drop-shadow(0 0 40px rgba(17, 114, 250, 0.25)) drop-shadow(0 0 80px rgba(17, 114, 250, 0.1))',
                        }}
                        draggable={false}
                    />
                </div>

                {/* Title with character blur reveal */}
                <div className="welcome-title-block">
                    <h1 className="welcome-title">
                        <BlurRevealText
                            text="Your AI-Powered"
                            isVisible={elementsVisible}
                            delayMs={ANIMATION_DELAYS.TITLE_FIRST_LINE}
                        />
                        <br />
                        <span className="welcome-title-accent-wrap">
                            <BlurRevealText
                                text="Development Studio"
                                className="welcome-title-accent"
                                isVisible={elementsVisible}
                                delayMs={ANIMATION_DELAYS.TITLE_SECOND_LINE}
                            />
                        </span>
                    </h1>

                    {/* Glow/Shine layer (duplicate behind with blur for halo) */}
                    <div className="welcome-title-glow" aria-hidden="true">
                        <span className="welcome-title-glow-text">
                            Your AI-Powered
                            <br />
                            Development Studio
                        </span>
                    </div>
                </div>

                {/* Subtitle */}
                <p className={`welcome-subtitle ${logoAnimDone ? 'visible' : ''}`}>
                    Describe what you want to build, and watch it come to life —
                    code, preview, and deploy, all in one place.
                </p>

                {/* Info Bar with separators */}
                <div className={`welcome-info-bar ${logoAnimDone ? 'visible' : ''}`}>
                    <span className="welcome-info-item">
                        <span className="welcome-info-dot" />
                        Desktop App
                    </span>
                    <span className="welcome-info-separator" />
                    <span className="welcome-info-item">20+ AI Models</span>
                    <span className="welcome-info-separator" />
                    <span className="welcome-info-item">One-Click Deploy</span>

                    {/* Rotating Dots Arrow Button */}
                    <RotatingDotsButton onClick={onNext} isVisible={logoAnimDone} />
                </div>
            </div>

        </div>
    );
}

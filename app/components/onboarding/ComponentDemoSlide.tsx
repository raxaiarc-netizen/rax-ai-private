import { useState, useEffect, useRef, useCallback } from 'react';
import { MousePointer2, Search, Sparkles, MessageSquare, Loader2, CheckCircle2 } from 'lucide-react';
import { OnboardingBackground } from './OnboardingBackground';

/**
 * Component Demo Slide (Slide 2) — Interactive AI Component Replacement
 *
 * Flow:
 * 1. idle        → "Click the Inspect button"
 * 2. inspecting  → "Hover over the button on the page"
 * 3. hovering    → CTA button highlighted, "Click to select it"
 * 4. selected    → CTA selected, right panel slides in with 3 styles
 * 5. choosing    → User picked a style, chat box appears
 * 6. prompting   → Chat auto-types the replacement prompt
 * 7. sending     → Brief loading state
 * 8. done        → Button swapped, success + continue
 */

// ── Constants ──
const BUTTON_STYLES = [
    {
        id: 'neon',
        label: 'Neon Glow',
        buttonText: 'Get Started',
    },
    {
        id: 'status',
        label: 'Status Pill',
        buttonText: 'Available For Work',
    },
    {
        id: 'gradient',
        label: 'Gradient Border',
        buttonText: 'Get Started',
    },
] as const;

const PROMPT_TEXT = 'Replace the selected button with this component';
const TYPING_SPEED_MS = 45;
const TYPING_PAUSE_BEFORE_SEND_MS = 800;
const SENDING_DURATION_MS = 1200;
const STYLE_CHOOSE_DELAY_MS = 600;
const DONE_EXPAND_DELAY_MS = 800;

type ButtonStyleId = (typeof BUTTON_STYLES)[number]['id'];

type DemoStep =
    | 'idle'
    | 'inspecting'
    | 'hovering'
    | 'selected'
    | 'choosing'
    | 'prompting'
    | 'sending'
    | 'done'
    | 'completed';

interface ComponentDemoSlideProps {
    isActive: boolean;
    onNext: () => void;
}

export function ComponentDemoSlide({ isActive, onNext }: ComponentDemoSlideProps) {
    const [step, setStep] = useState<DemoStep>('idle');
    const [chosenStyle, setChosenStyle] = useState<ButtonStyleId | null>(null);
    const [typedText, setTypedText] = useState('');
    const [hoveredElement, setHoveredElement] = useState<string | null>(null);
    const typingRef = useRef<NodeJS.Timeout | null>(null);
    const sendingRef = useRef<NodeJS.Timeout | null>(null);

    // Reset state when slide becomes inactive
    useEffect(() => {
        if (!isActive) {
            setStep('idle');
            setChosenStyle(null);
            setTypedText('');
            setHoveredElement(null);
            if (typingRef.current) {
                clearInterval(typingRef.current);
                typingRef.current = null;
            }
            if (sendingRef.current) {
                clearTimeout(sendingRef.current);
                sendingRef.current = null;
            }
        }
    }, [isActive]);

    // Auto-typing effect
    useEffect(() => {
        if (step !== 'prompting') return;

        let charIndex = 0;
        setTypedText('');

        typingRef.current = setInterval(() => {
            charIndex++;
            setTypedText(PROMPT_TEXT.slice(0, charIndex));

            if (charIndex >= PROMPT_TEXT.length) {
                if (typingRef.current) clearInterval(typingRef.current);
                // Auto-send after a brief pause
                sendingRef.current = setTimeout(() => {
                    setStep('sending');
                }, TYPING_PAUSE_BEFORE_SEND_MS);
            }
        }, TYPING_SPEED_MS);

        return () => {
            if (typingRef.current) clearInterval(typingRef.current);
            if (sendingRef.current) clearTimeout(sendingRef.current);
        };
    }, [step]);

    // Sending → Done transition (separate effect to avoid cleanup conflicts)
    useEffect(() => {
        if (step !== 'sending') return;

        const timer = setTimeout(() => {
            setStep('done');
        }, SENDING_DURATION_MS);

        return () => clearTimeout(timer);
    }, [step]);

    // Done → Completed: expand mockup back after a brief moment
    useEffect(() => {
        if (step !== 'done') return;

        const timer = setTimeout(() => {
            setStep('completed');
        }, DONE_EXPAND_DELAY_MS);

        return () => clearTimeout(timer);
    }, [step]);

    const handleInspectClick = useCallback(() => {
        if (step === 'idle') {
            setStep('inspecting');
        } else if (step === 'inspecting' || step === 'hovering') {
            setStep('idle');
            setHoveredElement(null);
        }
    }, [step]);

    const handleMockupHover = useCallback(
        (elementId: string | null) => {
            if (step !== 'inspecting' && step !== 'hovering') return;
            setHoveredElement(elementId);
            if (elementId === 'cta-button') {
                setStep('hovering');
            } else if (step === 'hovering') {
                setStep('inspecting');
            }
        },
        [step],
    );

    const handleCtaClick = useCallback(() => {
        if (step === 'hovering') {
            setStep('selected');
        }
    }, [step]);

    const handleStyleSelect = useCallback(
        (styleId: ButtonStyleId) => {
            if (step !== 'selected') return;
            setChosenStyle(styleId);
            setStep('choosing');
            // Brief delay then start typing
            setTimeout(() => {
                setStep('prompting');
            }, STYLE_CHOOSE_DELAY_MS);
        },
        [step],
    );

    const isInspecting = step === 'inspecting' || step === 'hovering';

    // Determine what the CTA button should look like
    const renderCtaButton = () => {
        if ((step === 'done' || step === 'completed') && chosenStyle) {
            return <ReplacedButton styleId={chosenStyle} />;
        }

        if (step === 'sending') {
            return (
                <div className="demo-cta-loading">
                    <div className="demo-cta-spinner" />
                </div>
            );
        }

        const isHighlighted = hoveredElement === 'cta-button' && isInspecting;
        const isSelected = step === 'selected' || step === 'choosing' || step === 'prompting';

        return (
            <button
                type="button"
                className={`demo-hero-cta ${isHighlighted ? 'highlighted' : ''} ${isSelected ? 'selected' : ''} ${isInspecting && !isHighlighted ? 'guide-pulse' : ''}`}
                onMouseEnter={() => handleMockupHover('cta-button')}
                onMouseLeave={() => handleMockupHover(null)}
                onClick={handleCtaClick}
                style={{ cursor: isInspecting ? 'crosshair' : 'default' }}
            >
                <span>Get Started</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <path
                        d="M7 17L17 7M17 7H7M17 7V17"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                </svg>
            </button>
        );
    };

    // Tooltip text/icon for each step
    const getTooltipContent = () => {
        switch (step) {
            case 'idle':
                return (
                    <>
                        <MousePointer2 size={18} />
                        <span>Click the Inspect button to start</span>
                    </>
                );
            case 'inspecting':
                return (
                    <>
                        <Search size={18} />
                        <span>Hover over the button on the page</span>
                    </>
                );
            case 'hovering':
                return (
                    <>
                        <MousePointer2 size={18} />
                        <span>Click to select it</span>
                    </>
                );
            case 'selected':
                return (
                    <>
                        <Sparkles size={18} />
                        <span>Choose a replacement style</span>
                    </>
                );
            case 'choosing':
            case 'prompting':
                return (
                    <>
                        <MessageSquare size={18} />
                        <span>Sending to AI...</span>
                    </>
                );
            case 'sending':
                return (
                    <>
                        <Loader2 size={18} className="animate-spin" />
                        <span>Applying changes...</span>
                    </>
                );
            case 'done':
            case 'completed':
                return (
                    <>
                        <CheckCircle2 size={18} />
                        <span>Component replaced!</span>
                    </>
                );
            default:
                return null;
        }
    };

    return (
        <div className={`onboarding-slide ${isActive ? 'active' : ''}`}>
            {/* ── Shared Background ── */}
            <OnboardingBackground isActive={isActive} />

            {/* ── Main Content ── */}
            <div className="demo-slide-content">
                {/* Title / Instruction */}
                <div className="demo-header-block">
                    <h2 className={`demo-slide-title ${isActive ? 'visible' : ''}`}>
                        {getTooltipContent()}
                    </h2>

                </div>

                {/* Centered mockup + panel area */}
                <div className={`demo-layout ${step === 'selected' || step === 'choosing' || step === 'prompting' || step === 'sending' || step === 'done' ? 'panel-open' : ''}`}>
                    {/* ── Left: Browser Mockup ── */}
                    <div className="demo-mockup-wrapper">

                        <div className="demo-mockup">
                            {/* Browser Chrome */}
                            <div className="demo-browser-chrome">
                                <div className="demo-traffic-lights">
                                    <span className="demo-dot demo-dot--red" />
                                    <span className="demo-dot demo-dot--yellow" />
                                    <span className="demo-dot demo-dot--green" />
                                </div>
                                <div className="demo-url-bar">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ opacity: 0.5, flexShrink: 0 }}>
                                        <path
                                            d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zM9 6c0-1.66 1.34-3 3-3s3 1.34 3 3v2H9V6z"
                                            fill="currentColor"
                                        />
                                    </svg>
                                    <span>yourwebsite.com</span>
                                </div>

                                {/* Inspect Button — inside browser chrome */}
                                <button
                                    type="button"
                                    className={`demo-inspect-btn ${isInspecting ? 'active' : ''} ${step === 'idle' ? 'attention' : ''}`}
                                    onClick={handleInspectClick}
                                    aria-label="Toggle inspect mode"
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                                        <path
                                            d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z"
                                            fill="currentColor"
                                        />
                                    </svg>
                                    <span>Inspect</span>
                                </button>
                            </div>

                            {/* Mockup Content: RAX AI Hero */}
                            <div
                                className={`demo-hero-content ${isInspecting ? 'inspecting' : ''}`}
                            >
                                {/* Video background sphere effect */}
                                <div className="demo-hero-video-bg">
                                    <video
                                        src="https://framerusercontent.com/assets/aMPvRVYHFQxBoB0v2qyJln83jI.mp4"
                                        loop
                                        muted
                                        playsInline
                                        autoPlay
                                    />
                                </div>
                                <div className="demo-hero-overlay" />

                                {/* Badge */}
                                <div
                                    className={`demo-hero-badge ${hoveredElement === 'badge' && isInspecting ? 'highlighted' : ''}`}
                                    onMouseEnter={() => handleMockupHover('badge')}
                                    onMouseLeave={() => handleMockupHover(null)}
                                >
                                    <svg width="12" height="12" viewBox="0 0 256 256" fill="rgba(0,0,0,0.4)">
                                        <path d="M208,144a15.78,15.78,0,0,1-10.42,14.94L146,178l-19,51.62a15.92,15.92,0,0,1-29.88,0L78,178l-51.62-19a15.92,15.92,0,0,1,0-29.88L78,110l19-51.62a15.92,15.92,0,0,1,29.88,0L146,110l51.62,19A15.78,15.78,0,0,1,208,144ZM152,48h16V64a8,8,0,0,0,16,0V48h16a8,8,0,0,0,0-16H184V16a8,8,0,0,0-16,0V32H152a8,8,0,0,0,0,16Zm88,32h-8V72a8,8,0,0,0-16,0v8h-8a8,8,0,0,0,0,16h8v8a8,8,0,0,0,16,0V96h8a8,8,0,0,0,0-16Z" />
                                    </svg>
                                    <span>AI AUTOMATION FOR BUSINESSES</span>
                                </div>

                                {/* Logo + Title Row */}
                                <div
                                    className={`demo-hero-title-row ${hoveredElement === 'title' && isInspecting ? 'highlighted' : ''}`}
                                    onMouseEnter={() => handleMockupHover('title')}
                                    onMouseLeave={() => handleMockupHover(null)}
                                >
                                    <div className="demo-hero-logo-chip">
                                        <div className="demo-hero-logo-inner">
                                            <img src="/favicon.png" alt="RAX AI" width="34" height="34" />
                                        </div>
                                    </div>
                                    <h2 className="demo-hero-title">
                                        <span className="demo-hero-title-gradient">RAX AI</span>
                                    </h2>
                                </div>

                                {/* Subtitle */}
                                <p
                                    className={`demo-hero-subtitle ${hoveredElement === 'subtitle' && isInspecting ? 'highlighted' : ''}`}
                                    onMouseEnter={() => handleMockupHover('subtitle')}
                                    onMouseLeave={() => handleMockupHover(null)}
                                >
                                    Bring your ideas to life in seconds through simple conversations.
                                </p>

                                {/* CTA Buttons */}
                                <div className="demo-hero-cta-row">
                                    {renderCtaButton()}
                                    <button
                                        type="button"
                                        className={`demo-hero-cta-secondary ${hoveredElement === 'secondary-btn' && isInspecting ? 'highlighted' : ''}`}
                                        onMouseEnter={() => handleMockupHover('secondary-btn')}
                                        onMouseLeave={() => handleMockupHover(null)}
                                        style={{ cursor: isInspecting ? 'crosshair' : 'default' }}
                                    >
                                        See Our Services
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* ── Right: Style Options Panel ── */}
                    <div
                        className={`demo-options-panel ${step === 'selected' || step === 'choosing' || step === 'prompting' || step === 'sending' || step === 'done' ? 'visible' : ''}`}
                    >
                        <div className="demo-options-header">
                            <span className="demo-options-label">Replace with</span>
                        </div>
                        <div className="demo-options-list">
                            {BUTTON_STYLES.map((style) => (
                                <button
                                    key={style.id}
                                    type="button"
                                    className={`demo-option-card ${chosenStyle === style.id ? 'selected' : ''}`}
                                    onClick={() => handleStyleSelect(style.id)}
                                    disabled={step !== 'selected'}
                                >
                                    <div className="demo-option-preview">
                                        <ButtonStylePreview styleId={style.id} text={style.buttonText} />
                                    </div>
                                    <span className="demo-option-label">{style.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── Bottom: Chat Box + Continue ── */}
                <div className={`demo-bottom-bar ${step === 'choosing' || step === 'prompting' || step === 'sending' || step === 'done' || step === 'completed' ? 'visible' : ''}`}>
                    <div className="demo-chat">
                        <div className="demo-chat-inner">
                            <div className="demo-chat-avatar">
                                <img src="/favicon.png" alt="AI" width="20" height="20" />
                            </div>
                            <div className="demo-chat-input">
                                <span className="demo-chat-text">
                                    {typedText}
                                    {step === 'prompting' && <span className="demo-chat-cursor" />}
                                </span>
                            </div>
                            <button
                                type="button"
                                className={`demo-chat-send ${typedText.length === PROMPT_TEXT.length && step === 'prompting' ? 'ready' : ''}`}
                                disabled
                            >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                    <path d="M22 2L11 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                    <path d="M22 2L15 22L11 13L2 9L22 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                        </div>
                    </div>

                    {/* Continue button — inline beside chat */}
                    {(step === 'done' || step === 'completed') && (
                        <button type="button" className="demo-continue-btn" onClick={onNext}>
                            Continue
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                                <path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

/* ── Button Style Previews ── */

function ButtonStylePreview({ styleId, text }: { styleId: ButtonStyleId; text: string }) {
    switch (styleId) {
        case 'neon':
            return (
                <div className="demo-btn-neon">
                    <span className="demo-btn-neon-glow-top" />
                    <span>{text}</span>
                    <span className="demo-btn-neon-glow-bottom" />
                </div>
            );
        case 'status':
            return (
                <div className="demo-btn-status" style={{ fontSize: '13px', padding: '10px 24px', gap: '9px' }}>
                    <span className="demo-btn-status-glow" />
                    <span className="demo-btn-status-stroke" />
                    <span className="demo-btn-status-fill" />
                    <span className="demo-btn-status-dot-wrap" style={{ width: '9px', height: '9px' }}>
                        <span className="demo-btn-status-dot-outer" style={{ height: '12px', top: '-1.5px', left: '-1.5px', right: '-1.5px' }} />
                        <span className="demo-btn-status-dot" style={{ width: '6px', height: '6px' }} />
                    </span>
                    <span className="demo-btn-status-text">{text}</span>
                </div>
            );
        case 'gradient':
            return (
                <div className="demo-btn-gradient-wrap">
                    <div className="demo-btn-gradient-border" />
                    <div className="demo-btn-gradient-inner">
                        <span>{text}</span>
                    </div>
                </div>
            );
        default:
            return null;
    }
}

/* ── Replaced Button (shown after swap) ── */

function ReplacedButton({ styleId }: { styleId: ButtonStyleId }) {
    switch (styleId) {
        case 'neon':
            return (
                <div className="demo-replaced demo-btn-neon" style={{ fontSize: '13px', padding: '10px 22px' }}>
                    <span className="demo-btn-neon-glow-top" />
                    <span>Get Started</span>
                    <span className="demo-btn-neon-glow-bottom" />
                </div>
            );
        case 'status':
            return (
                <div className="demo-replaced demo-btn-status" style={{ fontSize: '13px', padding: '10px 22px', gap: '10px' }}>
                    <span className="demo-btn-status-glow" />
                    <span className="demo-btn-status-stroke" />
                    <span className="demo-btn-status-fill" />
                    <span className="demo-btn-status-dot-wrap" style={{ width: '10px', height: '10px' }}>
                        <span className="demo-btn-status-dot-outer" style={{ height: '14px', top: '-2px', left: '-2px', right: '-2px' }} />
                        <span className="demo-btn-status-dot" style={{ width: '7px', height: '7px' }} />
                    </span>
                    <span className="demo-btn-status-text">Get Started</span>
                </div>
            );
        case 'gradient':
            return (
                <div className="demo-replaced demo-btn-gradient-wrap" style={{ fontSize: '13px' }}>
                    <div className="demo-btn-gradient-border" />
                    <div className="demo-btn-gradient-inner" style={{ padding: '10px 22px' }}>
                        <span>Get Started</span>
                    </div>
                </div>
            );
        default:
            return null;
    }
}

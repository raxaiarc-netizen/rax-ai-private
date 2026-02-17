import { type MetaFunction } from '@remix-run/cloudflare';
import { useNavigate } from '@remix-run/react';
import { useCallback } from 'react';
import { OnboardingFlow } from '~/components/onboarding/OnboardingFlow';

export const meta: MetaFunction = () => {
    return [
        { title: 'Welcome to Rax — AI Development Studio' },
        { name: 'description', content: 'Get started with Rax — your AI-powered development studio for building full-stack web apps.' },
    ];
};

export default function WelcomePage() {
    const navigate = useNavigate();

    const handleComplete = useCallback(() => {
        // Mark onboarding as completed
        try {
            localStorage.setItem('rax_onboarding_completed', 'true');
        } catch {
            // localStorage not available
        }

        // Navigate to the main app
        navigate('/');
    }, [navigate]);

    return <OnboardingFlow onComplete={handleComplete} />;
}

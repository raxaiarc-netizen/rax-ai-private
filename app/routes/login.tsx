import { type MetaFunction } from '@remix-run/cloudflare';
import { LoginForm } from '~/components/auth/LoginForm';
import { WaveThreadsBackground } from '~/components/auth/WaveThreadsBackground';
import { useEffect, useState, useRef } from 'react';
import { isElectronApp, startElectronAuthFlow } from '~/lib/utils/electron';

export const meta: MetaFunction = () => {
  return [
    { title: 'Login - Rax' },
    { name: 'description', content: 'Login to your Rax account' }
  ];
};

export default function LoginPage() {
  const [electronStatus, setElectronStatus] = useState<string>('Opening browser...');
  const authCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    // In Electron, start the full auth flow with token exchange
    if (isElectronApp()) {
      const { cleanup } = startElectronAuthFlow({
        provider: 'login',
        onStatusChange: (status, message) => {
          switch (status) {
            case 'opening':
              setElectronStatus('Opening browser...');
              break;
            case 'polling':
              setElectronStatus('Waiting for sign-in...');
              break;
            case 'success':
              setElectronStatus('Signed in! Redirecting...');
              // Navigate to home after successful auth
              setTimeout(() => { window.location.href = '/'; }, 500);
              break;
            case 'timeout':
              setElectronStatus('Sign-in timed out. Please try again.');
              break;
            case 'error':
              setElectronStatus(message || 'Sign-in failed. Please try again.');
              break;
          }
        },
      });
      authCleanupRef.current = cleanup;
    }

    return () => {
      if (authCleanupRef.current) {
        authCleanupRef.current();
      }
    };
  }, []);

  // In Electron, show status while the auth flow runs
  if (typeof window !== 'undefined' && isElectronApp()) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center relative bg-black">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-white mb-2">{electronStatus}</h2>
          <p className="text-gray-400">Sign in on rax-ai.com in your default browser</p>
          {(electronStatus.includes('timed out') || electronStatus.includes('failed')) && (
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 bg-white text-black rounded-lg font-medium hover:bg-gray-200 transition-colors"
            >
              Try Again
            </button>
          )}
          <button
            onClick={() => { window.history.back(); }}
            className="mt-4 ml-2 px-4 py-2 bg-transparent text-gray-400 border border-gray-700 rounded-lg font-medium hover:text-white hover:border-gray-500 transition-colors"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center relative bg-black">
      <WaveThreadsBackground />
      <div className="relative z-10 w-full max-w-md px-4">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold text-white mb-2">Welcome Back</h1>
          <p className="text-gray-400">Sign in to continue to Rax</p>
        </div>
        <LoginForm />
      </div>
    </div>
  );
}

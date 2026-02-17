import { type MetaFunction } from '@remix-run/cloudflare';
import { useState } from 'react';
import { Link } from '@remix-run/react';
import { WaveThreadsBackground } from '~/components/auth/WaveThreadsBackground';

export const meta: MetaFunction = () => {
  return [
    { title: 'Forgot Password - Rax' },
    { name: 'description', content: 'Reset your Rax password' },
  ];
};

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setIsLoading(true);

    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage({
          type: 'success',
          text: 'If an account exists with this email, you will receive a password reset link shortly.',
        });
        setEmail('');
      } else {
        setMessage({
          type: 'error',
          text: data.error || 'Failed to send reset email',
        });
      }
    } catch (error) {
      setMessage({
        type: 'error',
        text: 'An error occurred. Please try again.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center relative bg-black">
      <WaveThreadsBackground />
      <div className="relative z-10 w-full max-w-md px-4">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold text-white mb-2">Forgot Password</h1>
          <p className="text-gray-400">Enter your email to receive a password reset link</p>
        </div>

        <div className="w-full py-8 px-8 box-border flex flex-col items-center overflow-hidden bg-[#1a1a1a]/95 backdrop-blur-xl rounded-2xl border border-white/10">
          <form onSubmit={handleSubmit} className="w-full space-y-4">
            {message && (
              <div
                className={`p-3 rounded-lg text-sm ${
                  message.type === 'success'
                    ? 'bg-green-500/20 text-green-300 border border-green-500/50'
                    : 'bg-red-500/20 text-red-300 border border-red-500/50'
                }`}
              >
                {message.text}
              </div>
            )}

            <div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email: *****@example.com"
                required
                className="w-full bg-transparent text-white/95 placeholder:text-white/60 box-border text-sm leading-[22px] rounded-lg transition-all outline-none px-4 py-2.5 h-[38px] border border-white/16 focus:border-white/40"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full inline-flex items-center justify-center whitespace-nowrap rounded-lg transition-all h-10 px-6 gap-2 text-sm font-medium bg-white text-black hover:bg-white/80 active:bg-white/80 disabled:bg-white/40 disabled:text-black/40"
            >
              {isLoading ? 'Sending...' : 'Send Reset Link'}
            </button>

            <div className="text-center text-white/60 text-sm pt-2">
              <Link to="/login" className="text-white/95 hover:text-white/60 transition-colors underline">
                Back to Login
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

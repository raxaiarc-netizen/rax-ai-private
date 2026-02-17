/**
 * Payment Dialog Component
 * Shows confirmation before redirecting to Whop checkout
 * 
 * NEW: Creates a checkout session first to ensure credits go to the right user
 * even if emails don't match between RAX.AI and Whop accounts
 */

import { useEffect, useState } from 'react';
import { isElectronApp, navigateForPayment } from '~/lib/utils/electron';

interface PaymentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  planId: string;
  userId: string;
  onSuccess?: () => void;
}

export function PaymentDialog({ isOpen, onClose, planId, userId }: PaymentDialogProps) {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;

    async function initiateCheckout() {
      try {
        // Step 1: Create checkout session on our server
        // This links the logged-in user to this checkout attempt
        const sessionResponse = await fetch('/api/checkout/create-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan_id: planId }),
          credentials: 'include'
        });

        if (!sessionResponse.ok) {
          const errorData = await sessionResponse.json();
          throw new Error(errorData.error || 'Failed to create checkout session');
        }

        const { session_id } = await sessionResponse.json();

        if (cancelled) return; // User closed dialog

        // Step 2: Redirect to Whop checkout with session ID in return URL
        const checkoutUrl = new URL(`https://whop.com/checkout/${planId}`);

        // Include session_id in return URL so we can track completion
        checkoutUrl.searchParams.set('return_url', `${window.location.origin}/pricing?success=true&session=${session_id}`);
        checkoutUrl.searchParams.set('cancel_url', `${window.location.origin}/pricing?cancelled=true`);

        // Redirect to Whop checkout
        navigateForPayment(checkoutUrl.toString());
      } catch (err: any) {
        console.error('[PaymentDialog] Error:', err);
        setError(err.message || 'Failed to initiate checkout');
      }
    }

    initiateCheckout();

    return () => {
      cancelled = true;
    };
  }, [isOpen, planId, userId]);

  if (!isOpen) return null;

  // Show error message if session creation failed
  if (error) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-4 animate-in fade-in duration-300">
        <div className="bg-[#1c1c1e] rounded-3xl shadow-2xl p-8 max-w-sm w-full text-center border border-white/10 animate-in zoom-in-95 duration-300">
          <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-5 text-red-500">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-white mb-2 tracking-tight">
            Checkout Failed
          </h2>
          <p className="text-[#86868b] mb-8 text-sm leading-relaxed">
            {error}
          </p>
          <button
            onClick={onClose}
            className="w-full py-3.5 bg-white hover:bg-neutral-200 text-black font-medium rounded-full transition-colors text-sm"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // Show loading indicator while creating session and redirecting
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-4 animate-in fade-in duration-300">
      <div className="bg-[#1c1c1e] rounded-3xl shadow-2xl p-10 max-w-sm w-full text-center border border-white/10 animate-in zoom-in-95 duration-300">
        <div className="w-12 h-12 rounded-full bg-[#0071e3]/10 flex items-center justify-center mx-auto mb-6">
          <svg className="animate-spin w-6 h-6 text-[#0071e3]" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        </div>
        <h2 className="text-xl font-semibold text-white mb-2 tracking-tight">
          Preparing Checkout
        </h2>
        <p className="text-[#86868b] mb-8 text-sm font-light">
          Please wait while we redirect you...
        </p>
        <button
          onClick={onClose}
          className="text-sm text-[#86868b] hover:text-white transition-colors font-medium"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

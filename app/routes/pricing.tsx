import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { useLoaderData } from '@remix-run/react';
import { useState } from 'react';
import type { MetaFunction } from '@remix-run/cloudflare';
import { ClientOnly } from 'remix-utils/client-only';
import { Button } from '~/components/ui/Button';
import { PRICING_PLANS, isCurrentPlan } from '~/lib/pricing/plans';
import { PaymentDialog } from '~/components/payment/PaymentDialog';
import { useAuth } from '~/lib/hooks/useAuth';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { getAuthenticatedUser } from '~/lib/supabase/auth';
import { Header } from '~/components/header/Header';
import { navigateForAuth } from '~/lib/utils/electron';

export const meta: MetaFunction = () => {
  return [
    { title: 'Pricing - RAX.AI' },
    { name: 'description', content: 'Choose the perfect plan for your needs.' }
  ];
};

export async function loader({ request, context }: LoaderFunctionArgs) {
  const env = context.cloudflare.env as any;
  const { supabase, headers } = createSupabaseServerClient(request, env);

  const authData = await getAuthenticatedUser(supabase);

  if (!authData) {
    return json({ user: null }, { headers: Object.fromEntries(headers) });
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('subscription_tier')
    .eq('id', authData.user.id)
    .single();

  return json({
    user: {
      ...authData.user,
      subscription_tier: profile?.subscription_tier || 'free'
    }
  }, { headers: Object.fromEntries(headers) });
}

export default function PricingPage() {
  const { user: loaderUser } = useLoaderData<typeof loader>();
  const { user: authUser } = useAuth();

  const user = authUser && loaderUser && authUser.id === loaderUser.id ? loaderUser : authUser;
  const subscriptionTier = (user as any)?.subscription_tier || 'free';

  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);

  const handleBuyCredits = (whopPlanId?: string) => {
    if (!whopPlanId) return;

    if (!user) {
      navigateForAuth('/login');
      return;
    }

    setSelectedPlanId(whopPlanId);
    setShowPaymentDialog(true);
  };

  const handlePaymentSuccess = () => {
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-black text-white font-sans selection:bg-blue-500/30 pb-32">
      {/* Background Ambience */}
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_0%,#1a1a1a_0%,#000000_100%)] pointer-events-none" />

      {/* Header */}
      <Header />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-16" style={{ paddingTop: 'calc(var(--header-height) + 4rem)' }}>
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-24">
          <h1 className="text-5xl md:text-7xl font-semibold tracking-tight mb-8">
            <span className="bg-gradient-to-b from-white to-white/70 bg-clip-text text-transparent">
              Pro-grade AI.
            </span>
            <br />
            <span className="bg-gradient-to-b from-white/90 to-white/50 bg-clip-text text-transparent">
              Simple pricing.
            </span>
          </h1>
          <p className="text-xl text-[#86868b] leading-relaxed max-w-2xl mx-auto font-light tracking-wide">
            Supercharge your workflow with advanced AI models. <br className="hidden md:block" />
            Upgrade anytime to unlock limitless potential.
          </p>
        </div>

        {/* Pricing Cards */}
        <div className="grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
          {PRICING_PLANS.map((plan) => {
            const isPro = plan.id === 'pro';
            const isCurrent = isCurrentPlan(plan.id, subscriptionTier);

            return (
              <div
                key={plan.id}
                className={`
                  relative rounded-[2rem] p-8 md:p-12 transition-all duration-500 flex flex-col
                  ${isPro
                    ? 'bg-[#161617] ring-1 ring-white/10 shadow-[0_0_100px_-20px_rgba(0,122,255,0.2)] scale-[1.02] z-10'
                    : 'bg-[#050505] ring-1 ring-white/10 hover:bg-[#0a0a0a]'
                  }
                `}
              >
                {isPro && (
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20">
                    <span className="bg-[#0071e3] text-white px-4 py-1.5 rounded-full text-sm font-medium shadow-lg shadow-blue-500/30 tracking-wide border-4 border-black">
                      Most Popular
                    </span>
                  </div>
                )}

                <div className="mb-10">
                  <h3 className="text-2xl font-semibold text-white mb-3">
                    {plan.name}
                  </h3>
                  <p className="text-[#86868b] text-lg leading-relaxed">
                    {plan.description}
                  </p>
                </div>

                <div className="mb-10">
                  <div className="flex items-baseline">
                    <span className="text-5xl md:text-6xl font-semibold tracking-tight text-white">
                      {plan.price}
                    </span>
                    {plan.period !== 'forever' && (
                      <span className="text-[#86868b] ml-3 text-xl">
                        /{plan.period === 'per month' ? 'mo' : 'day'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex-grow mb-12">
                  <ul className="space-y-5">
                    {plan.features.map((feature, index) => (
                      <li key={index} className="flex items-start">
                        <svg
                          className={`w-5 h-5 mt-1 mr-4 flex-shrink-0 ${isPro ? 'text-blue-500' : 'text-[#86868b]'}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-[#f5f5f7] text-lg font-light">
                          {feature}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  {isCurrent ? (
                    <Button
                      variant="ghost"
                      className="w-full py-7 rounded-full text-lg font-medium bg-[#1d1d1f] text-[#86868b] cursor-default border border-white/5"
                      disabled
                    >
                      Current Plan
                    </Button>
                  ) : (
                    <Button
                      className={`w-full py-7 rounded-full text-lg font-medium transition-all duration-300 transform active:scale-[0.98]
                        ${isPro
                          ? 'bg-[#0071e3] hover:bg-[#0077ED] text-white shadow-lg shadow-blue-500/25 border-0'
                          : 'bg-[#1d1d1f] hover:bg-[#2c2c2e] text-white border border-white/10'
                        }
                      `}
                      onClick={() => handleBuyCredits('plan_1o9l1cHtuTmCH')}
                    >
                      {plan.cta}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* FAQ Section */}
        <div className="mt-40 max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-semibold text-center text-white mb-16 tracking-tight">
            Frequently Asked Questions
          </h2>
          <div className="grid gap-6">
            {[
              {
                q: "What are credits?",
                a: "Each credit equals one AI message. When you send a message to the AI, 1 credit is deducted from your balance."
              },
              {
                q: "Do unused credits roll over?",
                a: "Daily free credits (5 per day) reset at midnight UTC and don't roll over. Pro subscription credits remain in your account until used."
              },
              {
                q: "Can I cancel my subscription?",
                a: "Yes, you can cancel anytime through your account dashboard. You'll keep your purchased credits even after canceling."
              },
              {
                q: "What payment methods do you accept?",
                a: "We accept all major credit cards and other payment methods through our secure payment processor."
              }
            ].map((faq, i) => (
              <div key={i} className="bg-[#1c1c1e] rounded-2xl p-8 border border-white/5 hover:border-white/10 transition-colors duration-300">
                <h3 className="text-xl font-semibold text-white mb-3">{faq.q}</h3>
                <p className="text-[#86868b] leading-relaxed text-lg font-light">
                  {faq.a}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Payment Dialog */}
        {showPaymentDialog && selectedPlanId && user && (
          <PaymentDialog
            isOpen={showPaymentDialog}
            onClose={() => setShowPaymentDialog(false)}
            planId={selectedPlanId}
            userId={user.id}
            onSuccess={handlePaymentSuccess}
          />
        )}
      </div>
    </div>
  );
}

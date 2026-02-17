import { useState, useEffect } from 'react';
import { classNames } from '~/utils/classNames';
import { PRICING_PLANS, getPlanName, isCurrentPlan } from '~/lib/pricing/plans';
import { PaymentDialog } from '~/components/payment/PaymentDialog';
import type { SubscriptionPayment } from '~/types/whop';

interface User {
  id: string;
  credits_daily: number;
  credits_purchased: number;
  credits_total: number;
  period_start_total?: number;
  subscription_tier?: string;
}

interface BillingSettingsProps {
  user: User;
}

export function BillingSettings({ user }: BillingSettingsProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [payments, setPayments] = useState<SubscriptionPayment[]>([]);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [activeTab, setActiveTab] = useState<'plan' | 'payment'>('plan');
  
  const currentPlan = user.subscription_tier || 'free';
  const creditsLeft = user.credits_total;
  // Use period_start_total if available, otherwise fall back to current total
  const creditsMax = user.period_start_total || (user.credits_daily + user.credits_purchased);
  const creditPercentage = creditsMax > 0 ? (creditsLeft / creditsMax) * 100 : 0;

  // Calculate reset date
  const resetDate = new Date();
  resetDate.setUTCDate(resetDate.getUTCDate() + 1);
  resetDate.setUTCHours(0, 0, 0, 0);
  const resetDateStr = resetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // Fetch payment history
  useEffect(() => {
    const fetchPayments = async () => {
      setLoadingPayments(true);
      try {
        const response = await fetch('/api/credits/payment-history?limit=10', {
          credentials: 'include', // Include cookies for authentication
        });

        if (response.ok) {
          const data = await response.json();
          setPayments(data.payments || []);
        }
      } catch (error) {
        console.error('Error fetching payments:', error);
      } finally {
        setLoadingPayments(false);
      }
    };

    fetchPayments();
  }, []);

  const handleUpgrade = (planId: string) => {
    if (planId === 'free') return;
    setSelectedPlanId('plan_1o9l1cHtuTmCH');
    setShowPaymentDialog(true);
  };

  const formatAmount = (cents: number): string => `$${(cents / 100).toFixed(2)}`;
  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <div className="w-full h-full flex flex-col bg-transparent text-white selection:bg-accent-500/30">
      {/* Header Area */}
      <div className="px-6 py-8 flex flex-col gap-1">
        <h2 className="text-2xl font-semibold tracking-tight">Plans and Billing</h2>
        <p className="text-sm text-neutral-500 font-medium">Manage your subscription and credit usage.</p>
      </div>

      {/* Credits Usage Card */}
      <section className="px-6 mb-8 flex flex-col gap-4">
        <div className="flex items-end justify-between px-1">
          <span className="text-sm font-semibold text-neutral-400 uppercase tracking-widest">Usage</span>
          <span className="text-sm font-medium text-white">{creditsLeft} / {creditsMax} credits</span>
        </div>
        <div className="p-6 bg-white/[0.03] border border-white/5 rounded-2xl flex flex-col gap-5">
          <div className="relative w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
            <div 
              className="absolute top-0 left-0 h-full bg-white rounded-full transition-all duration-700 ease-out"
              style={{ width: `${creditPercentage}%` }}
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-neutral-500 font-medium">
            <span className="i-ph:clock-bold w-3.5 h-3.5" />
            <span>{user.credits_daily} credits reset on {resetDateStr}</span>
          </div>
        </div>
      </section>

      {/* Segmented Control (Tabs) */}
      <div className="px-6 mb-8">
        <div className="inline-flex p-1 bg-white/5 rounded-xl border border-white/5">
          <button
            onClick={() => setActiveTab('plan')}
            className={classNames(
              "px-6 py-1.5 rounded-lg text-sm font-medium transition-all duration-200",
              activeTab === 'plan' ? "bg-white/10 text-white shadow-sm" : "bg-transparent text-neutral-500 hover:text-neutral-300"
            )}
          >
            Subscription
          </button>
          <button
            onClick={() => setActiveTab('payment')}
            className={classNames(
              "px-6 py-1.5 rounded-lg text-sm font-medium transition-all duration-200",
              activeTab === 'payment' ? "bg-white/10 text-white shadow-sm" : "bg-transparent text-neutral-500 hover:text-neutral-300"
            )}
          >
            History
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 pb-12">
        <div className="flex flex-col gap-10 max-w-4xl">
          {activeTab === 'plan' && (
            <section className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <span className="text-sm font-semibold text-neutral-400 uppercase tracking-widest px-1">Available Plans</span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {PRICING_PLANS.map((plan) => {
                  const isCurrent = isCurrentPlan(plan.id, currentPlan);
                  return (
                    <div 
                      key={plan.id}
                      className={classNames(
                        "p-8 rounded-3xl border transition-all duration-300 flex flex-col gap-6",
                        isCurrent 
                          ? "bg-white/5 border-white/20" 
                          : "bg-transparent border-white/5 hover:border-white/10"
                      )}
                    >
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-widest">{plan.name}</span>
                        <div className="flex items-baseline gap-1">
                          <span className="text-3xl font-semibold tracking-tight">{plan.price}</span>
                          <span className="text-neutral-500 text-sm font-medium">/ {plan.period}</span>
                        </div>
                      </div>

                      <ul className="flex flex-col gap-3 flex-1">
                        {plan.features.slice(0, 4).map((f, i) => (
                          <li key={i} className="flex items-center gap-3 text-sm text-neutral-400 font-medium">
                            <span className="i-ph:check-bold w-3.5 h-3.5 text-neutral-600" />
                            {f}
                          </li>
                        ))}
                      </ul>

                      {isCurrent ? (
                        <div className="w-full py-3 rounded-xl bg-white/5 text-center text-xs font-bold text-neutral-500 uppercase tracking-widest">
                          Current Plan
                        </div>
                      ) : (
                        <button
                          onClick={() => handleUpgrade(plan.id)}
                          className="w-full py-3 rounded-xl bg-white text-black hover:bg-neutral-200 transition-colors text-sm font-semibold shadow-xl shadow-white/5"
                        >
                          {plan.cta}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === 'payment' && (
            <section className="animate-in fade-in slide-in-from-bottom-2 duration-300 flex flex-col gap-4">
              <span className="text-sm font-semibold text-neutral-400 uppercase tracking-widest px-1">Billing History</span>
              <div className="flex flex-col gap-2">
                {loadingPayments ? (
                  <div className="py-20 flex justify-center">
                    <span className="i-ph:spinner-bold animate-spin w-6 h-6 text-neutral-700" />
                  </div>
                ) : payments.length === 0 ? (
                  <div className="py-20 text-center flex flex-col items-center gap-3">
                    <span className="i-ph:receipt-bold w-10 h-10 text-neutral-800" />
                    <p className="text-sm text-neutral-500 font-medium">No transaction history found.</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-px bg-white/5 border border-white/5 rounded-2xl overflow-hidden">
                    {payments.map((p) => (
                      <div key={p.id} className="group p-5 bg-transparent hover:bg-white/[0.02] transition-colors flex items-center justify-between border-b border-white/5 last:border-0">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-sm font-medium text-white">RAX.AI Pro Subscription</span>
                          <span className="text-xs text-neutral-500 font-medium">{formatDate(p.created_at)}</span>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-sm font-semibold text-white">{formatAmount(p.amount_cents)}</span>
                          <div className={classNames(
                            "text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border",
                            p.status === 'completed' ? "border-green-500/20 text-green-500/80" : "border-neutral-500/20 text-neutral-500"
                          )}>
                            {p.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Payment Dialog */}
      {showPaymentDialog && selectedPlanId && user && (
        <PaymentDialog
          isOpen={showPaymentDialog}
          onClose={() => setShowPaymentDialog(false)}
          planId={selectedPlanId}
          userId={user.id}
          onSuccess={() => window.location.reload()}
        />
      )}
    </div>
  );
}

/* eslint-disable react/prop-types */
import { useState, useEffect, useRef } from 'react';
import { PayPalScriptProvider, PayPalButtons } from '@paypal/react-paypal-js';
import { useAuth } from '../../context/AuthContext';
import { usePaymentEnvironment } from '../../context/PaymentEnvironmentContext';
import { getStripe } from '../../services/stripeService';
import { getPayPalScriptOptions } from '../../services/paypalService';
import { formatCents } from '../../services/clientPortalService';
import {
  captureClientPayPalLicenseOrder,
  confirmClientStripeLicenseOrder,
  createClientPayPalLicenseOrder,
  createClientStripePaymentIntent,
  executeSandboxClientLicensePurchase
} from '../../services/clientOrderService';

export default function PortalCheckoutModal({ item, licenseTier = 'standard', onClose, onFulfilled }) {
  const { currentUser, clientProfile, isAdmin, isSuperAdmin } = useAuth();
  const { isSandboxMode, activeGateway } = usePaymentEnvironment();

  const defaultProvider = activeGateway === 'paypal' ? 'paypal' : 'stripe';
  const [provider, setProvider] = useState(defaultProvider);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [stripeCardReady, setStripeCardReady] = useState(false);

  const cardMountRef = useRef(null);
  const stripeRef = useRef(null);
  const cardElementRef = useRef(null);

  const priceCents =
    licenseTier === 'commercial'
      ? item.pricing?.commercialLicenseCents || 14900
      : item.pricing?.standardLicenseCents || 4900;
  const currency = item.pricing?.currency || 'USD';

  // Mount Stripe Card Element when Stripe tab is selected in Live mode
  useEffect(() => {
    if (provider !== 'stripe' || isSandboxMode) return undefined;
    let mounted = true;
    let cardEl = null;

    const mountCard = async () => {
      try {
        const stripe = await getStripe();
        if (!stripe || !mounted || !cardMountRef.current) return;
        stripeRef.current = stripe;
        const elements = stripe.elements();
        cardEl = elements.create('card', {
          style: {
            base: {
              color: '#f8fafc',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '14px',
              '::placeholder': { color: '#64748b' }
            },
            invalid: { color: '#fb7185' }
          }
        });
        cardEl.mount(cardMountRef.current);
        cardElementRef.current = cardEl;
        setStripeCardReady(true);
      } catch (err) {
        if (mounted) setError(err?.message || 'Unable to load Stripe card input.');
      }
    };

    mountCard();
    return () => {
      mounted = false;
      setStripeCardReady(false);
      if (cardEl) {
        try {
          cardEl.unmount();
        } catch {
          // ignore unmount cleanup
        }
      }
      cardElementRef.current = null;
    };
  }, [provider, isSandboxMode]);

  const handleSandboxPurchase = async () => {
    setError('');
    setProcessing(true);
    try {
      const res = await executeSandboxClientLicensePurchase({
        provider,
        catalogItem: item,
        licenseTier,
        clientUid: currentUser?.uid,
        clientEmail: currentUser?.email,
        companyName: clientProfile?.companyName || '',
        isAdminFallbackAllowed: Boolean(isAdmin || isSuperAdmin)
      });
      if (res?.entitlement) {
        onFulfilled?.(res.entitlement);
      } else {
        throw new Error('Entitlement fulfillment did not return a license record.');
      }
    } catch (err) {
      setError(err?.message || 'Sandbox fulfillment failed. Make sure Cloud Functions are deployed.');
    } finally {
      setProcessing(false);
    }
  };

  const handleLiveStripePay = async (e) => {
    e.preventDefault();
    setError('');
    if (!stripeRef.current || !cardElementRef.current) {
      setError('Stripe card input is still initializing.');
      return;
    }
    setProcessing(true);
    try {
      const intentData = await createClientStripePaymentIntent({
        catalogItemId: item.id,
        licenseTier,
        paymentEnvironment: 'live'
      });
      const { error: stripeErr, paymentIntent } = await stripeRef.current.confirmCardPayment(
        intentData.clientSecret,
        {
          payment_method: {
            card: cardElementRef.current,
            billing_details: {
              name: clientProfile?.companyName || currentUser?.displayName || 'StarWeAR Partner',
              email: currentUser?.email || undefined
            }
          }
        }
      );
      if (stripeErr) {
        throw new Error(stripeErr.message || 'Stripe card authorization failed.');
      }
      const confirmed = await confirmClientStripeLicenseOrder({
        paymentIntentId: paymentIntent.id,
        catalogItemId: item.id,
        licenseTier,
        paymentEnvironment: 'live',
        sandboxSimulated: false
      });
      if (confirmed?.entitlement) {
        onFulfilled?.(confirmed.entitlement);
      }
    } catch (err) {
      setError(err?.message || 'Unable to complete Stripe payment.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0b101c] border border-white/15 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-black/40 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-cyan-400 font-bold">
              AR License Checkout
            </div>
            <h2 className="text-base font-bold text-white mt-0.5">{item.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={processing}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Order Summary */}
          <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{item.title}</div>
              <div className="text-[11px] font-mono text-cyan-300 mt-0.5">
                {licenseTier === 'commercial' ? 'Commercial Brand License' : 'Standard License'}
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-lg font-mono font-black text-white">
                {formatCents(priceCents, currency)}
              </div>
              <div className="text-[10px] text-slate-500 uppercase font-mono">One-time license</div>
            </div>
          </div>

          {isSandboxMode && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40 text-amber-200 text-xs flex items-start gap-2">
              <span className="material-symbols-outlined text-base text-amber-400 shrink-0 mt-0.5">science</span>
              <div>
                <strong>Sandbox Environment Active:</strong> No real charges will be made. Completing checkout below verifies server-side order creation and instant AR Library fulfillment.
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
              <span className="material-symbols-outlined text-sm text-rose-400 mt-0.5">error</span>
              <span>{error}</span>
            </div>
          )}

          {/* Gateway Switcher */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setProvider('stripe');
                setError('');
              }}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                provider === 'stripe'
                  ? 'bg-indigo-500/20 border-indigo-400 text-white'
                  : 'bg-black/40 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              <span className="material-symbols-outlined text-base text-indigo-400">credit_card</span>
              <span>Stripe Card</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setProvider('paypal');
                setError('');
              }}
              className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                provider === 'paypal'
                  ? 'bg-sky-500/20 border-sky-400 text-white'
                  : 'bg-black/40 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              <span className="material-symbols-outlined text-base text-sky-400">account_balance_wallet</span>
              <span>PayPal</span>
            </button>
          </div>

          {/* Sandbox Instant Fulfillment OR Live Gateway UI */}
          {isSandboxMode ? (
            <button
              type="button"
              disabled={processing}
              onClick={handleSandboxPurchase}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 hover:from-amber-300 hover:to-emerald-300 disabled:opacity-50 text-slate-950 font-black text-xs uppercase tracking-[0.16em] flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <span className="material-symbols-outlined text-base">bolt</span>
              <span>
                {processing
                  ? 'Fulfilling License...'
                  : `Complete ${provider.toUpperCase()} Sandbox Purchase (${formatCents(priceCents, currency)})`}
              </span>
            </button>
          ) : provider === 'stripe' ? (
            <form onSubmit={handleLiveStripePay} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-black/60 border border-white/15">
                <div ref={cardMountRef} />
              </div>
              <button
                type="submit"
                disabled={processing || !stripeCardReady}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 hover:from-cyan-300 hover:to-indigo-400 disabled:opacity-50 text-slate-950 font-black text-xs uppercase tracking-[0.16em] cursor-pointer"
              >
                {processing ? 'Authorizing Payment...' : `Pay ${formatCents(priceCents, currency)} with Stripe`}
              </button>
            </form>
          ) : (
            <div className="min-h-[56px]">
              <PayPalScriptProvider options={getPayPalScriptOptions()}>
                <PayPalButtons
                  style={{ layout: 'vertical', shape: 'rect', color: 'gold', label: 'pay' }}
                  createOrder={async () => {
                    setError('');
                    const data = await createClientPayPalLicenseOrder({
                      catalogItemId: item.id,
                      licenseTier
                    });
                    if (!data?.orderId) throw new Error('Unable to initialize PayPal order.');
                    return data.orderId;
                  }}
                  onApprove={async (data) => {
                    setProcessing(true);
                    try {
                      const captured = await captureClientPayPalLicenseOrder({
                        orderId: data.orderID,
                        catalogItemId: item.id,
                        licenseTier,
                        paymentEnvironment: 'live',
                        sandboxSimulated: false
                      });
                      if (captured?.entitlement) {
                        onFulfilled?.(captured.entitlement);
                      }
                    } catch (err) {
                      setError(err?.message || 'PayPal capture failed.');
                    } finally {
                      setProcessing(false);
                    }
                  }}
                  onError={(err) => {
                    setError(err?.message || 'PayPal checkout encountered an error.');
                  }}
                />
              </PayPalScriptProvider>
            </div>
          )}

          <p className="text-[10px] text-center text-slate-500">
            Pricing is validated server-side against the StarWeAR AR Catalog. Your license is added to My AR Library immediately upon payment confirmation.
          </p>
        </div>
      </div>
    </div>
  );
}

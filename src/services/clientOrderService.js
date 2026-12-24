/**
 * StarWeAR Client Portal Order & License Fulfillment Service
 *
 * Calls dedicated server-side Cloud Functions for Stripe & PayPal AR license checkout
 * (server validates catalog prices and idempotently creates `client_orders` + `client_entitlements`).
 */

import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import {
  grantManualEntitlement,
  recordManualAdminOrder
} from './clientPortalService';

/**
 * Creates a server-validated Stripe PaymentIntent for an AR catalog license.
 */
export async function createClientStripePaymentIntent({
  catalogItemId,
  licenseTier = 'standard',
  paymentEnvironment = 'live'
}) {
  const fn = httpsCallable(functions, 'createClientLicensePaymentIntent');
  const res = await fn({ catalogItemId, licenseTier, paymentEnvironment });
  return res.data;
}

/**
 * Confirms a Stripe payment (or sandbox test payment) and fulfills the entitlement atomically.
 */
export async function confirmClientStripeLicenseOrder({
  paymentIntentId = '',
  catalogItemId,
  licenseTier = 'standard',
  paymentEnvironment = 'live',
  sandboxSimulated = false
}) {
  const fn = httpsCallable(functions, 'confirmClientLicenseOrder');
  const res = await fn({
    paymentIntentId,
    catalogItemId,
    licenseTier,
    paymentEnvironment,
    sandboxSimulated
  });
  return res.data;
}

/**
 * Creates a server-validated PayPal order for an AR catalog license.
 */
export async function createClientPayPalLicenseOrder({
  catalogItemId,
  licenseTier = 'standard',
  successUrl,
  cancelUrl
}) {
  const fn = httpsCallable(functions, 'createClientLicensePayPalOrder');
  const res = await fn({
    catalogItemId,
    licenseTier,
    successUrl: successUrl || `${window.location.origin}/portal/library`,
    cancelUrl: cancelUrl || `${window.location.origin}/portal/collections/${catalogItemId}`
  });
  return res.data;
}

/**
 * Captures an approved PayPal order (or sandbox test order) and fulfills the entitlement atomically.
 */
export async function captureClientPayPalLicenseOrder({
  orderId = '',
  catalogItemId,
  licenseTier = 'standard',
  paymentEnvironment = 'live',
  sandboxSimulated = false
}) {
  const fn = httpsCallable(functions, 'captureClientLicensePayPalOrder');
  const res = await fn({
    orderId,
    catalogItemId,
    licenseTier,
    paymentEnvironment,
    sandboxSimulated
  });
  return res.data;
}

/**
 * Executes a Sandbox Client AR License purchase through the server-side Cloud Function.
 * If an admin is previewing locally before Cloud Functions are deployed, falls back cleanly
 * to admin-authorized Firestore creation so admin end-to-end testing works immediately.
 */
export async function executeSandboxClientLicensePurchase({
  provider = 'stripe',
  catalogItem,
  licenseTier = 'standard',
  clientUid = '',
  clientEmail = '',
  companyName = '',
  isAdminFallbackAllowed = false
}) {
  const txId = `${provider}_sandbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try {
    if (provider === 'paypal') {
      return await captureClientPayPalLicenseOrder({
        orderId: txId,
        catalogItemId: catalogItem.id,
        licenseTier,
        paymentEnvironment: 'sandbox',
        sandboxSimulated: true
      });
    }
    return await confirmClientStripeLicenseOrder({
      paymentIntentId: txId,
      catalogItemId: catalogItem.id,
      licenseTier,
      paymentEnvironment: 'sandbox',
      sandboxSimulated: true
    });
  } catch (err) {
    if (isAdminFallbackAllowed && clientUid && catalogItem?.id) {
      console.warn('[clientOrderService] Cloud Function unreachable in admin sandbox; using admin fallback:', err.message);
      await recordManualAdminOrder({
        clientUid,
        clientEmail,
        companyName,
        catalogItem,
        licenseTier
      });
      const entitlement = await grantManualEntitlement({
        clientUid,
        catalogItem,
        licenseTier
      });
      return { success: true, entitlement, usedAdminFallback: true };
    }
    throw err;
  }
}

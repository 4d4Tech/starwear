/**
 * StarWeAR Client & Partner Portal Service
 *
 * Manages additive Firestore collections:
 * - client_accounts/{uid}
 * - ar_catalog_items/{catalogId}
 * - client_entitlements/{entitlementId}
 * - client_orders/{orderId}
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../firebase';

export const BUSINESS_TYPES = [
  { id: 'graphic_design', label: 'Graphic Design Studio' },
  { id: 'apparel_brand', label: 'Apparel & Streetwear Brand' },
  { id: 'artist_creative', label: 'Independent Artist / Creative' },
  { id: 'agency', label: 'Creative / Marketing Agency' },
  { id: 'other', label: 'Other Business' }
];

export const CATALOG_CATEGORIES = [
  { id: 'all', label: 'All Categories', icon: 'apps' },
  { id: 'apparel', label: 'Apparel', icon: 'checkroom' },
  { id: 'packaging', label: 'Packaging', icon: 'inventory_2' },
  { id: 'print_poster', label: 'Print / Poster', icon: 'image' },
  { id: 'experiential', label: 'Experiential', icon: 'auto_awesome' },
  { id: 'typography', label: 'Typography', icon: 'title' },
  { id: 'character', label: 'Character', icon: 'accessibility_new' }
];

export function formatCents(cents = 0, currency = 'USD') {
  const amount = (Number(cents) || 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD'
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

export function getBusinessTypeLabel(typeId) {
  return BUSINESS_TYPES.find((b) => b.id === typeId)?.label || 'Partner';
}

export function getCategoryLabel(catId) {
  return CATALOG_CATEGORIES.find((c) => c.id === catId)?.label || catId || 'Experiential';
}

export function generateSlug(text = '') {
  return (
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || `ar-${Date.now().toString(36)}`
  );
}

export function generateLaunchSlug(title = 'ar') {
  const base = generateSlug(title).slice(0, 28);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${base}-${rand}`;
}

function toEpochMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (ts.seconds) return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatTimestampDate(ts) {
  const ms = toEpochMs(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

// =========================================================================
// CLIENT ACCOUNT PROFILE
// =========================================================================

export async function getClientAccount(uid) {
  if (!uid) return null;
  const snap = await getDoc(doc(db, 'client_accounts', uid));
  if (!snap.exists()) return null;
  return { uid: snap.id, ...snap.data() };
}

export async function updateClientAccountProfile(uid, updates = {}) {
  if (!uid) throw new Error('Missing client UID');
  const allowedPayload = {
    updatedAt: serverTimestamp()
  };
  if (updates.displayName !== undefined) allowedPayload.displayName = String(updates.displayName).trim();
  if (updates.companyName !== undefined) allowedPayload.companyName = String(updates.companyName).trim();
  if (updates.businessType !== undefined) allowedPayload.businessType = String(updates.businessType).trim();
  if (updates.website !== undefined) {
    let cleanSite = String(updates.website).trim();
    if (cleanSite && !/^https?:\/\//i.test(cleanSite)) {
      cleanSite = `https://${cleanSite}`;
    }
    allowedPayload.website = cleanSite;
  }

  await updateDoc(doc(db, 'client_accounts', uid), allowedPayload);
  return getClientAccount(uid);
}

// =========================================================================
// AR CATALOG ITEMS (CLIENT READ & ADMIN PUBLISHER)
// =========================================================================

export async function listPublishedCatalogItems() {
  const q = query(collection(db, 'ar_catalog_items'), where('published', '==', true));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  items.sort((a, b) => {
    if (Boolean(b.featured) !== Boolean(a.featured)) return b.featured ? 1 : -1;
    return toEpochMs(b.createdAt) - toEpochMs(a.createdAt);
  });
  return items;
}

export async function listAllCatalogItems() {
  const snap = await getDocs(collection(db, 'ar_catalog_items'));
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  items.sort((a, b) => toEpochMs(b.updatedAt || b.createdAt) - toEpochMs(a.updatedAt || a.createdAt));
  return items;
}

export async function getCatalogItemById(catalogId) {
  if (!catalogId) return null;
  const snap = await getDoc(doc(db, 'ar_catalog_items', catalogId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Lists existing saved AR batches/assets (read-only) so admins can publish them into `ar_catalog_items`
 * without duplicating heavy 3D assets.
 */
export async function listSavedSourceBatches() {
  const map = new Map();

  const collectFrom = async (colName) => {
    try {
      const snap = await getDocs(collection(db, colName));
      snap.docs.forEach((d) => {
        const data = d.data() || {};
        const existing = map.get(d.id) || {};
        const arCfg = data.ar_config || existing.arConfigSnapshot || {};
        const modelUrl =
          data.gltf_url ||
          data.modelUrl ||
          data.arExperience?.modelUrl ||
          arCfg.gltf_url ||
          arCfg.modelUrl ||
          existing.previewModelUrl ||
          '';
        const thumbnailUrl =
          data.thumbnailUrl ||
          data.thumbnail_url ||
          arCfg.thumbnailUrl ||
          arCfg.thumbnail_url ||
          data.markerImageUrl ||
          existing.thumbnailUrl ||
          '';
        const markerImageUrl =
          data.markerImageUrl ||
          arCfg.markerImageUrl ||
          existing.markerImageUrl ||
          '';
        const mindTargetUrl =
          data.mind_file_url ||
          data.mind_url ||
          arCfg.mind_file_url ||
          existing.mindTargetUrl ||
          '';

        map.set(d.id, {
          batchId: d.id,
          name: data.name || data.title || existing.name || d.id,
          description: data.description || existing.description || '',
          thumbnailUrl,
          previewModelUrl: modelUrl,
          markerImageUrl,
          mindTargetUrl,
          arConfigSnapshot: sanitizeArConfigForCatalog(arCfg, data)
        });
      });
    } catch (err) {
      console.warn(`[clientPortalService] listSavedSourceBatches (${colName}) notice:`, err);
    }
  };

  await Promise.all([collectFrom('batches'), collectFrom('assets')]);
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function sanitizeArConfigForCatalog(arCfg = {}, rootDoc = {}) {
  try {
    const merged = {
      ...(arCfg && typeof arCfg === 'object' ? arCfg : {}),
      ...(rootDoc.portalConfig && !arCfg.portalConfig ? { portalConfig: rootDoc.portalConfig } : {}),
      ...(rootDoc.particleConfig && !arCfg.particleConfig ? { particleConfig: rootDoc.particleConfig } : {}),
      ...(rootDoc.additionalGeometries && !arCfg.additionalGeometries
        ? { additionalGeometries: rootDoc.additionalGeometries }
        : {}),
      ...(rootDoc.customModels && !arCfg.customModels ? { customModels: rootDoc.customModels } : {}),
      ...(rootDoc.custom3DTexts && !arCfg.custom3DTexts ? { custom3DTexts: rootDoc.custom3DTexts } : {}),
      ...(rootDoc.customLights && !arCfg.customLights ? { customLights: rootDoc.customLights } : {}),
      ...(rootDoc.scatterLayers && !arCfg.scatterLayers ? { scatterLayers: rootDoc.scatterLayers } : {}),
      ...(rootDoc.sceneGroups && !arCfg.sceneGroups ? { sceneGroups: rootDoc.sceneGroups } : {}),
      ...(rootDoc.animationConfig && !arCfg.animationConfig ? { animationConfig: rootDoc.animationConfig } : {}),
      ...(rootDoc.riggingConfig && !arCfg.riggingConfig ? { riggingConfig: rootDoc.riggingConfig } : {}),
      ...(rootDoc.interactionsGraph && !arCfg.interactionsGraph
        ? { interactionsGraph: rootDoc.interactionsGraph }
        : {})
    };
    const jsonStr = JSON.stringify(merged);
    // Keep catalog snapshot under 300KB so Firestore doc limits (1MB) are never approached
    if (jsonStr.length > 300000) {
      return {
        modelScale: merged.modelScale ?? 1,
        exposure: merged.exposure ?? 1.15,
        envPreset: merged.envPreset || 'studio-chrome'
      };
    }
    return JSON.parse(jsonStr);
  } catch {
    return {};
  }
}

export async function saveCatalogItem(payload, adminUid = '') {
  const isEditing = Boolean(payload.id);
  const title = String(payload.title || '').trim();
  if (!title) throw new Error('Title is required');

  const docData = {
    title,
    slug: generateSlug(payload.slug || title),
    description: String(payload.description || '').trim(),
    category: payload.category || 'experiential',
    tags: Array.isArray(payload.tags)
      ? payload.tags.map((t) => String(t).trim()).filter(Boolean)
      : String(payload.tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
    thumbnailUrl: String(payload.thumbnailUrl || '').trim(),
    previewModelUrl: String(payload.previewModelUrl || '').trim(),
    sourceBatchId: String(payload.sourceBatchId || '').trim(),
    arConfigSnapshot: payload.arConfigSnapshot && typeof payload.arConfigSnapshot === 'object' ? payload.arConfigSnapshot : {},
    mindTargetUrl: String(payload.mindTargetUrl || '').trim(),
    markerImageUrl: String(payload.markerImageUrl || '').trim(),
    pricing: {
      standardLicenseCents: Math.max(100, Math.round(Number(payload.pricing?.standardLicenseCents) || 4900)),
      commercialLicenseCents: Math.max(100, Math.round(Number(payload.pricing?.commercialLicenseCents) || 14900)),
      currency: payload.pricing?.currency || 'USD'
    },
    licenseTermsSummary: String(
      payload.licenseTermsSummary ||
        'Standard: single campaign/personal brand use. Commercial: unlimited commercial apparel, print, packaging & client distribution.'
    ).trim(),
    published: Boolean(payload.published),
    featured: Boolean(payload.featured),
    updatedAt: serverTimestamp()
  };

  if (isEditing) {
    const ref = doc(db, 'ar_catalog_items', payload.id);
    await setDoc(ref, { id: payload.id, ...docData }, { merge: true });
    return { id: payload.id, ...docData };
  }

  const newRef = doc(collection(db, 'ar_catalog_items'));
  const created = {
    id: newRef.id,
    ...docData,
    createdBy: adminUid || 'admin',
    createdAt: serverTimestamp()
  };
  await setDoc(newRef, created);
  return created;
}

export async function toggleCatalogItemPublished(catalogId, published) {
  await updateDoc(doc(db, 'ar_catalog_items', catalogId), {
    published: Boolean(published),
    updatedAt: serverTimestamp()
  });
}

export async function deleteCatalogItem(catalogId) {
  await deleteDoc(doc(db, 'ar_catalog_items', catalogId));
}

// =========================================================================
// CLIENT ENTITLEMENTS (PERSONAL AR LIBRARY)
// =========================================================================

export async function listClientEntitlements(clientUid) {
  if (!clientUid) return [];
  const q = query(collection(db, 'client_entitlements'), where('clientUid', '==', clientUid));
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  list.sort((a, b) => toEpochMs(b.purchasedAt) - toEpochMs(a.purchasedAt));
  return list;
}

export async function updateEntitlementBrandLabel(entitlementId, brandLabel) {
  if (!entitlementId) throw new Error('Missing entitlement ID');
  const cleanLabel = String(brandLabel || '').trim().slice(0, 120);
  await updateDoc(doc(db, 'client_entitlements', entitlementId), {
    brandLabel: cleanLabel,
    updatedAt: serverTimestamp()
  });
  return cleanLabel;
}

/**
 * Admin-only manual grant helper (creates an active entitlement directly).
 */
export async function grantManualEntitlement({ clientUid, catalogItem, licenseTier = 'standard' }) {
  if (!clientUid || !catalogItem?.id) throw new Error('Missing clientUid or catalogItem');
  const newRef = doc(collection(db, 'client_entitlements'));
  const data = {
    id: newRef.id,
    clientUid,
    catalogItemId: catalogItem.id,
    orderId: `manual_${Date.now()}`,
    licenseTier: licenseTier === 'commercial' ? 'commercial' : 'standard',
    status: 'active',
    title: catalogItem.title || 'AR Experience',
    thumbnailUrl: catalogItem.thumbnailUrl || '',
    previewModelUrl: catalogItem.previewModelUrl || '',
    sourceBatchId: catalogItem.sourceBatchId || '',
    arConfigSnapshot: catalogItem.arConfigSnapshot || {},
    mindTargetUrl: catalogItem.mindTargetUrl || '',
    markerImageUrl: catalogItem.markerImageUrl || '',
    launchSlug: generateLaunchSlug(catalogItem.title),
    brandLabel: '',
    purchasedAt: serverTimestamp()
  };
  await setDoc(newRef, data);
  return data;
}

// =========================================================================
// CLIENT ORDERS (PURCHASE & RECEIPT HISTORY)
// =========================================================================

export async function listClientOrders(clientUid) {
  if (!clientUid) return [];
  const q = query(collection(db, 'client_orders'), where('clientUid', '==', clientUid));
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  list.sort((a, b) => toEpochMs(b.createdAt || b.fulfilledAt) - toEpochMs(a.createdAt || a.fulfilledAt));
  return list;
}

/**
 * Helper to compute the live scannable AR URL for an entitlement.
 */
export function getEntitlementArUrl(entitlement) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://ttl44.com';
  const batchId = entitlement?.sourceBatchId || entitlement?.catalogItemId || '';
  const slugParam = entitlement?.launchSlug ? `?entitlement=${encodeURIComponent(entitlement.launchSlug)}` : '';
  return `${origin}/ar/${encodeURIComponent(batchId)}${slugParam}`;
}

export async function recordManualAdminOrder({ clientUid, clientEmail, companyName, catalogItem, licenseTier }) {
  const priceCents =
    licenseTier === 'commercial'
      ? catalogItem.pricing?.commercialLicenseCents || 14900
      : catalogItem.pricing?.standardLicenseCents || 4900;
  const ref = await addDoc(collection(db, 'client_orders'), {
    clientUid,
    clientEmail: clientEmail || '',
    companyName: companyName || '',
    items: [
      {
        catalogItemId: catalogItem.id,
        title: catalogItem.title,
        licenseTier,
        priceCents
      }
    ],
    totalCents: priceCents,
    currency: catalogItem.pricing?.currency || 'USD',
    paymentProvider: 'manual_admin',
    paymentEnvironment: 'live',
    providerTransactionId: `manual_${Date.now()}`,
    status: 'paid',
    createdAt: serverTimestamp(),
    fulfilledAt: serverTimestamp()
  });
  return ref.id;
}

/**
 * Import function triggers from their respective submodules:
 *
 * const {onCall} = require("firebase-functions/v2/https");
 * const {onDocumentWritten} = require("firebase-functions/v2/firestore");
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

const {setGlobalOptions} = require("firebase-functions");
const {onCall, onRequest} = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");

const getStripe = () => {
  const secretKey =
    process.env.STRIPE_SECRET_KEY ||
    'sk_test_51UNEk9PjHu5pL7bzl0ujBwCik6hvDwLaFjM7V47etNnadC6jyPwA0qcFMzEW3NEkAPZPh7FNm68eTuw13GglBqo000vqVjggQp';
  return require('stripe')(secretKey);
};

setGlobalOptions({ maxInstances: 10 });

const { createPayPalOrder, capturePayPalOrder } = require("./src/paypalService");

exports.createPayPalOrder = onCall(async (request) => {
  try {
    const { items, total, currency, successUrl, cancelUrl, orderDocId } = request.data || {};
    const result = await createPayPalOrder({
      items,
      total,
      currency: currency || "USD",
      successUrl,
      cancelUrl,
      orderDocId
    });
    return result;
  } catch (error) {
    logger.error("Error creating PayPal order:", error);
    throw new Error(error.message || "Unable to create PayPal order");
  }
});

exports.capturePayPalOrder = onCall(async (request) => {
  try {
    const { orderId, orderDocId } = request.data || {};
    const result = await capturePayPalOrder({ orderId, orderDocId });
    return result;
  } catch (error) {
    logger.error("Error capturing PayPal order:", error);
    throw new Error(error.message || "Unable to capture PayPal order");
  }
});

exports.createStripeCheckoutSession = onCall(async (request) => {
  try {
    const { items, total, successUrl, cancelUrl, orderDocId, metadata } = request.data || {};
    const stripeClient = getStripe();

    let lineItems = [];
    if (items && Array.isArray(items) && items.length > 0) {
      lineItems = items.map((item) => ({
        price_data: {
          currency: 'usd',
          product_data: {
            name: (item.name || 'Digital Garment').substring(0, 250),
            images: item.image && item.image.startsWith('http') ? [item.image] : [],
            description: item.size ? `Size: ${item.size}` : 'Spatial AR Garment',
          },
          unit_amount: Math.max(50, Math.round((Number(item.price) || 0) * 100)),
        },
        quantity: item.quantity || 1,
      }));
    } else {
      lineItems = [{
        price_data: {
          currency: 'usd',
          product_data: {
            name: 'Star weAR Order',
            description: 'Spatial AR Garments & Digital Assets',
          },
          unit_amount: Math.max(50, Math.round(Number(total || 0) * 100)),
        },
        quantity: 1,
      }];
    }

    const session = await stripeClient.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: lineItems,
      mode: 'payment',
      success_url: successUrl || `https://ttl44.com/success?session_id={CHECKOUT_SESSION_ID}&order_id=${orderDocId || ''}`,
      cancel_url: cancelUrl || `https://ttl44.com/checkout`,
      metadata: {
        orderDocId: orderDocId || '',
        gateway: 'stripe',
        ...(metadata || {})
      }
    });

    return {
      id: session.id,
      sessionId: session.id,
      url: session.url,
      approvalUrl: session.url
    };
  } catch (error) {
    logger.error("Error creating Stripe checkout session:", error);
    throw new Error(error.message || "Unable to create Stripe checkout session");
  }
});

const { loomRouter } = require("./src/loomRouter");
exports.loomRouter = loomRouter;

const { compileGarmentTarget } = require("./src/compileGarmentTarget");
exports.compileGarmentTarget = compileGarmentTarget;

exports.initiateAIGeneration = onCall(async (request) => {
  try {
    const { imageUrl } = request.data;
    if (!imageUrl) {
      throw new Error("Missing imageUrl parameter.");
    }

    const apiToken = process.env.GENERATIVE_3D_API_TOKEN || "PLACEHOLDER_TOKEN";
    const apiUrl = "https://api.placeholder3d.com/v1/generation"; // Placeholder API URL

    logger.info("Initiating 3D generation for image:", imageUrl);

    // Call placeholder API
    let taskId = "task_" + Math.random().toString(36).substring(2, 15);
    try {
      const response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiToken}`
        },
        body: JSON.stringify({ image_url: imageUrl })
      });
      if (response.ok) {
        const json = await response.json();
        if (json.taskId) taskId = json.taskId;
      }
    } catch (fetchError) {
      logger.warn("Placeholder API fetch failed, using fallback taskId:", fetchError.message);
    }

    return { taskId };
  } catch (error) {
    logger.error("Error initiating AI 3D generation:", error);
    throw new Error(error.message);
  }
});

exports.pollGenerationStatus = onCall(async (request) => {
  try {
    const { taskId } = request.data;
    if (!taskId) {
      throw new Error("Missing taskId parameter.");
    }

    const apiToken = process.env.GENERATIVE_3D_API_TOKEN || "PLACEHOLDER_TOKEN";
    const apiUrl = `https://api.placeholder3d.com/v1/generation/${taskId}`; // Placeholder API URL

    logger.info("Polling 3D generation status for task:", taskId);

    // Default mock response values
    let progress = 100;
    let status = "SUCCEEDED";
    
    let modelUrl = "https://firebasestorage.googleapis.com/v0/b/star-wear-ecb39.firebasestorage.app/o/assets%2Fasset_hologram_1%2Fmodel.glb?alt=media"; // High quality sample model URL

    try {
      const response = await fetch(apiUrl, {
        headers: {
          "Authorization": `Bearer ${apiToken}`
        }
      });
      if (response.ok) {
        const json = await response.json();
        if (json.progress !== undefined) progress = json.progress;
        if (json.status) status = json.status;
        if (json.modelUrl) modelUrl = json.modelUrl;
      }
    } catch (fetchError) {
      logger.warn("Placeholder API poll failed, using mock progress payload:", fetchError.message);
    }

    return { status, progress, modelUrl };
  } catch (error) {
    logger.error("Error polling AI 3D generation status:", error);
    throw new Error(error.message);
  }
});

exports.threeDAIProxy = onRequest({ cors: true }, async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  try {
    const rawPath = req.url.replace(/^\/api-3daistudio/, "") || req.url;
    const cleanPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    const targetUrl = `https://api.3daistudio.com${cleanPath}`;

    const headers = {
      "Content-Type": req.headers["content-type"] || "application/json",
      "Authorization": req.headers["authorization"] || "",
      "Accept": req.headers["accept"] || "application/json"
    };

    const fetchOptions = {
      method: req.method,
      headers
    };

    if (["POST", "PUT", "PATCH"].includes(req.method)) {
      fetchOptions.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    }

    const response = await fetch(targetUrl, fetchOptions);
    res.status(response.status);

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const json = await response.json();
      res.json(json);
    } else {
      const text = await response.text();
      res.send(text);
    }
  } catch (err) {
    logger.error("3DAI Proxy Error:", err);
    res.status(500).json({ error: err.message });
  }
});

exports.tripoProxy = onRequest({ cors: true }, async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  try {
    const rawPath = req.url.replace(/^\/api-tripo/, "") || req.url;
    const cleanPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    const targetUrl = `https://openapi.tripo3d.ai${cleanPath}`;

    const headers = {};
    if (req.headers["authorization"]) headers["Authorization"] = req.headers["authorization"];
    if (req.headers["content-type"]) headers["Content-Type"] = req.headers["content-type"];
    if (req.headers["accept"]) headers["Accept"] = req.headers["accept"];

    const fetchOptions = {
      method: req.method,
      headers
    };

    if (["POST", "PUT", "PATCH"].includes(req.method)) {
      if (req.rawBody) {
        fetchOptions.body = req.rawBody;
      } else if (typeof req.body === "string") {
        fetchOptions.body = req.body;
      } else if (req.body && Object.keys(req.body).length > 0) {
        fetchOptions.body = JSON.stringify(req.body);
      }
    }

    const response = await fetch(targetUrl, fetchOptions);
    res.status(response.status);

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const json = await response.json();
      res.json(json);
    } else {
      const text = await response.text();
      res.send(text);
    }
  } catch (err) {
    logger.error("Tripo Proxy Error:", err);
    res.status(500).json({ error: err.message });
  }
});

exports.assetProxy = onRequest({ cors: true, maxInstances: 10 }, async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept, Range");

  if (req.method === "OPTIONS") {
    res.status(204).send("");
    return;
  }

  try {
    let targetUrl = req.query.url;
    if (!targetUrl) {
      const urlObj = new URL(req.url, 'http://localhost');
      targetUrl = urlObj.searchParams.get('url');
    }

    if (!targetUrl) {
      res.status(400).send("Missing url query parameter");
      return;
    }

    const parsed = new URL(targetUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      res.status(400).send("Invalid protocol");
      return;
    }

    const response = await fetch(targetUrl);
    if (!response.ok) {
      res.status(response.status).send(`Upstream download failed: ${response.statusText}`);
      return;
    }

    const contentType = response.headers.get("content-type") || "model/gltf-binary";
    const contentLength = response.headers.get("content-length");

    res.set("Content-Type", contentType);
    if (contentLength) {
      res.set("Content-Length", contentLength);
    }
    res.set("Cache-Control", "public, max-age=86400");

    const arrayBuffer = await response.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    logger.error("Asset Proxy Error:", err);
    res.status(500).send(err.message);
  }
});

exports.tripoAssetProxy = exports.assetProxy;

// =========================================================================
// STARWEAR CLIENT & PARTNER PORTAL — AR LICENSE CHECKOUT & FULFILLMENT
// Strictly additive endpoints; existing storefront checkout is untouched.
// =========================================================================

const admin = require("firebase-admin");
const { HttpsError } = require("firebase-functions/v2/https");

const getAdminDb = () => {
  if (!admin.apps.length) {
    admin.initializeApp();
  }
  return admin.firestore();
};

const normalizeLicenseTier = (tier) =>
  String(tier || "standard").toLowerCase() === "commercial" ? "commercial" : "standard";

const resolveServerCatalogPricing = async (db, catalogItemId, licenseTier) => {
  if (!catalogItemId || typeof catalogItemId !== "string") {
    throw new HttpsError("invalid-argument", "Missing catalogItemId.");
  }
  const snap = await db.collection("ar_catalog_items").doc(catalogItemId).get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "Catalog item not found.");
  }
  const item = { id: snap.id, ...snap.data() };
  if (item.published !== true) {
    throw new HttpsError("failed-precondition", "This AR catalog item is not published.");
  }
  const tier = normalizeLicenseTier(licenseTier);
  const priceCents =
    tier === "commercial"
      ? Math.max(100, Math.round(Number(item.pricing?.commercialLicenseCents) || 14900))
      : Math.max(100, Math.round(Number(item.pricing?.standardLicenseCents) || 4900));
  const currency = String(item.pricing?.currency || "USD").toUpperCase();
  return { item, tier, priceCents, currency };
};

const fulfillClientLicenseAtomically = async ({
  db,
  clientUid,
  clientEmail,
  catalogItem,
  licenseTier,
  priceCents,
  currency,
  paymentProvider,
  paymentEnvironment,
  providerTransactionId
}) => {
  const safeTxId = String(providerTransactionId || "").trim();
  if (!safeTxId) {
    throw new HttpsError("invalid-argument", "Missing providerTransactionId.");
  }

  // Deterministic idempotency key derived from provider + transaction ID
  const idempotencyDocId = `${paymentProvider}_${safeTxId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  const orderRef = db.collection("client_orders").doc(idempotencyDocId);
  const entitlementId = `ent_${idempotencyDocId}`.slice(0, 120);
  const entitlementRef = db.collection("client_entitlements").doc(entitlementId);

  // Fetch client profile metadata if available
  let companyName = "";
  let resolvedEmail = clientEmail || "";
  try {
    const accSnap = await db.collection("client_accounts").doc(clientUid).get();
    if (accSnap.exists) {
      companyName = accSnap.data()?.companyName || "";
      resolvedEmail = resolvedEmail || accSnap.data()?.email || "";
    }
  } catch (err) {
    logger.warn("Client account metadata lookup notice:", err.message);
  }

  const slugBase = String(catalogItem.title || "ar")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28) || "ar";
  const launchSlug = `${slugBase}-${idempotencyDocId.slice(-6).toLowerCase()}`;

  const result = await db.runTransaction(async (tx) => {
    const existingOrder = await tx.get(orderRef);
    const existingEnt = await tx.get(entitlementRef);
    if (existingOrder.exists && existingEnt.exists) {
      return {
        alreadyFulfilled: true,
        order: { id: existingOrder.id, ...existingOrder.data() },
        entitlement: { id: existingEnt.id, ...existingEnt.data() }
      };
    }

    const nowTs = admin.firestore.FieldValue.serverTimestamp();
    const orderDoc = {
      id: orderRef.id,
      clientUid,
      clientEmail: resolvedEmail,
      companyName,
      items: [
        {
          catalogItemId: catalogItem.id,
          title: catalogItem.title || "AR Experience",
          licenseTier,
          priceCents
        }
      ],
      totalCents: priceCents,
      currency,
      paymentProvider,
      paymentEnvironment: paymentEnvironment === "sandbox" ? "sandbox" : "live",
      providerTransactionId: safeTxId,
      status: "paid",
      createdAt: nowTs,
      fulfilledAt: nowTs
    };

    const entitlementDoc = {
      id: entitlementRef.id,
      clientUid,
      catalogItemId: catalogItem.id,
      orderId: orderRef.id,
      licenseTier,
      status: "active",
      title: catalogItem.title || "AR Experience",
      thumbnailUrl: catalogItem.thumbnailUrl || "",
      previewModelUrl: catalogItem.previewModelUrl || "",
      sourceBatchId: catalogItem.sourceBatchId || "",
      arConfigSnapshot: catalogItem.arConfigSnapshot || {},
      mindTargetUrl: catalogItem.mindTargetUrl || "",
      markerImageUrl: catalogItem.markerImageUrl || "",
      launchSlug,
      brandLabel: "",
      purchasedAt: nowTs,
      updatedAt: nowTs
    };

    tx.set(orderRef, orderDoc, { merge: false });
    tx.set(entitlementRef, entitlementDoc, { merge: false });
    return {
      alreadyFulfilled: false,
      order: { ...orderDoc, createdAt: new Date().toISOString(), fulfilledAt: new Date().toISOString() },
      entitlement: { ...entitlementDoc, purchasedAt: new Date().toISOString() }
    };
  });

  return result;
};

exports.createClientLicensePaymentIntent = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Partner sign-in is required to purchase AR licenses.");
  }
  const { catalogItemId, licenseTier = "standard", paymentEnvironment = "live" } = request.data || {};
  const db = getAdminDb();
  const { item, tier, priceCents, currency } = await resolveServerCatalogPricing(db, catalogItemId, licenseTier);

  const stripeClient = getStripe();
  const intent = await stripeClient.paymentIntents.create({
    amount: priceCents,
    currency: currency.toLowerCase(),
    automatic_payment_methods: { enabled: true },
    description: `StarWeAR ${tier.toUpperCase()} License — ${item.title}`,
    metadata: {
      kind: "client_ar_license",
      clientUid: request.auth.uid,
      catalogItemId: item.id,
      licenseTier: tier,
      paymentEnvironment: paymentEnvironment === "sandbox" ? "sandbox" : "live"
    }
  });

  return {
    paymentIntentId: intent.id,
    clientSecret: intent.client_secret,
    amountCents: priceCents,
    currency,
    licenseTier: tier,
    catalogTitle: item.title
  };
});

exports.confirmClientLicenseOrder = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Partner sign-in is required to confirm license fulfillment.");
  }
  const {
    paymentIntentId,
    catalogItemId,
    licenseTier = "standard",
    paymentEnvironment = "live",
    sandboxSimulated = false
  } = request.data || {};

  const db = getAdminDb();
  const { item, tier, priceCents, currency } = await resolveServerCatalogPricing(db, catalogItemId, licenseTier);

  let verifiedTxId = String(paymentIntentId || "").trim();
  const isSandbox = paymentEnvironment === "sandbox";

  if (isSandbox && sandboxSimulated) {
    // Allow explicit sandbox fulfillment for partner checkout verification without live charges
    verifiedTxId = verifiedTxId || `pi_sandbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  } else {
    if (!verifiedTxId) {
      throw new HttpsError("invalid-argument", "Missing Stripe paymentIntentId.");
    }
    const stripeClient = getStripe();
    const intent = await stripeClient.paymentIntents.retrieve(verifiedTxId);
    if (!intent || intent.status !== "succeeded") {
      throw new HttpsError(
        "failed-precondition",
        `Payment intent is not succeeded (status: ${intent?.status || "unknown"}).`
      );
    }
    if (intent.metadata?.clientUid && intent.metadata.clientUid !== request.auth.uid) {
      throw new HttpsError("permission-denied", "Payment intent does not belong to this partner account.");
    }
    if (Number(intent.amount_received || intent.amount) < priceCents) {
      throw new HttpsError("failed-precondition", "Payment amount does not match catalog license price.");
    }
  }

  const fulfilled = await fulfillClientLicenseAtomically({
    db,
    clientUid: request.auth.uid,
    clientEmail: request.auth.token?.email || "",
    catalogItem: item,
    licenseTier: tier,
    priceCents,
    currency,
    paymentProvider: "stripe",
    paymentEnvironment: isSandbox ? "sandbox" : "live",
    providerTransactionId: verifiedTxId
  });

  return {
    success: true,
    ...fulfilled
  };
});

exports.createClientLicensePayPalOrder = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Partner sign-in is required to create a PayPal license order.");
  }
  const {
    catalogItemId,
    licenseTier = "standard",
    successUrl,
    cancelUrl
  } = request.data || {};
  const db = getAdminDb();
  const { item, tier, priceCents, currency } = await resolveServerCatalogPricing(db, catalogItemId, licenseTier);
  const priceDollars = Number((priceCents / 100).toFixed(2));

  const ppResult = await createPayPalOrder({
    items: [
      {
        name: `${item.title} (${tier === "commercial" ? "Commercial" : "Standard"} AR License)`.slice(0, 120),
        price: priceDollars,
        quantity: 1
      }
    ],
    total: priceDollars,
    currency,
    successUrl: successUrl || "https://ttl44.com/portal/library",
    cancelUrl: cancelUrl || `https://ttl44.com/portal/collections/${item.id}`,
    orderDocId: `client_${request.auth.uid}_${item.id}_${tier}`
  });

  return {
    orderId: ppResult.id || ppResult.orderId,
    id: ppResult.id || ppResult.orderId,
    approvalUrl: ppResult.approvalUrl || null,
    amountCents: priceCents,
    currency,
    licenseTier: tier
  };
});

exports.captureClientLicensePayPalOrder = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Partner sign-in is required to capture a PayPal license order.");
  }
  const {
    orderId,
    catalogItemId,
    licenseTier = "standard",
    paymentEnvironment = "live",
    sandboxSimulated = false
  } = request.data || {};

  const db = getAdminDb();
  const { item, tier, priceCents, currency } = await resolveServerCatalogPricing(db, catalogItemId, licenseTier);
  const isSandbox = paymentEnvironment === "sandbox";

  let verifiedTxId = String(orderId || "").trim();
  if (isSandbox && sandboxSimulated) {
    verifiedTxId = verifiedTxId || `pp_sandbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  } else {
    if (!verifiedTxId) {
      throw new HttpsError("invalid-argument", "Missing PayPal orderId.");
    }
    const captureRes = await capturePayPalOrder({ orderId: verifiedTxId });
    const status = String(captureRes?.status || "").toUpperCase();
    if (status && status !== "COMPLETED" && status !== "APPROVED") {
      throw new HttpsError("failed-precondition", `PayPal capture did not complete (status: ${status}).`);
    }
  }

  const fulfilled = await fulfillClientLicenseAtomically({
    db,
    clientUid: request.auth.uid,
    clientEmail: request.auth.token?.email || "",
    catalogItem: item,
    licenseTier: tier,
    priceCents,
    currency,
    paymentProvider: "paypal",
    paymentEnvironment: isSandbox ? "sandbox" : "live",
    providerTransactionId: verifiedTxId
  });

  return {
    success: true,
    ...fulfilled
  };
});




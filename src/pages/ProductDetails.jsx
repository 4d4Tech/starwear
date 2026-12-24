import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { doc, getDoc, collection, getDocs } from 'firebase/firestore';
import { ref, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../firebase';
import Header from '../components/Header';
import ProductViewer from '../components/ProductViewer';
import WebGLErrorBoundary from '../components/WebGLErrorBoundary';
import Model3DThumbnail from '../components/Model3DThumbnail';
import { analyzeInteractionTimelinePolicy } from '../interactions/runtimePolicy';
import { useCart } from '../context/CartContext';
import { usePaymentEnvironment } from '../context/PaymentEnvironmentContext';
import './ProductDetails.css';

const STAGE_PRESETS = [
  { id: 'studio-dark', label: 'Studio Dark', icon: 'dark_mode' },
  { id: 'runway-rim', label: 'Runway Rim', icon: 'flare' },
  { id: 'daylight', label: 'Daylight', icon: 'light_mode' },
  { id: 'ar-shadow', label: 'AR Shadow', icon: 'contrast' }
];

const CAMERA_BOOKMARKS = [
  { id: 'front', label: 'Front', icon: 'person' },
  { id: 'detail', label: 'Detail', icon: 'zoom_in' },
  { id: 'back', label: 'Back', icon: '360' },
  { id: 'reset', label: 'Reset', icon: 'restart_alt' }
];

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL'];

function extractPreviewClips(animationConfig) {
  if (!animationConfig || typeof animationConfig !== 'object') return [];
  const clips = [];
  const seen = new Set();

  const pushClip = (targetKey, clip, index) => {
    const rawName = clip?.name || clip?.id || `Clip ${index + 1}`;
    const key = `${targetKey}::${rawName}`;
    if (seen.has(key)) return;
    seen.add(key);
    clips.push({
      id: key,
      targetKey,
      clipName: rawName,
      label: rawName
    });
  };

  if (animationConfig.targets && typeof animationConfig.targets === 'object') {
    Object.entries(animationConfig.targets).forEach(([targetKey, entry]) => {
      const targetClips = Array.isArray(entry?.clips) ? entry.clips : [];
      targetClips.forEach((clip, idx) => {
        if (clip && (clip.enabled !== false || clip.tracks?.length > 0 || clip.keyframes?.length > 0)) {
          pushClip(targetKey, clip, idx);
        }
      });
    });
  }

  if (Array.isArray(animationConfig.clips)) {
    animationConfig.clips.forEach((clip, idx) => {
      if (clip) {
        pushClip(clip.targetKey || 'model', clip, idx);
      }
    });
  }

  return clips;
}

function ProductDetails() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { isSandboxMode, activeGateway } = usePaymentEnvironment();

  // Resolve target asset ID from URL path or query string
  const routeAssetId = params.id || searchParams.get('id') || searchParams.get('batchId') || '';

  const [asset, setAsset] = useState(null);
  const [allAssets, setAllAssets] = useState([]);
  const [modelUrl, setModelUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [arConfig, setArConfig] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedSize, setSelectedSize] = useState('M');
  const [addedToast, setAddedToast] = useState(false);
  const [isPurchasing, setIsPurchasing] = useState(false);

  // Spatial stage inspection controls (read-only UI state)
  const [stagePreset, setStagePreset] = useState('studio-dark');
  const [activeCameraAngle, setActiveCameraAngle] = useState('front');
  const [cameraBookmark, setCameraBookmark] = useState(null);
  const [previewRequest, setPreviewRequest] = useState(null);
  const [activePreviewKey, setActivePreviewKey] = useState('default');
  const [viewerRetryCount, setViewerRetryCount] = useState(0);

  // Reset transient stage UI cleanly on route / asset change
  useEffect(() => {
    setActiveCameraAngle('front');
    setCameraBookmark(null);
    setPreviewRequest(null);
    setActivePreviewKey('default');
  }, [routeAssetId]);

  // 1. Fetch asset details & all inventory items
  useEffect(() => {
    let isMounted = true;

    async function loadAssetData() {
      setLoading(true);
      setError(null);

      try {
        // Fetch all assets for browsing strip
        const assetsSnap = await getDocs(collection(db, 'assets'));
        const assetList = assetsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (isMounted) setAllAssets(assetList);

        // Determine which asset to display
        let targetId = routeAssetId;
        if (!targetId && assetList.length > 0) {
          targetId = assetList[0].id;
        }

        if (!targetId) {
          if (isMounted) {
            setError('No pieces found in the collection yet.');
            setLoading(false);
          }
          return;
        }

        // Fetch target asset document
        let assetData = null;
        const assetDocRef = doc(db, 'assets', targetId);
        const assetSnap = await getDoc(assetDocRef);

        if (assetSnap.exists()) {
          assetData = { id: assetSnap.id, ...assetSnap.data() };
        } else {
          // Fallback to batches collection if id refers to a batch
          const batchDocRef = doc(db, 'batches', targetId);
          const batchSnap = await getDoc(batchDocRef);
          if (batchSnap.exists()) {
            assetData = { id: batchSnap.id, ...batchSnap.data() };
          }
        }

        if (!assetData) {
          if (isMounted) {
            setError(`Piece "${targetId}" could not be found.`);
            setLoading(false);
          }
          return;
        }

        // Extract fine-tuned AR transforms, lighting, motion, and interaction metadata
        const extractLighting = (data) => {
          if (!data || typeof data !== 'object') return {};
          const res = {};
          if (data.config && typeof data.config === 'object') Object.assign(res, data.config);
          if (data.arExperience?.config && typeof data.arExperience.config === 'object') {
            Object.assign(res, data.arExperience.config);
          }
          if (data.ar_config && typeof data.ar_config === 'object') {
            Object.assign(res, data.ar_config);
          }
          if (data.lighting && typeof data.lighting === 'object') Object.assign(res, data.lighting);
          if (data.lightingConfig && typeof data.lightingConfig === 'object') {
            Object.assign(res, data.lightingConfig);
          }
          if (data.portalConfig && typeof data.portalConfig === 'object') {
            res.portalConfig = data.portalConfig;
          }
          if (data.particleConfig && typeof data.particleConfig === 'object') {
            res.particleConfig = data.particleConfig;
          }
          if (Array.isArray(data.additionalGeometries)) {
            res.additionalGeometries = data.additionalGeometries;
          }
          if (Array.isArray(data.customModels)) res.customModels = data.customModels;
          if (Array.isArray(data.custom3DTexts)) res.custom3DTexts = data.custom3DTexts;
          if (Array.isArray(data.customLights)) res.customLights = data.customLights;
          if (Array.isArray(data.scatterLayers)) res.scatterLayers = data.scatterLayers;
          if (Array.isArray(data.ar_config?.additionalGeometries)) {
            res.additionalGeometries = data.ar_config.additionalGeometries;
          }
          if (Array.isArray(data.ar_config?.customModels)) {
            res.customModels = data.ar_config.customModels;
          }
          if (Array.isArray(data.ar_config?.custom3DTexts)) {
            res.custom3DTexts = data.ar_config.custom3DTexts;
          }
          if (Array.isArray(data.ar_config?.customLights)) {
            res.customLights = data.ar_config.customLights;
          }
          if (Array.isArray(data.ar_config?.scatterLayers)) {
            res.scatterLayers = data.ar_config.scatterLayers;
          }
          if (Array.isArray(data.config?.additionalGeometries)) {
            res.additionalGeometries = data.config.additionalGeometries;
          }
          if (Array.isArray(data.config?.customModels)) {
            res.customModels = data.config.customModels;
          }
          if (Array.isArray(data.config?.custom3DTexts)) {
            res.custom3DTexts = data.config.custom3DTexts;
          }
          if (Array.isArray(data.config?.customLights)) {
            res.customLights = data.config.customLights;
          }
          if (Array.isArray(data.config?.scatterLayers)) {
            res.scatterLayers = data.config.scatterLayers;
          }
          const keys = [
            'ambientColor', 'ambientIntensity',
            'dir1Color', 'dir1Intensity', 'dir1Position',
            'dir2Color', 'dir2Intensity', 'dir2Position',
            'rimColor', 'rimIntensity', 'rimPosition',
            'modelScale', 'modelPosition', 'modelRotation',
            'modelRotX', 'modelRotY', 'modelRotZ',
            'modelPosX', 'modelPosY', 'modelPosZ', 'modelRotSpeed',
            'matMetalness', 'matRoughness', 'matEmissive', 'matEmissiveIntensity',
            'matWireframe', 'matOpacity', 'meshOverrides', 'scatterLayers', 'customModels',
            'sceneGroups', 'animationConfig', 'riggingConfig', 'interactionsGraph', 'audioConfig'
          ];
          keys.forEach((k) => {
            if (data.ar_config?.[k] !== undefined && data.ar_config?.[k] !== null) {
              res[k] = data.ar_config[k];
            } else if (data[k] !== undefined && data[k] !== null) {
              res[k] = data[k];
            } else if (data.config?.[k] !== undefined && data.config?.[k] !== null) {
              res[k] = data.config[k];
            }
          });
          return res;
        };

        let mergedConfig = extractLighting(assetData);
        try {
          const bSnap = await getDoc(doc(db, 'batches', targetId));
          if (bSnap.exists()) {
            const bData = bSnap.data();
            const bLighting = extractLighting(bData);
            mergedConfig = {
              ...(mergedConfig || {}),
              ...bLighting,
              customLights:
                Array.isArray(bLighting.customLights) && bLighting.customLights.length > 0
                  ? bLighting.customLights
                  : Array.isArray(mergedConfig.customLights)
                  ? mergedConfig.customLights
                  : [],
              customModels:
                Array.isArray(bLighting.customModels) && bLighting.customModels.length > 0
                  ? bLighting.customModels
                  : Array.isArray(mergedConfig.customModels)
                  ? mergedConfig.customModels
                  : [],
              custom3DTexts:
                Array.isArray(bLighting.custom3DTexts) && bLighting.custom3DTexts.length > 0
                  ? bLighting.custom3DTexts
                  : Array.isArray(mergedConfig.custom3DTexts)
                  ? mergedConfig.custom3DTexts
                  : [],
              additionalGeometries:
                Array.isArray(bLighting.additionalGeometries) &&
                bLighting.additionalGeometries.length > 0
                  ? bLighting.additionalGeometries
                  : Array.isArray(mergedConfig.additionalGeometries)
                  ? mergedConfig.additionalGeometries
                  : [],
              scatterLayers:
                Array.isArray(bLighting.scatterLayers) && bLighting.scatterLayers.length > 0
                  ? bLighting.scatterLayers
                  : Array.isArray(mergedConfig.scatterLayers)
                  ? mergedConfig.scatterLayers
                  : [],
              sceneGroups:
                Array.isArray(bLighting.sceneGroups) && bLighting.sceneGroups.length > 0
                  ? bLighting.sceneGroups
                  : Array.isArray(bData?.sceneGroups) && bData.sceneGroups.length > 0
                  ? bData.sceneGroups
                  : Array.isArray(mergedConfig.sceneGroups)
                  ? mergedConfig.sceneGroups
                  : [],
              animationConfig:
                bData?.ar_config?.animationConfig ||
                bLighting.animationConfig ||
                bData?.animationConfig ||
                mergedConfig.animationConfig ||
                null,
              riggingConfig:
                bData?.ar_config?.riggingConfig ||
                bLighting.riggingConfig ||
                bData?.riggingConfig ||
                mergedConfig.riggingConfig ||
                null,
              interactionsGraph:
                bData?.ar_config?.interactionsGraph ||
                bLighting.interactionsGraph ||
                bData?.interactionsGraph ||
                mergedConfig.interactionsGraph ||
                null,
              audioConfig:
                bData?.ar_config?.audioConfig ||
                bLighting.audioConfig ||
                bData?.audioConfig ||
                mergedConfig.audioConfig ||
                null
            };
          }
        } catch (bErr) {
          if (import.meta.env.DEV) {
            console.warn('[ProductDetails] Batch config fetch notice:', bErr);
          }
        }

        // 2. Resolve 3D Model Download URL
        let resolvedModelUrl = '';
        if (assetData.gltf_file_path) {
          try {
            const gltfRef = ref(storage, assetData.gltf_file_path);
            resolvedModelUrl = await getDownloadURL(gltfRef);
          } catch (storageErr) {
            if (import.meta.env.DEV) {
              console.warn('[ProductDetails] Storage GLTF fetch notice:', storageErr);
            }
          }
        } else if (assetData.gltf_url || assetData.modelUrl) {
          resolvedModelUrl = assetData.gltf_url || assetData.modelUrl;
        }

        // 3. Resolve Video Layer Download URL
        let resolvedVideoUrl =
          assetData.video_url ||
          assetData.videoUrl ||
          mergedConfig.video_url ||
          mergedConfig.videoUrl ||
          '';
        const targetVideoPath = assetData.video_file_path || mergedConfig.video_file_path || '';
        if ((!resolvedVideoUrl || !resolvedVideoUrl.startsWith('http')) && targetVideoPath) {
          try {
            const videoRef = ref(storage, targetVideoPath);
            resolvedVideoUrl = await getDownloadURL(videoRef);
          } catch (vErr) {
            if (import.meta.env.DEV) {
              console.warn('[ProductDetails] Video layer fetch notice:', vErr);
            }
          }
        }

        if (isMounted) {
          setAsset(assetData);
          setArConfig(mergedConfig);
          setModelUrl(resolvedModelUrl);
          setVideoUrl(resolvedVideoUrl);
          setLoading(false);
        }
      } catch (err) {
        console.error('[ProductDetails] Error loading product details:', err);
        if (isMounted) {
          setError('Failed to load piece details: ' + err.message);
          setLoading(false);
        }
      }
    }

    loadAssetData();

    return () => {
      isMounted = false;
    };
  }, [routeAssetId]);

  // Read-only policy analysis for interaction states & motion clips (respects runtimePolicy.js)
  const interactionPolicy = useMemo(
    () => analyzeInteractionTimelinePolicy(arConfig?.interactionsGraph),
    [arConfig?.interactionsGraph]
  );

  const previewStates = useMemo(() => {
    const states = interactionPolicy?.graph?.states || [];
    return states
      .filter((st) => st && st.id && st.id !== 'default')
      .map((st) => ({
        id: st.id,
        key: `state:${st.id}`,
        name: st.name || st.id,
        targetKey: st.targetObjectUUID || 'scene'
      }));
  }, [interactionPolicy]);

  const previewClips = useMemo(() => {
    const rawClips = extractPreviewClips(arConfig?.animationConfig);
    return rawClips.map((clip) => ({
      ...clip,
      key: `clip:${clip.id}`,
      isTriggerGated:
        Boolean(interactionPolicy?.hasTimelineControlTrigger) ||
        Boolean(interactionPolicy?.triggerControlledTargets?.has(clip.targetKey))
    }));
  }, [arConfig?.animationConfig, interactionPolicy]);

  const totalInteractiveCount =
    previewStates.length + previewClips.length + (interactionPolicy?.graph?.rules?.filter((r) => r?.enabled !== false).length || 0);

  const posterUrl =
    asset?.thumbnailUrl ||
    asset?.thumbnail_url ||
    asset?.imageUrl ||
    asset?.image ||
    asset?.markerImageUrl ||
    '';

  const availableSizes = useMemo(() => {
    if (Array.isArray(asset?.sizes) && asset.sizes.length > 0) {
      return asset.sizes;
    }
    return DEFAULT_SIZES;
  }, [asset?.sizes]);

  const anchorIndicator = useMemo(() => {
    const hasMind = Boolean(asset?.mind_file_path || arConfig?.mind_file_path);
    const hasQrOrMarker = Boolean(
      asset?.markerImageUrl || asset?.qrCodeUrl || asset?.targetImageUrl || arConfig?.markerImageUrl
    );
    if (hasMind && hasQrOrMarker) return 'QR + .mind Target';
    if (hasMind) return '.mind Target';
    return 'QR + Target';
  }, [asset?.mind_file_path, asset?.markerImageUrl, asset?.qrCodeUrl, asset?.targetImageUrl, arConfig?.mind_file_path, arConfig?.markerImageUrl]);

  // Dev-only diagnostic breadcrumbs (Section 3)
  const handleModelReady = useCallback(
    ({ durationMs, meshCount }) => {
      if (import.meta.env.DEV) {
        console.debug(
          `[ProductPreview] batchId=${asset?.id || routeAssetId || 'default'} loaded in ${durationMs}ms (${meshCount} meshes)`
        );
      }
    },
    [asset?.id, routeAssetId]
  );

  const handleViewerWarning = useCallback(
    (warningMsg) => {
      if (import.meta.env.DEV) {
        console.warn(
          `[ProductPreview] batchId=${asset?.id || routeAssetId || 'default'} warning: ${warningMsg}`
        );
      }
    },
    [asset?.id, routeAssetId]
  );

  const handleSelectCameraBookmark = (angleId) => {
    setActiveCameraAngle(angleId === 'reset' ? 'front' : angleId);
    setCameraBookmark({ angle: angleId, nonce: Date.now() });
  };

  const handlePreviewState = (st) => {
    setActivePreviewKey(st.key);
    setPreviewRequest({
      type: 'state',
      id: st.id,
      targetKey: st.targetKey,
      nonce: Date.now()
    });
  };

  const handlePreviewClip = (clip) => {
    setActivePreviewKey(clip.key);
    setPreviewRequest({
      type: 'clip',
      targetKey: clip.targetKey,
      clipName: clip.clipName,
      nonce: Date.now()
    });
  };

  const handleResetPreview = () => {
    setActivePreviewKey('default');
    setPreviewRequest({ type: 'reset', nonce: Date.now() });
  };

  const handleAddToCart = () => {
    if (!asset) return;

    const price = asset.price !== undefined ? Number(asset.price) : 99.0;
    addToCart({
      id: asset.id,
      baseId: asset.id,
      name: (asset.name || asset.id).toUpperCase(),
      price,
      size: selectedSize,
      image: asset.thumbnailUrl || asset.imageUrl || asset.image || '',
      thumbnailUrl: asset.thumbnailUrl || '',
      modelUrl: modelUrl || asset.gltf_url || asset.modelUrl || asset.gltf_file_path || '',
      category: asset.category || 'Apparel',
      description: asset.description || ''
    });

    setAddedToast(true);
    setTimeout(() => setAddedToast(false), 4000);
  };

  const moreInventoryHandler = (id) => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    navigate(`/product/${id}`);
  };

  const assetPrice = asset?.price !== undefined ? Number(asset.price) : 99.0;
  const assetTitle = (asset?.name || asset?.id || 'DIGITAL PIECE').toUpperCase();

  // Send Sandbox Purchase directly for this product with its correct price
  const handleSandboxPurchase = async (preferredGateway = null) => {
    if (!asset || isPurchasing) return;
    setIsPurchasing(true);
    const targetGateway = preferredGateway || activeGateway;
    const itemPayload = {
      id: asset.id,
      name: assetTitle,
      price: assetPrice,
      quantity: 1,
      size: selectedSize,
      image: asset.imageUrl || asset.image || modelUrl || ''
    };

    try {
      if (targetGateway === 'stripe') {
        const { startDirectStripeCheckout } = await import('../services/stripeService');
        await startDirectStripeCheckout({
          items: [itemPayload],
          total: assetPrice,
          metadata: {
            assetId: asset.id,
            size: selectedSize,
            source: 'product_details_stripe_sandbox_btn'
          }
        });
      } else {
        const { startDirectPayPalCheckout } = await import('../services/paypalService');
        await startDirectPayPalCheckout({
          items: [itemPayload],
          total: assetPrice,
          metadata: {
            assetId: asset.id,
            size: selectedSize,
            source: 'product_details_paypal_sandbox_btn'
          }
        });
      }
    } catch (err) {
      console.error('Sandbox purchase failed:', err);
      alert(`Sandbox purchase error: ${err.message}`);
      setIsPurchasing(false);
    }
  };

  // Instant 1-Click Sandbox Test Purchase for this product
  const handleInstantSandboxPurchase = async (preferredGateway = null) => {
    if (!asset || isPurchasing) return;
    setIsPurchasing(true);
    const targetGateway = preferredGateway || activeGateway;
    const itemPayload = {
      id: asset.id,
      name: assetTitle,
      price: assetPrice,
      quantity: 1,
      size: selectedSize,
      image: asset.imageUrl || asset.image || modelUrl || ''
    };

    try {
      if (targetGateway === 'stripe') {
        const { executeInstantStripeSandboxPurchase } = await import('../services/stripeService');
        await executeInstantStripeSandboxPurchase({
          items: [itemPayload],
          total: assetPrice,
          metadata: {
            assetId: asset.id,
            size: selectedSize,
            source: 'product_details_stripe_instant_sandbox'
          }
        });
      } else {
        const { executeInstantSandboxPurchase } = await import('../services/paypalService');
        await executeInstantSandboxPurchase({
          items: [itemPayload],
          total: assetPrice,
          metadata: {
            assetId: asset.id,
            size: selectedSize,
            source: 'product_details_paypal_instant_sandbox'
          }
        });
      }
    } catch (err) {
      console.error('Instant sandbox purchase failed:', err);
      alert(`Instant sandbox error: ${err.message}`);
      setIsPurchasing(false);
    }
  };

  const hasMotionOrStates = previewStates.length > 0 || previewClips.length > 0;

  return (
    <div className="swp-page">
      <Header />

      <main className="swp-main">
        {/* Breadcrumb Navigation */}
        <nav className="swp-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Storefront</Link>
          <span aria-hidden="true">/</span>
          <Link to="/collections">Collections</Link>
          <span aria-hidden="true">/</span>
          <span className="swp-breadcrumb-current">{asset?.name || asset?.id || 'Piece'}</span>
        </nav>

        {/* Primary Two-Column Sticky Showcase */}
        <section className="swp-showcase-grid" aria-label="Product 3D Preview and Purchase">
          {/* ==============================================================
              LEFT COLUMN: STICKY SINGLE-CANVAS 3D SPATIAL STAGE
              ============================================================== */}
          <div className="swp-stage-column">
            <div className="swp-stage-frame">
              <WebGLErrorBoundary
                key={`${asset?.id || routeAssetId}-${viewerRetryCount}`}
                onError={() => handleViewerWarning('Outer WebGLErrorBoundary triggered fallback.')}
                fallback={({ retry }) => (
                  <div className="swp-webgl-fallback">
                    {posterUrl && (
                      <img
                        src={posterUrl}
                        alt={assetTitle}
                        className="swp-webgl-fallback-img"
                      />
                    )}
                    <h2 className="swp-webgl-fallback-title">3D Preview Paused</h2>
                    <p className="swp-webgl-fallback-copy">
                      Your browser paused 3D graphics resources. Click below to restore the
                      interactive view.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setViewerRetryCount((c) => c + 1);
                        retry();
                      }}
                      className="swp-btn swp-btn--ar"
                      style={{ width: 'auto' }}
                    >
                      <span className="material-symbols-outlined text-base">refresh</span>
                      <span>Retry 3D Preview</span>
                    </button>
                  </div>
                )}
              >
                <ProductViewer
                  modelUrl={modelUrl}
                  videoUrl={videoUrl}
                  config={arConfig}
                  assetName={asset?.name || asset?.id || 'Digital Piece'}
                  assetId={asset?.id || ''}
                  stagePreset={stagePreset}
                  cameraBookmark={cameraBookmark}
                  previewRequest={previewRequest}
                  posterUrl={posterUrl}
                  onModelReady={handleModelReady}
                  onViewerWarning={handleViewerWarning}
                />
              </WebGLErrorBoundary>

              {/* Section 1.1: Lighting & Backdrop Preset Overlay Bar */}
              <div className="swp-stage-overlay-bottom">
                <div
                  className="swp-preset-bar"
                  role="group"
                  aria-label="Lighting and backdrop presets"
                >
                  {STAGE_PRESETS.map((preset) => {
                    const isActive = stagePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setStagePreset(preset.id)}
                        aria-pressed={isActive}
                        aria-label={`Switch stage lighting to ${preset.label}`}
                        className={`swp-preset-btn ${isActive ? 'swp-preset-btn--active' : ''}`}
                      >
                        <span className="material-symbols-outlined text-sm">{preset.icon}</span>
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Section 1.2: Camera Angle Bookmarks */}
            <div className="swp-stage-toolbar">
              <span className="swp-toolbar-label">
                <span className="material-symbols-outlined text-base">videocam</span>
                <span>Camera Angles</span>
              </span>
              <div
                className="swp-pill-scroller"
                role="group"
                aria-label="Camera angle bookmarks"
              >
                {CAMERA_BOOKMARKS.map((bm) => {
                  const isActive = bm.id !== 'reset' && activeCameraAngle === bm.id;
                  return (
                    <button
                      key={bm.id}
                      type="button"
                      onClick={() => handleSelectCameraBookmark(bm.id)}
                      aria-label={`Frame ${bm.label} camera angle`}
                      aria-pressed={bm.id !== 'reset' ? isActive : undefined}
                      className={`swp-angle-btn ${isActive ? 'swp-angle-btn--active' : ''}`}
                    >
                      <span className="material-symbols-outlined text-sm">{bm.icon}</span>
                      <span>{bm.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 1.3: Read-Only Interaction State & Clip Peek */}
            {hasMotionOrStates && (
              <div className="swp-peek-bar" aria-label="Preview motion and interactive states">
                <div className="swp-peek-header">
                  <span className="swp-peek-title">
                    <span className="material-symbols-outlined text-sm">animation</span>
                    <span>Preview Motion / State</span>
                  </span>
                  <span className="swp-peek-note">Read-only inspection</span>
                </div>

                <div className="swp-pill-scroller" role="group" aria-label="Interactive state and motion clips">
                  <button
                    type="button"
                    onClick={handleResetPreview}
                    aria-pressed={activePreviewKey === 'default'}
                    aria-label="Reset preview to default pose"
                    className={`swp-peek-chip ${
                      activePreviewKey === 'default' ? 'swp-peek-chip--active' : ''
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">restart_alt</span>
                    <span>Default Pose</span>
                  </button>

                  {previewStates.map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => handlePreviewState(st)}
                      aria-pressed={activePreviewKey === st.key}
                      aria-label={`Preview interactive state ${st.name}`}
                      className={`swp-peek-chip ${
                        activePreviewKey === st.key ? 'swp-peek-chip--active' : ''
                      }`}
                    >
                      <span className="material-symbols-outlined text-sm">auto_awesome</span>
                      <span>{st.name}</span>
                      <span className="swp-peek-badge">State</span>
                    </button>
                  ))}

                  {previewClips.map((clip) => (
                    <button
                      key={clip.key}
                      type="button"
                      onClick={() => handlePreviewClip(clip)}
                      aria-pressed={activePreviewKey === clip.key}
                      aria-label={`Preview motion clip ${clip.label}`}
                      className={`swp-peek-chip ${
                        activePreviewKey === clip.key ? 'swp-peek-chip--active' : ''
                      }`}
                    >
                      <span className="material-symbols-outlined text-sm">play_circle</span>
                      <span>{clip.label}</span>
                      <span className="swp-peek-badge">
                        {clip.isTriggerGated ? 'Trigger' : 'Motion'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ==============================================================
              RIGHT COLUMN: MERCHANDISING, CTAs, PARTNER BRIDGE & ACCORDION
              ============================================================== */}
          <div className="swp-details-column">
            <div className="swp-purchase-card">
              <div>
                <h1 className="swp-title">{loading ? 'Loading Piece...' : assetTitle}</h1>

                <div className="swp-price-row" style={{ marginTop: '0.75rem' }}>
                  <p className="swp-price">${assetPrice.toFixed(2)}</p>
                  {isSandboxMode ? (
                    <span className="swp-delivery-pill swp-delivery-pill--sandbox">
                      <span className="material-symbols-outlined text-xs">science</span>
                      <span>
                        {activeGateway === 'stripe'
                          ? 'Stripe Sandbox'
                          : activeGateway === 'both'
                          ? 'Multi-Gateway Sandbox'
                          : 'PayPal Sandbox'}
                      </span>
                    </span>
                  ) : (
                    <span className="swp-delivery-pill">
                      <span className="material-symbols-outlined text-xs">bolt</span>
                      <span>Instant WebAR Ready</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Section 2.1: AR Readiness Metadata Pill Row */}
              <div className="swp-readiness-strip" aria-label="AR readiness details">
                <span className="swp-meta-pill swp-meta-pill--ar">
                  <span className="material-symbols-outlined text-xs">view_in_ar</span>
                  <span>AR Ready • No App</span>
                </span>
                <span className="swp-meta-pill swp-meta-pill--anchor">
                  <span className="material-symbols-outlined text-xs">qr_code_2</span>
                  <span>{anchorIndicator}</span>
                </span>
                {videoUrl && (
                  <span className="swp-meta-pill swp-meta-pill--video">
                    <span className="material-symbols-outlined text-xs">play_circle</span>
                    <span>Video Layer</span>
                  </span>
                )}
                {totalInteractiveCount > 0 && (
                  <span className="swp-meta-pill swp-meta-pill--motion">
                    <span className="material-symbols-outlined text-xs">auto_awesome</span>
                    <span>
                      {totalInteractiveCount} Interactive{' '}
                      {totalInteractiveCount === 1 ? 'Moment' : 'Moments'}
                    </span>
                  </span>
                )}
              </div>

              <p className="swp-description">
                {loading
                  ? 'Retrieving spatial garment specifications...'
                  : asset?.description ||
                    'Designed to connect physical style with living 3D expression. Inspect every angle and finish above, then unlock the full augmented reality experience straight from your phone camera—no app download required.'}
              </p>

              {error && (
                <div className="swp-error-box" role="alert">
                  <span className="material-symbols-outlined text-base">error</span>
                  <span>{error}</span>
                </div>
              )}

              {/* Size / Fit Selection */}
              <div className="swp-size-section">
                <div className="swp-size-header">
                  <span>Select Size</span>
                  <span>{asset?.category || 'Phygital Apparel'}</span>
                </div>
                <div className="swp-size-grid" role="group" aria-label="Garment size selection">
                  {availableSizes.map((size) => {
                    const isSelected = selectedSize === size;
                    return (
                      <button
                        key={size}
                        type="button"
                        onClick={() => setSelectedSize(size)}
                        aria-pressed={isSelected}
                        className={`swp-size-btn ${isSelected ? 'swp-size-btn--active' : ''}`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 2.2: Clear CTA Hierarchy */}
              <div className="swp-cta-stack">
                <div className="swp-cta-primary-row">
                  {/* Primary Action: Buy Now or Sandbox Buy (Preserving existing commerce flows) */}
                  {isSandboxMode ? (
                    activeGateway === 'both' ? (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() => handleSandboxPurchase('stripe')}
                          disabled={loading || !asset || isPurchasing}
                          className="swp-btn swp-btn--stripe"
                          title="Send a Stripe Sandbox Purchase with this piece's exact price"
                        >
                          <span className="material-symbols-outlined text-base">credit_card</span>
                          <span>Stripe</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSandboxPurchase('paypal')}
                          disabled={loading || !asset || isPurchasing}
                          className="swp-btn swp-btn--paypal"
                          title="Send a PayPal Sandbox Purchase with this piece's exact price"
                        >
                          <span className="material-symbols-outlined text-base">
                            shopping_cart_checkout
                          </span>
                          <span>PayPal</span>
                        </button>
                      </div>
                    ) : activeGateway === 'stripe' ? (
                      <button
                        type="button"
                        onClick={() => handleSandboxPurchase('stripe')}
                        disabled={loading || !asset || isPurchasing}
                        className="swp-btn swp-btn--stripe"
                      >
                        <span className="material-symbols-outlined text-base">credit_card</span>
                        <span>
                          {isPurchasing
                            ? 'Connecting Stripe...'
                            : `Stripe Sandbox • $${assetPrice.toFixed(2)}`}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSandboxPurchase('paypal')}
                        disabled={loading || !asset || isPurchasing}
                        className="swp-btn swp-btn--paypal"
                      >
                        <span className="material-symbols-outlined text-base">
                          shopping_cart_checkout
                        </span>
                        <span>
                          {isPurchasing
                            ? 'Connecting PayPal...'
                            : `PayPal Sandbox • $${assetPrice.toFixed(2)}`}
                        </span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate(`/checkout?productId=${asset?.id}`)}
                      disabled={loading || !asset}
                      className="swp-btn swp-btn--buy"
                    >
                      <span className="material-symbols-outlined text-base">shopping_bag</span>
                      <span>Buy Now • ${assetPrice.toFixed(2)}</span>
                    </button>
                  )}

                  {/* Add to Cart */}
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={loading || !asset}
                    className="swp-btn swp-btn--cart"
                  >
                    <span className="material-symbols-outlined text-base">
                      {addedToast ? 'check_circle' : 'add_shopping_cart'}
                    </span>
                    <span>{addedToast ? 'Added to Cart' : 'Add to Cart'}</span>
                  </button>
                </div>

                {/* Secondary Action: Launch Live AR */}
                {asset?.id && (
                  <Link
                    to={`/ar/${asset.id}`}
                    className="swp-btn swp-btn--ar"
                    aria-label={`Launch Live AR experience for ${assetTitle}`}
                  >
                    <span className="material-symbols-outlined text-base">view_in_ar</span>
                    <span>Launch Live AR</span>
                  </Link>
                )}

                {/* Developer Sandbox 1-Click Test Links (Preserved for Sandbox Mode) */}
                {isSandboxMode && (
                  <div className="swp-sandbox-row">
                    <span>Developer Sandbox:</span>
                    {activeGateway === 'both' ? (
                      <div style={{ display: 'flex', gap: '0.85rem' }}>
                        <button
                          type="button"
                          onClick={() => handleInstantSandboxPurchase('stripe')}
                          disabled={loading || !asset || isPurchasing}
                          className="swp-sandbox-link"
                        >
                          <span className="material-symbols-outlined text-xs">bolt</span>
                          <span>Stripe 1-Click (${assetPrice.toFixed(2)})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInstantSandboxPurchase('paypal')}
                          disabled={loading || !asset || isPurchasing}
                          className="swp-sandbox-link swp-sandbox-link--amber"
                        >
                          <span className="material-symbols-outlined text-xs">bolt</span>
                          <span>PayPal 1-Click (${assetPrice.toFixed(2)})</span>
                        </button>
                      </div>
                    ) : activeGateway === 'stripe' ? (
                      <button
                        type="button"
                        onClick={() => handleInstantSandboxPurchase('stripe')}
                        disabled={loading || !asset || isPurchasing}
                        className="swp-sandbox-link"
                      >
                        <span className="material-symbols-outlined text-xs">bolt</span>
                        <span>Instant 1-Click Stripe Test (${assetPrice.toFixed(2)})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleInstantSandboxPurchase('paypal')}
                        disabled={loading || !asset || isPurchasing}
                        className="swp-sandbox-link swp-sandbox-link--amber"
                      >
                        <span className="material-symbols-outlined text-xs">bolt</span>
                        <span>Instant 1-Click PayPal Test (${assetPrice.toFixed(2)})</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Subtle Partner Licensing Bridge */}
            <Link to="/portal/collections" className="swp-partner-bridge">
              <span>Want interactive AR on your own brand&apos;s pieces?</span>
              <strong>Explore Partner Licensing →</strong>
            </Link>

            {/* Section 2.3: Accessible Native <details>/<summary> Accordion */}
            <div className="swp-accordion" aria-label="Experience, care, and sizing information">
              <details className="swp-accordion-item" open>
                <summary className="swp-accordion-summary">How the AR Experience Works</summary>
                <div className="swp-accordion-body">
                  <ol className="swp-accordion-list">
                    <li>
                      <strong>Scan the Graphic or QR:</strong> Point your phone camera at the
                      piece&apos;s print or tag—no app download or signup needed.
                    </li>
                    <li>
                      <strong>Unlock in Your Browser:</strong> Watch the 3D artwork, spatial
                      motion, and interactive moments come alive directly over the fabric.
                    </li>
                    <li>
                      <strong>Replay &amp; Share Anytime:</strong> Every piece stays connected to
                      its live Star weAR experience so friends can scan and connect wherever you
                      wear it.
                    </li>
                  </ol>
                </div>
              </details>

              <details className="swp-accordion-item">
                <summary className="swp-accordion-summary">Garment &amp; Print Care</summary>
                <div className="swp-accordion-body">
                  <ul className="swp-accordion-list">
                    <li>Turn inside out and machine wash cold on a gentle cycle.</li>
                    <li>Use mild detergent; avoid bleach or harsh fabric softeners.</li>
                    <li>
                      Hang dry or tumble dry low—keeping the artwork flat and crisp ensures fast,
                      reliable camera tracking scan after scan.
                    </li>
                    <li>Do not iron directly over the printed AR graphic or tracking marker.</li>
                  </ul>
                </div>
              </details>

              <details className="swp-accordion-item">
                <summary className="swp-accordion-summary">Sizing &amp; Fulfillment</summary>
                <div className="swp-accordion-body">
                  <ul className="swp-accordion-list">
                    <li>
                      Selected Fit: <strong>{selectedSize}</strong> ({availableSizes.join(' / ')}{' '}
                      available — relaxed streetwear silhouette).
                    </li>
                    <li>
                      Each order is paired with its verified Star weAR spatial batch record (ID:{' '}
                      <code>{asset?.id || '—'}</code>).
                    </li>
                    <li>
                      Digital WebAR preview is live immediately, with physical fulfillment details
                      and tracking confirmed at checkout.
                    </li>
                  </ul>
                </div>
              </details>
            </div>
          </div>
        </section>

        {/* More Pieces in the Collection Strip */}
        {allAssets.length > 1 && (
          <section className="swp-more-section" aria-label="More pieces in the collection">
            <div className="swp-more-header">
              <h2 className="swp-more-title">
                More Pieces in the Collection ({allAssets.length})
              </h2>
              <Link to="/collections" className="swp-more-link">
                View All Collections →
              </Link>
            </div>

            <div className="swp-more-strip">
              {allAssets.map((item) => {
                const isSelected = item.id === asset?.id;
                const itemPrice = item.price !== undefined ? Number(item.price) : 99.0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => moreInventoryHandler(item.id)}
                    aria-current={isSelected ? 'page' : undefined}
                    className={`swp-more-card ${isSelected ? 'swp-more-card--active' : ''}`}
                  >
                    <div className="swp-more-thumb">
                      <Model3DThumbnail
                        thumbnailUrl={item.thumbnailUrl || item.thumbnail_url}
                        modelUrl={item.gltf_url || item.modelUrl || item.gltf_file_path}
                        fallbackImageUrl={
                          item.thumbnailUrl || item.thumbnail_url || item.imageUrl || item.image
                        }
                        lightingConfig={item.ar_config || item.config}
                        category={item.category}
                        cleanName={item.name || item.id}
                        className="w-full h-full"
                        aspectRatio="aspect-square"
                        badge={false}
                        interactiveOnHover={false}
                      />
                    </div>
                    <div className="swp-more-name">{item.name || item.id}</div>
                    <div className="swp-more-price">${itemPrice.toFixed(2)}</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Public Footer (Storefront & Partner Routes Only) */}
      <footer className="swp-footer">
        <div className="swp-footer-brand">
          STAR <span>weAR</span>
        </div>
        <div className="swp-footer-links">
          <Link className="swp-footer-link" to="/">
            Storefront
          </Link>
          <Link className="swp-footer-link" to="/shop">
            Shop
          </Link>
          <Link className="swp-footer-link" to="/collections">
            Collections
          </Link>
          <Link className="swp-footer-link" to="/portal/collections">
            Partner Portal
          </Link>
          <Link className="swp-footer-link" to="/about">
            About
          </Link>
          <Link className="swp-footer-link" to="/contact">
            Contact
          </Link>
        </div>
        <div className="swp-footer-copy">© 2026 STAR WEAR. ALL RIGHTS RESERVED.</div>
      </footer>
    </div>
  );
}

export default ProductDetails;

import { useState, useEffect, useRef, useId, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import Header from '../components/Header';
import Model3DThumbnail from '../components/Model3DThumbnail';
import ProductViewer from '../components/ProductViewer';
import WebGLErrorBoundary from '../components/WebGLErrorBoundary';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { usePaymentEnvironment } from '../context/PaymentEnvironmentContext';
import {
  CATALOG_CATEGORIES,
  formatCents,
  getCategoryLabel,
  listPublishedCatalogItems
} from '../services/clientPortalService';
import './Collections.css';

const VIEW_TABS = [
  { id: 'all', label: 'All Collections', icon: 'apps' },
  { id: 'apparel', label: 'Phygital Apparel', icon: 'checkroom' },
  { id: 'partner', label: 'AR Partner Catalog', icon: 'view_in_ar' }
];

export default function Collections() {
  // Storefront Phygital Apparel state
  const [products, setProducts] = useState([]);
  const [apparelLoading, setApparelLoading] = useState(true);
  const [apparelError, setApparelError] = useState('');

  // B2B AR Partner Catalog state (loaded independently)
  const [partnerItems, setPartnerItems] = useState([]);
  const [partnerLoading, setPartnerLoading] = useState(true);
  const [partnerError, setPartnerError] = useState('');

  // Unified switcher, search & filters
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('NEWEST');
  const [activeApparelFilter, setActiveApparelFilter] = useState('ALL');
  const [activePartnerCategory, setActivePartnerCategory] = useState('all');

  // Shared single 3D Quick-Inspect modal state (at most one ProductViewer mounted)
  // Shape: { kind: 'partner' | 'apparel', id, title, categoryLabel, modelUrl, videoUrl, config, posterUrl, detailTo, ctaLabel, priceSummary }
  const [previewEntry, setPreviewEntry] = useState(null);
  const [cartToast, setCartToast] = useState('');

  const heroRef = useRef(null);
  const catalogAnchorRef = useRef(null);
  const previewDialogRef = useRef(null);
  const tabRefs = useRef([]);
  const dialogTitleId = useId();

  const { addToCart } = useCart();
  const { isClient } = useAuth();
  const { isSandboxMode, activeGateway } = usePaymentEnvironment();

  // Independent Firestore load: Phygital Apparel (`assets`)
  useEffect(() => {
    let cancelled = false;
    async function fetchApparelCollections() {
      setApparelLoading(true);
      setApparelError('');
      try {
        const snap = await getDocs(collection(db, 'assets'));
        const items = snap.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        if (!cancelled) {
          setProducts(items);
        }
      } catch (err) {
        console.error('[Collections] Error fetching phygital apparel:', err);
        if (!cancelled) {
          setApparelError('Unable to load phygital apparel drops right now.');
        }
      } finally {
        if (!cancelled) {
          setApparelLoading(false);
        }
      }
    }

    fetchApparelCollections();
    return () => {
      cancelled = true;
    };
  }, []);

  // Independent Firestore load: AR Partner Catalog (`ar_catalog_items`)
  useEffect(() => {
    let cancelled = false;
    async function fetchPartnerCatalog() {
      setPartnerLoading(true);
      setPartnerError('');
      try {
        const items = await listPublishedCatalogItems();
        if (!cancelled) {
          setPartnerItems(items);
        }
      } catch (err) {
        console.error('[Collections] Error fetching AR partner catalog:', err);
        if (!cancelled) {
          setPartnerError('Unable to load the AR partner catalog right now.');
        }
      } finally {
        if (!cancelled) {
          setPartnerLoading(false);
        }
      }
    }

    fetchPartnerCatalog();
    return () => {
      cancelled = true;
    };
  }, []);

  // Open/close native <dialog> via showModal() whenever previewEntry changes
  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (!dialog) return;

    if (previewEntry) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [previewEntry]);

  // Progressive fallback for light-dismiss (`closedby="any"`) on browsers without native closedBy
  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (!dialog || typeof HTMLDialogElement === 'undefined') return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e) => {
      const rect = dialog.getBoundingClientRect();
      return (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (e) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  // Smooth zero-rerender pointer spotlight inside hero banner
  const handleHeroPointerMove = (e) => {
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    el.style.setProperty('--mx', `${xPct}%`);
    el.style.setProperty('--my', `${yPct}%`);
  };

  const openPartnerPreview = (item) => {
    const standardCents = item.pricing?.standardLicenseCents || 4900;
    const commercialCents = item.pricing?.commercialLicenseCents || 14900;
    const currency = item.pricing?.currency || 'USD';
    setPreviewEntry({
      kind: 'partner',
      id: item.id,
      assetId: item.sourceBatchId || item.id,
      title: item.title,
      categoryLabel: `${getCategoryLabel(item.category)} • Partner AR Experience`,
      modelUrl:
        item.previewModelUrl ||
        item.arConfigSnapshot?.gltf_url ||
        item.arConfigSnapshot?.modelUrl ||
        '',
      videoUrl: item.arConfigSnapshot?.video_url || item.arConfigSnapshot?.videoUrl || '',
      config: item.arConfigSnapshot || {},
      posterUrl: item.thumbnailUrl || item.markerImageUrl || '',
      detailTo: `/portal/collections/${item.id}`,
      ctaLabel: 'View & License',
      priceSummary: `Standard ${formatCents(standardCents, currency)} / Commercial ${formatCents(
        commercialCents,
        currency
      )}`
    });
  };

  const openApparelPreview = (product) => {
    const price = product.price !== undefined ? Number(product.price) : 99.0;
    setPreviewEntry({
      kind: 'apparel',
      id: product.id,
      assetId: product.id,
      title: product.name || product.id,
      categoryLabel: `${product.category || 'Phygital Apparel'} • 3D Spatial Drop`,
      modelUrl:
        product.glb_url ||
        product.gltf_url ||
        product.model_url ||
        product.modelUrl ||
        product.gltf_file_path ||
        '',
      videoUrl: product.video_url || product.videoUrl || product.video_file_path || '',
      config: product.ar_config || product.config || {},
      posterUrl: product.thumbnailUrl || product.thumbnail_url || product.imageUrl || product.image || '',
      detailTo: `/product/${product.id}`,
      ctaLabel: 'Open Full Piece',
      priceSummary: `$${price.toFixed(2)} • Instant WebAR Ready`
    });
  };

  const handleClosePreview = () => {
    const dialog = previewDialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      setPreviewEntry(null);
    }
  };

  const handleDialogNativeClose = () => {
    setPreviewEntry(null);
  };

  const handleExplorePhygital = () => {
    setActiveTab('apparel');
    catalogAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectTab = (tabId, index) => {
    setActiveTab(tabId);
    const btn = tabRefs.current[index];
    if (btn && typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const handleTabKeyDown = (e, currentIndex) => {
    let nextIndex = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % VIEW_TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + VIEW_TABS.length) % VIEW_TABS.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = VIEW_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = VIEW_TABS[nextIndex];
      handleSelectTab(nextTab.id, nextIndex);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const handleAddToCart = (e, product) => {
    e.preventDefault();
    e.stopPropagation();
    const price = product.price !== undefined ? Number(product.price) : 99.0;
    addToCart({
      id: product.id,
      baseId: product.id,
      name: (product.name || product.id).toUpperCase(),
      price,
      size: 'M',
      image: product.thumbnailUrl || product.imageUrl || product.image || '',
      thumbnailUrl: product.thumbnailUrl || '',
      modelUrl:
        product.gltf_url ||
        product.modelUrl ||
        product.model_url ||
        product.glb_url ||
        product.gltf_file_path ||
        '',
      category: product.category || 'Apparel',
      description: product.description || ''
    });
    setCartToast(`Added "${product.name || product.id}" to cart!`);
    setTimeout(() => setCartToast(''), 3500);
  };

  const handleSandboxBuy = async (e, product) => {
    e.preventDefault();
    e.stopPropagation();
    const price = product.price !== undefined ? Number(product.price) : 99.0;
    const itemPayload = {
      id: product.id,
      name: (product.name || product.id).toUpperCase(),
      price,
      quantity: 1,
      size: 'M',
      image: product.imageUrl || product.image || ''
    };

    try {
      if (activeGateway === 'stripe') {
        const { startDirectStripeCheckout } = await import('../services/stripeService');
        await startDirectStripeCheckout({
          items: [itemPayload],
          total: price,
          metadata: {
            productId: product.id,
            source: 'collections_sandbox_btn'
          }
        });
      } else {
        const { startDirectPayPalCheckout } = await import('../services/paypalService');
        await startDirectPayPalCheckout({
          items: [itemPayload],
          total: price,
          metadata: {
            productId: product.id,
            source: 'collections_sandbox_btn'
          }
        });
      }
    } catch (err) {
      console.error('Collections sandbox error:', err);
      alert(`Sandbox purchase failed: ${err.message}`);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  // Filter & sort Phygital Apparel
  const sortedApparel = useMemo(() => {
    const filtered = products.filter((p) => {
      if (activeApparelFilter === 'WEBAR' && !p.mind_file_path) return false;
      if (activeApparelFilter === 'VIDEO' && !(p.video_url || p.videoUrl || p.video_file_path)) {
        return false;
      }
      if (normalizedQuery) {
        const haystack = `${p.name || ''} ${p.id || ''} ${p.category || ''} ${p.description || ''}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const priceA = a.price !== undefined ? Number(a.price) : 99.0;
      const priceB = b.price !== undefined ? Number(b.price) : 99.0;
      if (sortBy === 'PRICE_LOW') return priceA - priceB;
      if (sortBy === 'PRICE_HIGH') return priceB - priceA;
      return 0;
    });
  }, [products, activeApparelFilter, normalizedQuery, sortBy]);

  // Filter & sort AR Partner Catalog
  const sortedPartnerItems = useMemo(() => {
    const filtered = partnerItems.filter((item) => {
      if (activePartnerCategory !== 'all' && item.category !== activePartnerCategory) {
        return false;
      }
      if (normalizedQuery) {
        const tagStr = Array.isArray(item.tags) ? item.tags.join(' ') : '';
        const haystack = `${item.title || ''} ${item.description || ''} ${item.category || ''} ${tagStr}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const priceA = Number(a.pricing?.standardLicenseCents || 4900);
      const priceB = Number(b.pricing?.standardLicenseCents || 4900);
      if (sortBy === 'PRICE_LOW') return priceA - priceB;
      if (sortBy === 'PRICE_HIGH') return priceB - priceA;
      return 0;
    });
  }, [partnerItems, activePartnerCategory, normalizedQuery, sortBy]);

  // Pick a spotlight piece for the Hero Pedestal (static thumbnail + one-tap 3D modal)
  const spotlightPiece = useMemo(() => {
    const featuredPartner = partnerItems.find((i) => i.featured) || partnerItems[0];
    if (featuredPartner) {
      return {
        kind: 'partner',
        raw: featuredPartner,
        title: featuredPartner.title,
        subtitle: `${getCategoryLabel(featuredPartner.category)} • From ${formatCents(
          featuredPartner.pricing?.standardLicenseCents || 4900,
          featuredPartner.pricing?.currency || 'USD'
        )}`,
        thumbnailUrl: featuredPartner.thumbnailUrl,
        modelUrl:
          featuredPartner.previewModelUrl ||
          featuredPartner.arConfigSnapshot?.gltf_url ||
          featuredPartner.arConfigSnapshot?.modelUrl ||
          '',
        fallbackImageUrl: featuredPartner.thumbnailUrl || featuredPartner.markerImageUrl || '',
        lightingConfig: featuredPartner.arConfigSnapshot || null,
        category: featuredPartner.category || 'experiential'
      };
    }

    const featuredApparel =
      products.find((p) => p.thumbnailUrl || p.thumbnail_url || p.mind_file_path) || products[0];
    if (featuredApparel) {
      const price = featuredApparel.price !== undefined ? Number(featuredApparel.price) : 99.0;
      return {
        kind: 'apparel',
        raw: featuredApparel,
        title: featuredApparel.name || featuredApparel.id,
        subtitle: `Phygital Drop • $${price.toFixed(2)}`,
        thumbnailUrl: featuredApparel.thumbnailUrl || featuredApparel.thumbnail_url,
        modelUrl:
          featuredApparel.glb_url ||
          featuredApparel.model_url ||
          featuredApparel.modelUrl ||
          featuredApparel.gltf_file_path ||
          '',
        fallbackImageUrl:
          featuredApparel.thumbnailUrl ||
          featuredApparel.thumbnail_url ||
          featuredApparel.imageUrl ||
          featuredApparel.image ||
          '',
        lightingConfig: featuredApparel.ar_config || featuredApparel.config || null,
        category: featuredApparel.category || 'Apparel'
      };
    }

    return null;
  }, [partnerItems, products]);

  const tabCounts = {
    all: sortedApparel.length + sortedPartnerItems.length,
    apparel: sortedApparel.length,
    partner: sortedPartnerItems.length
  };

  const showApparelBand = activeTab === 'all' || activeTab === 'apparel';
  const showPartnerBand = activeTab === 'all' || activeTab === 'partner';

  const webarCount = products.filter((p) => p.mind_file_path).length;
  const videoCount = products.filter((p) => p.video_url || p.videoUrl || p.video_file_path).length;

  return (
    <div className="swc-page">
      <div className="swc-atmosphere" aria-hidden="true" />
      <Header />

      {cartToast && (
        <div className="swc-toast" role="status" aria-live="polite">
          <span className="material-symbols-outlined text-sm">check_circle</span>
          <span>{cartToast}</span>
        </div>
      )}

      <main className="swc-main">
        {/* ================================================================
            SECTION 1: IMMERSIVE POINTER-LIT SPATIAL HERO + SPOTLIGHT PEDESTAL
            ================================================================ */}
        <section
          ref={heroRef}
          onPointerMove={handleHeroPointerMove}
          className="swc-hero"
          aria-label="Star weAR Spatial Collections Overview"
        >
          <div className="swc-hero-inner">
            <div>
              <div className="swc-eyebrow">
                <span className="swc-eyebrow-dot" aria-hidden="true" />
                <span>Spatial Streetwear &amp; Brand AR Ecosystem</span>
              </div>

              <h1 className="swc-hero-title">
                Wear the Art.
                <span className="swc-hero-title-accent">License the Space.</span>
              </h1>

              <p className="swc-hero-subcopy">
                Star weAR brings clothing, visual art, and brand identity into living 3D space.
                Step into limited phygital apparel designed to spark connection the moment a camera
                meets fabric—or license interactive AR experiences directly for your own brand,
                merchandise, and creative releases.
              </p>

              <div className="swc-hero-actions">
                <button
                  type="button"
                  onClick={handleExplorePhygital}
                  className="swc-btn-primary"
                >
                  <span className="material-symbols-outlined text-base">checkroom</span>
                  <span>Explore Phygital Drops</span>
                </button>

                <Link to="/portal/collections" className="swc-btn-partner">
                  <span className="material-symbols-outlined text-base">handshake</span>
                  <span>License AR for Your Brand</span>
                </Link>

                <Link
                  to={isClient ? '/portal/library' : '/portal/register'}
                  className="swc-hero-secondary-link"
                >
                  <span>{isClient ? 'Open My AR Library' : 'New partner? Create an account'}</span>
                  <span className="material-symbols-outlined text-base">arrow_forward</span>
                </Link>
              </div>
            </div>

            {/* Right: Floating Spatial Spotlight Pedestal (Static Thumbnail + 1-Tap 3D Modal) */}
            <div className="swc-hero-spotlight" aria-label="Featured Spatial Drop">
              <div className="swc-spotlight-stage">
                <div className="swc-orbital-ring" aria-hidden="true" />
                <div className="swc-spotlight-hud-top">
                  <span className="swc-hud-chip">
                    <span className="swc-eyebrow-dot" aria-hidden="true" />
                    <span>Featured Drop</span>
                  </span>
                  <span className="swc-hud-chip">3D + WebAR</span>
                </div>

                {spotlightPiece ? (
                  <div className="swc-spotlight-media-float">
                    <Model3DThumbnail
                      thumbnailUrl={spotlightPiece.thumbnailUrl}
                      modelUrl={spotlightPiece.modelUrl}
                      fallbackImageUrl={spotlightPiece.fallbackImageUrl}
                      lightingConfig={spotlightPiece.lightingConfig}
                      category={spotlightPiece.category}
                      cleanName={spotlightPiece.title}
                      className="w-full h-full"
                      badge={false}
                    />
                  </div>
                ) : (
                  <div className="swc-shimmer w-full h-full" />
                )}
              </div>

              {spotlightPiece && (
                <div className="swc-spotlight-meta">
                  <div style={{ minWidth: 0 }}>
                    <h2 className="swc-spotlight-name">{spotlightPiece.title}</h2>
                    <p className="swc-spotlight-sub">{spotlightPiece.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      spotlightPiece.kind === 'partner'
                        ? openPartnerPreview(spotlightPiece.raw)
                        : openApparelPreview(spotlightPiece.raw)
                    }
                    className="swc-spotlight-inspect-btn"
                    aria-label={`Inspect ${spotlightPiece.title} in 3D`}
                  >
                    <span className="material-symbols-outlined text-base">3d_rotation</span>
                    <span>Inspect 3D</span>
                  </button>
                </div>
              )}

              <div className="swc-hero-stat-row" aria-label="Live exhibition counts">
                <div className="swc-hero-stat">
                  <span className="swc-hero-stat-value">
                    {apparelLoading ? '—' : products.length}
                  </span>
                  <span className="swc-hero-stat-label">Phygital Pieces</span>
                </div>
                <div className="swc-hero-stat">
                  <span className="swc-hero-stat-value">
                    {partnerLoading ? '—' : partnerItems.length}
                  </span>
                  <span className="swc-hero-stat-label">AR Partner Drops</span>
                </div>
                <div className="swc-hero-stat">
                  <span className="swc-hero-stat-value">0 Apps</span>
                  <span className="swc-hero-stat-label">Instant WebAR</span>
                </div>
              </div>
            </div>
          </div>

          {/* Live Ecosystem Context Strip */}
          <div className="swc-context-strip" aria-label="Platform capabilities">
            <span className="swc-context-pill">
              <span className="material-symbols-outlined">qr_code_scanner</span>
              <span>WebAR Ready (No App Needed)</span>
            </span>
            <span className="swc-context-pill">
              <span className="material-symbols-outlined">3d_rotation</span>
              <span>Interactive 3D &amp; Motion</span>
            </span>
            <span className="swc-context-pill">
              <span className="material-symbols-outlined">verified</span>
              <span>Brand &amp; Creator Licensing</span>
            </span>
          </div>
        </section>

        {/* ================================================================
            SECTION 2: STICKY FROSTED-GLASS UNIFIED COLLECTION SWITCHER
            ================================================================ */}
        <section
          id="collections-catalog"
          ref={catalogAnchorRef}
          className="swc-catalog-anchor"
          aria-label="Star weAR Collections Catalog"
        >
          <div className="swc-switcher-bar">
            <div
              className="swc-tablist"
              role="tablist"
              aria-label="Browse collection categories"
            >
              {VIEW_TABS.map((tab, index) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`swc-tab-${tab.id}`}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => handleSelectTab(tab.id, index)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className="swc-tab"
                  >
                    <span className="material-symbols-outlined text-base">{tab.icon}</span>
                    <span>{tab.label}</span>
                    <span className="swc-tab-count">{tabCounts[tab.id]}</span>
                  </button>
                );
              })}
            </div>

            <div className="swc-controls-row">
              <div className="swc-search-wrap">
                <span className="material-symbols-outlined swc-search-icon" aria-hidden="true">
                  search
                </span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search pieces or AR scenes..."
                  aria-label="Search collections"
                  className="swc-search-input"
                />
              </div>

              <select
                id="swc-sort-select"
                aria-label="Sort collections"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="swc-sort-select"
              >
                <option value="NEWEST">Sort: Newest</option>
                <option value="PRICE_LOW">Price: Low to High</option>
                <option value="PRICE_HIGH">Price: High to Low</option>
              </select>
            </div>
          </div>

          <div role="tabpanel" aria-labelledby={`swc-tab-${activeTab}`}>
            {/* ------------------------------------------------------------
                BAND A: PHYGITAL APPAREL (Existing Storefront Collections)
                ------------------------------------------------------------ */}
            {showApparelBand && (
              <div className="swc-band" aria-label="Phygital Apparel Collections">
                <div className="swc-band-header">
                  <div>
                    <span className="swc-band-kicker">
                      <span className="material-symbols-outlined text-sm">checkroom</span>
                      <span>Wearable Drops • Consumer Storefront</span>
                    </span>
                    <h2 className="swc-band-title">Phygital Apparel</h2>
                    <p className="swc-band-desc">
                      Limited-edition garments paired with interactive 3D visuals and instant
                      camera-triggered WebAR experiences.
                    </p>
                  </div>
                  <div className="swc-controls-row">
                    {activeTab === 'all' && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('apparel')}
                        className="swc-band-link"
                      >
                        <span>Filter Apparel</span>
                        <span className="material-symbols-outlined text-sm">arrow_forward</span>
                      </button>
                    )}
                    <Link to="/shop" className="swc-band-link">
                      <span>Full Shop</span>
                      <span className="material-symbols-outlined text-sm">shopping_bag</span>
                    </Link>
                  </div>
                </div>

                {/* Apparel Sub-Filters */}
                <div className="swc-filter-row" role="group" aria-label="Filter phygital apparel">
                  <button
                    type="button"
                    onClick={() => setActiveApparelFilter('ALL')}
                    className={`swc-filter-chip ${
                      activeApparelFilter === 'ALL' ? 'swc-filter-chip--active' : ''
                    }`}
                  >
                    <span>All Digital Assets</span>
                    <span>({products.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveApparelFilter('WEBAR')}
                    className={`swc-filter-chip ${
                      activeApparelFilter === 'WEBAR' ? 'swc-filter-chip--active' : ''
                    }`}
                  >
                    <span>WebAR Targets</span>
                    <span>({webarCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveApparelFilter('VIDEO')}
                    className={`swc-filter-chip ${
                      activeApparelFilter === 'VIDEO' ? 'swc-filter-chip--active' : ''
                    }`}
                  >
                    <span>Video Textures</span>
                    <span>({videoCount})</span>
                  </button>
                </div>

                {apparelError && (
                  <div className="swc-error-banner" role="alert">
                    <span>{apparelError}</span>
                    <Link to="/shop" className="swc-band-link">
                      Visit Shop →
                    </Link>
                  </div>
                )}

                {apparelLoading ? (
                  <div className="swc-grid" aria-label="Loading phygital apparel">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="swc-skeleton-card">
                        <div className="swc-shimmer swc-shimmer-media" />
                        <div className="swc-shimmer swc-shimmer-line" />
                        <div className="swc-shimmer swc-shimmer-line swc-shimmer-line--short" />
                      </div>
                    ))}
                  </div>
                ) : sortedApparel.length === 0 ? (
                  <div className="swc-empty-card">
                    <span className="material-symbols-outlined text-4xl" style={{ color: '#a5b4fc' }}>
                      inventory_2
                    </span>
                    <h3 className="swc-empty-title">No Phygital Drops Found</h3>
                    <p className="swc-empty-copy">
                      {normalizedQuery
                        ? 'No wearable pieces match that search yet. Try clearing your filter or browsing the full shop.'
                        : 'New limited-edition wearable collections are currently in production. Explore the full shop or check back shortly.'}
                    </p>
                    <div className="swc-hero-actions">
                      {normalizedQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="swc-btn-outline"
                        >
                          Clear Search
                        </button>
                      )}
                      <Link to="/shop" className="swc-btn-primary">
                        <span className="material-symbols-outlined text-base">shopping_bag</span>
                        <span>Explore Shop</span>
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="swc-grid">
                    {sortedApparel.map((product) => {
                      const price = product.price !== undefined ? Number(product.price) : 99.0;
                      const hasVideo = Boolean(
                        product.video_url || product.videoUrl || product.video_file_path
                      );
                      const hasMind = Boolean(product.mind_file_path);

                      return (
                        <article key={product.id} className="swc-apparel-card swc-reveal-card">
                          <div className="swc-media-frame">
                            <div className="swc-reticle" aria-hidden="true" />
                            <Link to={`/product/${product.id}`} className="swc-media-link">
                              <Model3DThumbnail
                                thumbnailUrl={product.thumbnailUrl || product.thumbnail_url}
                                modelUrl={
                                  product.glb_url ||
                                  product.model_url ||
                                  product.modelUrl ||
                                  product.gltf_file_path
                                }
                                fallbackImageUrl={
                                  product.thumbnailUrl ||
                                  product.thumbnail_url ||
                                  product.imageUrl ||
                                  product.image
                                }
                                lightingConfig={product.ar_config || product.config}
                                category={product.category}
                                cleanName={product.name || product.id}
                                className="w-full h-full"
                                badge="3D PIECE"
                              />

                              <div className="swc-media-overlay">
                                <span className="swc-inspect-pill">
                                  <span>Inspect Piece</span>
                                  <span className="material-symbols-outlined text-sm">
                                    arrow_forward
                                  </span>
                                </span>
                              </div>
                            </Link>

                            <div className="swc-badge-stack">
                              {hasMind && (
                                <span className="swc-badge swc-badge--ar">AR Ready</span>
                              )}
                              {hasVideo && (
                                <span className="swc-badge swc-badge--video">Video</span>
                              )}
                            </div>
                          </div>

                          <div className="swc-card-body">
                            <div className="swc-card-meta-row">
                              <span className="swc-card-meta">ID: {product.id}</span>
                              <span className="swc-card-meta">
                                {product.category || 'Phygital'}
                              </span>
                            </div>

                            <Link to={`/product/${product.id}`} className="swc-card-title-link">
                              <h3 className="swc-card-title">{product.name || product.id}</h3>
                            </Link>

                            <div className="swc-card-footer">
                              <p className="swc-price">${price.toFixed(2)}</p>
                              <div className="swc-card-actions-inline">
                                <button
                                  type="button"
                                  onClick={() => openApparelPreview(product)}
                                  className="swc-quick-3d-btn"
                                  title={`Quick-inspect ${product.name || product.id} in 3D`}
                                  aria-label={`Quick-inspect ${product.name || product.id} in 3D`}
                                >
                                  <span className="material-symbols-outlined text-base">
                                    3d_rotation
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => handleAddToCart(e, product)}
                                  className="swc-vault-btn"
                                >
                                  + Vault
                                </button>
                                {isSandboxMode && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleSandboxBuy(e, product)}
                                    className="swc-sandbox-btn"
                                    title={`Send a ${
                                      activeGateway === 'stripe' ? 'Stripe' : 'PayPal'
                                    } Sandbox purchase for ${product.name || product.id}`}
                                  >
                                    <span className="material-symbols-outlined text-xs">
                                      shopping_cart_checkout
                                    </span>
                                    <span>Sandbox</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ------------------------------------------------------------
                BAND B: AR PARTNER CATALOG (Published `ar_catalog_items`)
                ------------------------------------------------------------ */}
            {showPartnerBand && (
              <div className="swc-band" aria-label="AR Partner Catalog">
                <div className="swc-band-header">
                  <div>
                    <span className="swc-band-kicker">
                      <span className="material-symbols-outlined text-sm">view_in_ar</span>
                      <span>B2B Licensing • Partner Portal</span>
                    </span>
                    <h2 className="swc-band-title">AR Partner Catalog</h2>
                    <p className="swc-band-desc">
                      Ready-to-launch interactive 3D and WebAR scenes built for apparel labels,
                      design studios, independent artists, and experiential campaigns.
                    </p>
                  </div>
                  <Link to="/portal/collections" className="swc-band-link">
                    <span>Open Partner Portal</span>
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </Link>
                </div>

                {/* Partner Category Filter Chips */}
                {partnerItems.length > 0 && (
                  <div
                    className="swc-filter-row"
                    role="group"
                    aria-label="Filter AR partner catalog by category"
                  >
                    {CATALOG_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActivePartnerCategory(cat.id)}
                        className={`swc-filter-chip ${
                          activePartnerCategory === cat.id
                            ? 'swc-filter-chip--partner-active'
                            : ''
                        }`}
                      >
                        <span className="material-symbols-outlined text-sm">{cat.icon}</span>
                        <span>{cat.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {partnerError && (
                  <div className="swc-error-banner" role="alert">
                    <span>{partnerError}</span>
                    <Link to="/portal/collections" className="swc-band-link">
                      Open Partner Portal →
                    </Link>
                  </div>
                )}

                {partnerLoading ? (
                  <div className="swc-grid" aria-label="Loading AR partner catalog">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="swc-skeleton-card">
                        <div className="swc-shimmer swc-shimmer-media" />
                        <div className="swc-shimmer swc-shimmer-line" />
                        <div className="swc-shimmer swc-shimmer-line swc-shimmer-line--short" />
                      </div>
                    ))}
                  </div>
                ) : sortedPartnerItems.length === 0 ? (
                  <div className="swc-empty-card">
                    <span
                      className="material-symbols-outlined text-4xl"
                      style={{ color: '#67e8f9' }}
                    >
                      view_in_ar
                    </span>
                    <h3 className="swc-empty-title">
                      {partnerItems.length === 0
                        ? 'New Licensable AR Collections Dropping Soon'
                        : 'No Matching AR Experiences Yet'}
                    </h3>
                    <p className="swc-empty-copy">
                      {partnerItems.length === 0
                        ? 'Our creative studio is curating the next wave of interactive 3D and WebAR experiences for apparel brands, studios, and artists. Open a partner account today to get early access.'
                        : 'Try adjusting your search or category filter to explore all published experiences in the Partner Portal.'}
                    </p>
                    <div className="swc-hero-actions">
                      {partnerItems.length === 0 ? (
                        <Link
                          to={isClient ? '/portal/library' : '/portal/register'}
                          className="swc-btn-partner"
                        >
                          <span className="material-symbols-outlined text-base">handshake</span>
                          <span>
                            {isClient ? 'Go to My AR Library' : 'Open a Partner Account'}
                          </span>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePartnerCategory('all');
                            setSearchQuery('');
                          }}
                          className="swc-btn-partner"
                        >
                          Show All Categories
                        </button>
                      )}
                      <Link to="/portal/collections" className="swc-btn-outline">
                        Visit Partner Portal
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="swc-grid">
                    {sortedPartnerItems.map((item) => {
                      const standardCents = item.pricing?.standardLicenseCents || 4900;
                      const commercialCents = item.pricing?.commercialLicenseCents || 14900;
                      const currency = item.pricing?.currency || 'USD';

                      return (
                        <article key={item.id} className="swc-partner-card swc-reveal-card">
                          <div className="swc-media-frame swc-media-frame--partner">
                            <div className="swc-reticle" aria-hidden="true" />
                            <Model3DThumbnail
                              thumbnailUrl={item.thumbnailUrl}
                              modelUrl={
                                item.previewModelUrl ||
                                item.arConfigSnapshot?.gltf_url ||
                                item.arConfigSnapshot?.modelUrl ||
                                ''
                              }
                              fallbackImageUrl={item.thumbnailUrl || item.markerImageUrl || ''}
                              lightingConfig={item.arConfigSnapshot || null}
                              category={item.category || 'experiential'}
                              cleanName={item.title}
                              className="w-full h-full"
                              badge="WEBAR READY"
                            />

                            <div className="swc-badge-stack">
                              {item.featured && (
                                <span className="swc-badge swc-badge--featured">Featured</span>
                              )}
                              <span className="swc-badge swc-badge--category">
                                {getCategoryLabel(item.category)}
                              </span>
                            </div>
                          </div>

                          <div className="swc-partner-body">
                            <h3 className="swc-partner-title">{item.title}</h3>
                            <p className="swc-partner-desc">
                              {item.description ||
                                'Interactive spatial WebAR experience ready to license for garments, packaging, prints, and live activations.'}
                            </p>

                            <div className="swc-pricing-strip">
                              <div>
                                <span className="swc-tier-label">Standard</span>
                                <span className="swc-tier-price">
                                  {formatCents(standardCents, currency)}
                                </span>
                              </div>
                              <div>
                                <span className="swc-tier-label">Commercial</span>
                                <span className="swc-tier-price swc-tier-price--commercial">
                                  {formatCents(commercialCents, currency)}
                                </span>
                              </div>
                            </div>

                            <div className="swc-partner-actions">
                              <button
                                type="button"
                                onClick={() => openPartnerPreview(item)}
                                className="swc-preview-btn"
                                aria-label={`Preview ${item.title} in 3D`}
                              >
                                <span className="material-symbols-outlined text-base">
                                  3d_rotation
                                </span>
                                <span>Preview 3D</span>
                              </button>

                              <Link
                                to={`/portal/collections/${item.id}`}
                                className="swc-license-btn"
                              >
                                <span>View &amp; License</span>
                                <span className="material-symbols-outlined text-sm">
                                  arrow_forward
                                </span>
                              </Link>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ================================================================
            SECTION 3: "EXTEND AR TO YOUR BRAND" SPATIAL SHOWCASE STRIP
            ================================================================ */}
        <section
          className="swc-partner-showcase"
          aria-label="Extend AR to Your Brand"
        >
          <div className="swc-showcase-header">
            <div>
              <div className="swc-eyebrow">
                <span className="material-symbols-outlined text-sm">auto_awesome</span>
                <span>For Design Studios, Artists, Creatives &amp; Apparel Brands</span>
              </div>
              <h2 className="swc-showcase-title">Extend AR to Your Brand</h2>
              <p className="swc-showcase-copy">
                Turn every garment, print, and package into an interactive moment of wonder.
                License curated spatial experiences built by the Star weAR team and launch them
                under your own label in minutes.
              </p>
            </div>

            <div className="swc-hero-actions">
              <Link to="/portal/collections" className="swc-btn-partner">
                <span>Browse Partner Catalog</span>
                <span className="material-symbols-outlined text-base">arrow_forward</span>
              </Link>
              <Link
                to={isClient ? '/portal/library' : '/portal/register'}
                className="swc-btn-outline"
              >
                <span>{isClient ? 'Open My AR Library' : 'Open a Partner Account'}</span>
              </Link>
            </div>
          </div>

          <div className="swc-steps-grid">
            <div className="swc-step-card swc-reveal-card">
              <div className="swc-step-top">
                <span className="swc-step-num">STEP 01</span>
                <span className="swc-step-icon">
                  <span className="material-symbols-outlined">view_in_ar</span>
                </span>
              </div>
              <h3 className="swc-step-title">Choose an AR Experience</h3>
              <p className="swc-step-copy">
                Browse curated, ready-to-launch 3D and interactive AR collections crafted by the
                Star weAR team, complete with live 3D inspection before you commit.
              </p>
            </div>

            <div className="swc-step-card swc-reveal-card">
              <div className="swc-step-top">
                <span className="swc-step-num">STEP 02</span>
                <span className="swc-step-icon">
                  <span className="material-symbols-outlined">collections_bookmark</span>
                </span>
              </div>
              <h3 className="swc-step-title">Add It to Your Personal AR Library</h3>
              <p className="swc-step-copy">
                License an experience directly into your partner account (
                <Link to="/portal/library" className="swc-step-inline-link">
                  My AR Library
                </Link>
                ) with clear Standard or Commercial usage rights and instant fulfillment.
              </p>
            </div>

            <div className="swc-step-card swc-reveal-card">
              <div className="swc-step-top">
                <span className="swc-step-num">STEP 03</span>
                <span className="swc-step-icon">
                  <span className="material-symbols-outlined">qr_code_2</span>
                </span>
              </div>
              <h3 className="swc-step-title">Bring Your Merch to Life</h3>
              <p className="swc-step-copy">
                Download your print-ready PNG/SVG QR code and tracking marker, place it onto your
                own garments, packaging, or prints, and let your audience scan straight from their
                phone camera.
              </p>
            </div>
          </div>

          {/* Section 3.1: Studio 44 Read-Only Roadmap Teaser */}
          <div className="swc-roadmap-callout" role="note" aria-label="Studio 44 Roadmap">
            <div className="swc-roadmap-left">
              <div className="swc-roadmap-icon" aria-hidden="true">
                <span className="material-symbols-outlined">deployed_code</span>
              </div>
              <div>
                <div className="swc-roadmap-heading">
                  <h3 className="swc-roadmap-title">Studio 44 — Spatial Creation Environment</h3>
                  <span className="swc-roadmap-pill">Future Partner Release</span>
                </div>
                <p className="swc-roadmap-copy">
                  Studio 44, Star weAR&apos;s spatial creation environment, is currently reserved
                  for our in-house design team and will open to select partners in a future
                  release.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ==================================================================
          SINGLE SHARED 3D QUICK-INSPECT MODAL (Native <dialog>)
          Mounts at most one ProductViewer inside WebGLErrorBoundary
          ================================================================== */}
      <dialog
        ref={previewDialogRef}
        className="swc-preview-dialog"
        {...{ closedby: 'any' }}
        aria-labelledby={dialogTitleId}
        onClose={handleDialogNativeClose}
      >
        <div className="swc-dialog-header">
          <div className="swc-dialog-title-wrap">
            <span className="swc-dialog-kicker">
              {previewEntry?.categoryLabel || 'Interactive 3D Quick-Inspect'}
            </span>
            <h1 id={dialogTitleId} className="swc-dialog-title">
              {previewEntry?.title || '3D Experience Preview'}
            </h1>
          </div>
          <button
            type="button"
            onClick={handleClosePreview}
            className="swc-dialog-close"
            aria-label="Close 3D preview"
            autoFocus
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="swc-dialog-stage">
          {previewEntry && (
            <WebGLErrorBoundary key={`${previewEntry.kind}-${previewEntry.id}`}>
              <ProductViewer
                modelUrl={previewEntry.modelUrl}
                videoUrl={previewEntry.videoUrl}
                config={previewEntry.config}
                assetName={previewEntry.title}
                assetId={previewEntry.assetId}
                posterUrl={previewEntry.posterUrl}
              />
            </WebGLErrorBoundary>
          )}
        </div>

        {previewEntry && (
          <div className="swc-dialog-footer">
            <p className="swc-dialog-hint">
              Drag to orbit • Scroll to zoom • <strong>{previewEntry.priceSummary}</strong>
            </p>
            <div className="swc-controls-row">
              <button
                type="button"
                onClick={handleClosePreview}
                className="swc-btn-outline"
              >
                Close
              </button>
              <Link
                to={previewEntry.detailTo}
                onClick={handleClosePreview}
                className="swc-btn-partner"
              >
                <span>{previewEntry.ctaLabel}</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </Link>
            </div>
          </div>
        )}
      </dialog>

      {/* Footer (Public & Partner Routes Only) */}
      <footer className="swc-footer">
        <div className="swc-footer-brand">
          STAR <span>weAR</span>
        </div>
        <div className="swc-footer-links">
          <Link className="swc-footer-link" to="/">
            Storefront
          </Link>
          <Link className="swc-footer-link" to="/shop">
            Shop
          </Link>
          <Link className="swc-footer-link" to="/collections">
            Collections
          </Link>
          <Link className="swc-footer-link" to="/portal/collections">
            Partner Portal
          </Link>
          <Link className="swc-footer-link" to="/about">
            About
          </Link>
          <Link className="swc-footer-link" to="/contact">
            Contact
          </Link>
        </div>
        <div className="swc-footer-copy">© 2026 STAR WEAR. ALL RIGHTS RESERVED.</div>
      </footer>
    </div>
  );
}

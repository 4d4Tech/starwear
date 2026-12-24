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

  // Unified switcher & filters
  const [activeTab, setActiveTab] = useState('all');
  const [sortBy, setSortBy] = useState('NEWEST');
  const [activeApparelFilter, setActiveApparelFilter] = useState('ALL');
  const [activePartnerCategory, setActivePartnerCategory] = useState('all');

  // Shared single 3D Quick-Inspect modal state (at most one ProductViewer mounted)
  const [previewItem, setPreviewItem] = useState(null);
  const [cartToast, setCartToast] = useState('');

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

  // Open/close native <dialog> via showModal() whenever previewItem changes
  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (!dialog) return;

    if (previewItem) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [previewItem]);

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

  const handleClosePreview = () => {
    const dialog = previewDialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      setPreviewItem(null);
    }
  };

  const handleDialogNativeClose = () => {
    setPreviewItem(null);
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

  // Filter & sort Phygital Apparel
  const sortedApparel = useMemo(() => {
    const filtered = products.filter((p) => {
      if (activeApparelFilter === 'WEBAR') return Boolean(p.mind_file_path);
      if (activeApparelFilter === 'VIDEO') {
        return Boolean(p.video_url || p.videoUrl || p.video_file_path);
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
  }, [products, activeApparelFilter, sortBy]);

  // Filter & sort AR Partner Catalog
  const sortedPartnerItems = useMemo(() => {
    const filtered = partnerItems.filter((item) => {
      if (activePartnerCategory === 'all') return true;
      return item.category === activePartnerCategory;
    });

    return [...filtered].sort((a, b) => {
      const priceA = Number(a.pricing?.standardLicenseCents || 4900);
      const priceB = Number(b.pricing?.standardLicenseCents || 4900);
      if (sortBy === 'PRICE_LOW') return priceA - priceB;
      if (sortBy === 'PRICE_HIGH') return priceB - priceA;
      return 0;
    });
  }, [partnerItems, activePartnerCategory, sortBy]);

  const tabCounts = {
    all: products.length + partnerItems.length,
    apparel: products.length,
    partner: partnerItems.length
  };

  const showApparelBand = activeTab === 'all' || activeTab === 'apparel';
  const showPartnerBand = activeTab === 'all' || activeTab === 'partner';

  const webarCount = products.filter((p) => p.mind_file_path).length;
  const videoCount = products.filter((p) => p.video_url || p.videoUrl || p.video_file_path).length;

  return (
    <div className="swc-page">
      <Header />

      {cartToast && (
        <div className="swc-toast" role="status" aria-live="polite">
          <span className="material-symbols-outlined text-sm">check_circle</span>
          <span>{cartToast}</span>
        </div>
      )}

      <main className="swc-main">
        {/* ================================================================
            SECTION 1: DUAL-AUDIENCE HERO ("Wear It" + "License It")
            ================================================================ */}
        <section className="swc-hero" aria-label="Star weAR Spatial Collections Overview">
          <div className="swc-hero-inner">
            <div>
              <div className="swc-eyebrow">
                <span className="material-symbols-outlined text-sm">view_in_ar</span>
                <span>Spatial Streetwear &amp; Brand AR Ecosystem</span>
              </div>

              <h1 className="swc-hero-title">
                Wear the Art.{' '}
                <span className="swc-hero-title-accent">License the Space.</span>
              </h1>

              <p className="swc-hero-subcopy">
                Star weAR brings clothing, visual art, and brand identity into living 3D space.
                Discover limited phygital apparel designed to spark connection the moment a camera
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

            <div className="swc-hero-stat-panel" aria-label="Collection Highlights">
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
                <span className="swc-hero-stat-label">Licensable AR Drops</span>
              </div>
              <div className="swc-hero-stat">
                <span className="swc-hero-stat-value">0 Apps</span>
                <span className="swc-hero-stat-label">Instant Mobile WebAR</span>
              </div>
              <div className="swc-hero-stat">
                <span className="swc-hero-stat-value">3D + AR</span>
                <span className="swc-hero-stat-label">Live Camera Ready</span>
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
            SECTION 2: UNIFIED COLLECTION SWITCHER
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
              <label htmlFor="swc-sort-select" className="swc-sort-label">
                Sort By
              </label>
              <select
                id="swc-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="swc-sort-select"
              >
                <option value="NEWEST">Newest</option>
                <option value="PRICE_LOW">Price: Low to High</option>
                <option value="PRICE_HIGH">Price: High to Low</option>
              </select>
            </div>
          </div>

          <div
            role="tabpanel"
            aria-labelledby={`swc-tab-${activeTab}`}
          >
            {/* ------------------------------------------------------------
                BAND A: PHYGITAL APPAREL (Existing Storefront Collections)
                ------------------------------------------------------------ */}
            {showApparelBand && (
              <div className="swc-band" aria-label="Phygital Apparel Collections">
                <div className="swc-band-header">
                  <div>
                    <span className="swc-band-kicker">Wearable Drops • Consumer Storefront</span>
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
                    <span className="material-symbols-outlined text-4xl">inventory_2</span>
                    <h3 className="swc-empty-title">No Phygital Drops Found</h3>
                    <p className="swc-empty-copy">
                      New limited-edition wearable collections are currently in production. Explore
                      the full shop or check back shortly.
                    </p>
                    <Link to="/shop" className="swc-btn-primary">
                      <span className="material-symbols-outlined text-base">shopping_bag</span>
                      <span>Explore Shop</span>
                    </Link>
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
                        <article key={product.id} className="swc-apparel-card">
                          <Link to={`/product/${product.id}`} className="swc-card-link">
                            <div className="swc-media-frame">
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
                                badge="3D ASSET"
                              />

                              <div className="swc-media-overlay">
                                <span className="swc-inspect-pill">
                                  <span>Inspect in 3D</span>
                                  <span className="material-symbols-outlined text-sm">
                                    arrow_forward
                                  </span>
                                </span>
                              </div>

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
                              <span className="swc-card-meta">ID: {product.id}</span>
                              <h3 className="swc-card-title">{product.name || product.id}</h3>

                              <div className="swc-card-footer">
                                <p className="swc-price">${price.toFixed(2)}</p>
                                <div className="swc-card-actions-inline">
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
                                      <span>Sandbox Buy</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </Link>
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
                    <span className="swc-band-kicker">B2B Licensing • Partner Portal</span>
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
                      <div key={n} className="swc-skeleton-card swc-skeleton-card--dark">
                        <div className="swc-shimmer swc-shimmer-media" />
                        <div className="swc-shimmer swc-shimmer-line" />
                        <div className="swc-shimmer swc-shimmer-line swc-shimmer-line--short" />
                      </div>
                    ))}
                  </div>
                ) : sortedPartnerItems.length === 0 ? (
                  <div className="swc-empty-card swc-empty-card--dark">
                    <span
                      className="material-symbols-outlined text-4xl"
                      style={{ color: '#67e8f9' }}
                    >
                      view_in_ar
                    </span>
                    <h3 className="swc-empty-title">
                      {partnerItems.length === 0
                        ? 'New Licensable AR Collections Dropping Soon'
                        : 'No AR Experiences in This Category Yet'}
                    </h3>
                    <p className="swc-empty-copy">
                      {partnerItems.length === 0
                        ? 'Our creative studio is curating the next wave of interactive 3D and WebAR experiences for apparel brands, studios, and artists. Open a partner account today to get early access.'
                        : 'Try selecting another category or view all published experiences inside the Partner Portal.'}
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
                          onClick={() => setActivePartnerCategory('all')}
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
                        <article key={item.id} className="swc-partner-card">
                          <div className="swc-media-frame swc-media-frame--partner">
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
                                onClick={() => setPreviewItem(item)}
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
            SECTION 3: "EXTEND AR TO YOUR BRAND" PARTNER SHOWCASE STRIP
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
            <div className="swc-step-card">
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

            <div className="swc-step-card">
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

            <div className="swc-step-card">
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
              {previewItem
                ? `${getCategoryLabel(previewItem.category)} • Interactive 3D Quick-Inspect`
                : 'Interactive 3D Quick-Inspect'}
            </span>
            <h1 id={dialogTitleId} className="swc-dialog-title">
              {previewItem?.title || '3D Experience Preview'}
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
          {previewItem && (
            <WebGLErrorBoundary key={previewItem.id}>
              <ProductViewer
                modelUrl={
                  previewItem.previewModelUrl ||
                  previewItem.arConfigSnapshot?.gltf_url ||
                  previewItem.arConfigSnapshot?.modelUrl ||
                  ''
                }
                config={previewItem.arConfigSnapshot || {}}
                assetName={previewItem.title}
                assetId={previewItem.sourceBatchId || previewItem.id}
              />
            </WebGLErrorBoundary>
          )}
        </div>

        {previewItem && (
          <div className="swc-dialog-footer">
            <p className="swc-dialog-hint">
              Drag to orbit • Scroll to zoom • Standard{' '}
              <strong>
                {formatCents(
                  previewItem.pricing?.standardLicenseCents || 4900,
                  previewItem.pricing?.currency || 'USD'
                )}
              </strong>{' '}
              / Commercial{' '}
              <strong>
                {formatCents(
                  previewItem.pricing?.commercialLicenseCents || 14900,
                  previewItem.pricing?.currency || 'USD'
                )}
              </strong>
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
                to={`/portal/collections/${previewItem.id}`}
                onClick={handleClosePreview}
                className="swc-btn-partner"
              >
                <span>View &amp; License</span>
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

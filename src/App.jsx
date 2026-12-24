import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import StoreFront from './pages/StoreFront';
import Shop from './pages/Shop';
import ProductDetails from './pages/ProductDetails';
import Collections from './pages/Collections';
import Checkout from './pages/Checkout';
import ShoppingCart from './pages/ShoppingCart';
import OrderSuccess from './pages/OrderSuccess';
import AdminLayout from './components/AdminLayout';
import AdminAnalytics from './pages/AdminAnalytics';
import AdminDashboard from './pages/AdminDashboard';
import AdminInventory from './pages/AdminInventory';
import AdminOrders from './pages/AdminOrders';
import AdminSettings from './pages/AdminSettings';
import AdminModelTemplates from './pages/AdminModelTemplates';
import AdminTeam from './pages/AdminTeam';
import SeedDatabase from './pages/SeedDatabase';
import Studio4D4 from './pages/Studio4D4';
import About from './pages/About';
import Contact from './pages/Contact';
import ThumbnailSyncRunner from './pages/ThumbnailSyncRunner';

import ProtectedRoute from './components/ProtectedRoute';
import AdminLogin from './pages/AdminLogin';
import AdminDocumentation from './pages/AdminDocumentation';
import AdminArApiDocs from './pages/AdminArApiDocs';
import AdminArCatalog from './pages/AdminArCatalog';
import ClientProtectedRoute from './components/portal/ClientProtectedRoute';
import PortalLayout from './components/portal/PortalLayout';
import PortalLogin from './pages/portal/PortalLogin';
import PortalRegister from './pages/portal/PortalRegister';
import PortalDashboard from './pages/portal/PortalDashboard';
import PortalCollections from './pages/portal/PortalCollections';
import PortalCatalogDetail from './pages/portal/PortalCatalogDetail';
import PortalARLibrary from './pages/portal/PortalARLibrary';
import PortalAccount from './pages/portal/PortalAccount';

// Lazy load AR components to prevent aframe/mind-ar from polluting the global scope on other pages
const ARExperience = lazy(() => import('./pages/ARExperience'));
const ARTest = lazy(() => import('./pages/ARTest'));
const ARExperienceLauncher = lazy(() => import('./pages/ARExperienceLauncher'));

function App() {
  return (
    <Router>
      <Suspense fallback={<div className="flex h-screen items-center justify-center bg-slate-900 text-white">Loading...</div>}>
        <Routes>
          {/* Storefront Routes */}
          <Route path="/" element={<StoreFront />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/product" element={<Shop />} />
          <Route path="/product/:id" element={<ProductDetails />} />
          <Route path="/collections" element={<Collections />} />
          <Route path="/cart" element={<ShoppingCart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/success" element={<OrderSuccess />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/seed" element={<SeedDatabase />} />
          <Route path="/sync-thumbnails" element={<ThumbnailSyncRunner />} />
          <Route path="/ar/:batchId" element={<ARExperience />} />

          {/* Admin Login Portal */}
          <Route path="/admin/login" element={<AdminLogin />} />

          {/* Protected Routes - Restricted Strictly to Authenticated Admin Users */}
          <Route element={<ProtectedRoute />}>
            {/* Studio 4D4 Workspace */}
            <Route path="/studio44" element={<Studio4D4 />} />
            <Route path="/studio" element={<Studio4D4 />} />
            <Route path="/studio4d4" element={<Studio4D4 />} />

            {/* AR Calibration & Testing Suite */}
            <Route path="/ar-test" element={<ARTest />} />
            <Route path="/ar-test-live" element={<ARExperienceLauncher />} />

            {/* Admin Management Dashboard */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Navigate to="/admin/dashboard" replace />} />
              <Route path="dashboard" element={<AdminDashboard />} />
              <Route path="analytics" element={<AdminAnalytics />} />
              <Route path="inventory" element={<AdminInventory />} />
              <Route path="model-templates" element={<AdminModelTemplates />} />
              <Route path="templates" element={<AdminModelTemplates />} />
              <Route path="ar-catalog" element={<AdminArCatalog />} />
              <Route path="orders" element={<AdminOrders />} />
              <Route path="team" element={<AdminTeam />} />
              <Route path="roles" element={<AdminTeam />} />
              <Route path="settings" element={<AdminSettings />} />
              <Route path="docs" element={<AdminDocumentation />} />
              <Route path="documentation" element={<AdminDocumentation />} />
              <Route path="ar-api-docs" element={<AdminArApiDocs />} />
              <Route path="docs/ar-api" element={<AdminArApiDocs />} />
            </Route>
          </Route>

          {/* StarWeAR Client & Partner Portal Routes (Additive) */}
          <Route path="/portal/login" element={<PortalLogin />} />
          <Route path="/portal/register" element={<PortalRegister />} />
          <Route path="/portal" element={<PortalLayout />}>
            <Route path="collections" element={<PortalCollections />} />
            <Route path="collections/:id" element={<PortalCatalogDetail />} />
            <Route element={<ClientProtectedRoute />}>
              <Route index element={<PortalDashboard />} />
              <Route path="library" element={<PortalARLibrary />} />
              <Route path="account" element={<PortalAccount />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </Router>
  );
}

export default App;

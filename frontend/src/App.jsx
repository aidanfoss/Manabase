// src/App.jsx
import React, { useState, useRef, useEffect } from "react";
import { CubeIcon, FolderIcon, MoonIcon, MapPinIcon, BellIcon, ArrowPathRoundedSquareIcon, Bars3Icon, XMarkIcon, ChevronDownIcon, SparklesIcon } from "@heroicons/react/24/solid";

import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation, Link } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import LoginForm from "./components/LoginForm";
import BuilderView from "./components/BuilderView";
import PackageManager from "./components/PackageManager";
import Presets from "./components/Presets";
import OwnedCollection from "./components/OwnedCollection";
import WishlistHub from "./components/WishlistHub";
import WishlistOverlap from "./components/WishlistOverlap";
import TradelistManager from "./components/TradelistManager";
import DecksHub from "./components/DecksHub";
import DeckViewer from "./pages/DeckViewer";
import DeckUpdater from "./pages/DeckUpdater";
import AdminDashboard from "./pages/AdminDashboard";
import FriendsPage from "./pages/FriendsPage";
import { ToastProvider } from "./context/ToastContext";
import { ChatProvider, useChat } from "./context/ChatContext";
import ChatDrawer from "./components/chat/ChatDrawer";
import { api } from "./api/client";
import "./styles/nav-auth.css";
import "./styles/tabs.css";
import "./styles/doppelgang.css";
import "./styles/new-landing.css";
import Landing from "./pages/Landing";
import { WishlistProvider } from "./context/WishlistProvider";
import OnboardingModal from "./components/OnboardingModal";
import CookieConsentBanner from "./components/CookieConsentBanner";
import CookiePolicy from "./pages/CookiePolicy";
import RefundPolicy from "./pages/RefundPolicy";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsPage from "./pages/TermsPage";
import FAQ from "./pages/FAQ";
import NotFound from "./pages/NotFound";
import { initAnalytics, useRouteAnalytics } from "./utils/analytics";

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ChatProvider>
          <WishlistProvider>
            <Router>
              <AppContent />
            </Router>
          </WishlistProvider>
        </ChatProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

function AppContent() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [showLogin, setShowLogin] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [landcycles, setLandcycles] = useState([]);
  const [builderData, setBuilderData] = useState({ lands: [], nonlands: [] });
  const [userCollection, setUserCollection] = useState([]);
  const packageRef = useRef();

  useRouteAnalytics();

  useEffect(() => {
    initAnalytics();
  }, []);

  const [selected, setSelected] = useState({
    packages: new Set(),
    landcycles: new Set(),
    colors: new Set(),
  });

  // Load landcycles for presets
  React.useEffect(() => {
    const loadLandcycles = async () => {
      try {
        const res = await fetch('/api/landcycles');
        const contentType = res.headers.get("content-type");
        if (res.ok && contentType && contentType.includes("application/json")) {
          const data = await res.json();
          setLandcycles(data || []);
        } else if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch (error) {
        console.error('Failed to load landcycles:', error);
      }
    };
    loadLandcycles();
  }, []);

  // Check if onboarding needs to be shown for the current user
  React.useEffect(() => {
    if (user) {
      const userKey = `onboarding_seen_${user.id || user.username}`;
      if (!localStorage.getItem(userKey)) {
        // Show after a brief delay so the user lands in the app first
        const timer = setTimeout(() => {
          setShowOnboarding(true);
        }, 500);
        return () => clearTimeout(timer);
      }
    } else {
      setShowOnboarding(false);
    }
  }, [user]);

  const applyPreset = (preset) => {
    setSelected({
      packages: new Set(preset.packages || []),
      landcycles: new Set(Object.keys(preset.landCycles || {})),
      colors: new Set(),
    });
    navigate("/builder");
  };

  return (
    <>
      <header className="global-header-wrapper">
        <TopNav
          user={user}
          showLogin={showLogin}
          setShowLogin={setShowLogin}
        />
      </header>

      {showLogin && !user && (
        <div className="login-modal-overlay" onClick={() => setShowLogin(false)}>
          <div className="login-modal-content" onClick={(e) => e.stopPropagation()}>
            <button className="login-modal-close" onClick={() => setShowLogin(false)} aria-label="Close"><XMarkIcon aria-hidden="true" /></button>
            <LoginForm onSuccess={() => setShowLogin(false)} />
          </div>
        </div>
      )}

      {showOnboarding && user && (
        <OnboardingModal user={user} onClose={() => setShowOnboarding(false)} />
      )}

      <div className="main-viewport-content">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/builder" element={
            <BuilderView
              selected={selected}
              setSelected={setSelected}
              onSetMainScreen={() => navigate("/builder")}
              onDataLoaded={setBuilderData}
              userCollection={userCollection}
            />
          } />
          <Route path="/collection" element={<OwnedCollection onCollectionChanged={setUserCollection} />} />
          <Route path="/wishlist" element={<WishlistHub />} />
          <Route path="/alerts/wishlist-overlap" element={<WishlistOverlap />} />
          <Route path="/trade" element={<TradelistManager />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/decks" element={<DecksHub />} />
          <Route path="/decks/:deckId" element={<DeckViewer />} />
          <Route path="/updater" element={<DeckUpdater />} />
          <Route path="/presets" element={<Presets currentSelection={selected} onApplyPreset={applyPreset} landcycles={landcycles} />} />
          <Route path="/packages" element={<PackageManager ref={packageRef} />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/faq" element={<FAQ />} />
          <Route path="/cookie-policy" element={<CookiePolicy />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </div>

      <ChatDrawer />
      <CookieConsentBanner />
    </>
  );
}

const TEST_USERS = [
  { username: "DevUser", email: "dev@manabase.com" },
  { username: "TestUser1", email: "testuser1@example.com" },
  { username: "TestUser2", email: "testuser2@example.com" },
  { username: "TestUser3", email: "testuser3@example.com" },
  { username: "TestUser4", email: "testuser4@example.com" },
  { username: "TestUser5", email: "testuser5@example.com" },
  { username: "TestUser6", email: "testuser6@example.com" },
  { username: "TestUser7", email: "testuser7@example.com" },
  { username: "TestUser8", email: "testuser8@example.com" },
  { username: "TestUser9", email: "testuser9@example.com" }
];

function TopNav({ user, showLogin, setShowLogin }) {
  const { login, logout } = useAuth();
  const { unreadMessagesCount, pendingRequestsCount } = useChat();
  const navigate = useNavigate();
  const [tradeAlerts, setTradeAlerts] = useState(0);
  const [iouAlerts, setIouAlerts] = useState(0);
  const [wishlistAlerts, setWishlistAlerts] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const totalSocialAlerts = (unreadMessagesCount || 0) + (pendingRequestsCount || 0);
  const totalNotifications = tradeAlerts + iouAlerts + wishlistAlerts + totalSocialAlerts;

  const isTestUser = user && /^(DevUser|TestUser\d*)$/i.test(user.username);

  const currentTestIndex = isTestUser
    ? TEST_USERS.findIndex(u => u.username.toLowerCase() === user.username.toLowerCase())
    : -1;

  const nextTestUser = isTestUser
    ? TEST_USERS[(currentTestIndex + 1) % TEST_USERS.length]
    : TEST_USERS[0];

  const handleCycleUser = async () => {
    try {
      let res;
      if (nextTestUser.username === "DevUser") {
        try {
          res = await api.devLogin();
        } catch {
          res = await api.login({ email: nextTestUser.email, password: "password" });
        }
      } else {
        try {
          res = await api.login({ email: nextTestUser.email, password: "password" });
        } catch {
          res = await api.register({ email: nextTestUser.email, username: nextTestUser.username, password: "password" });
        }
      }

      if (res && res.token && res.user) {
        login(res);
        window.location.reload();
      }
    } catch (err) {
      console.error("Failed to cycle test user:", err);
      alert(`Could not switch to ${nextTestUser.username}`);
    }
  };

  React.useEffect(() => {
    if (!user) {
      setTradeAlerts(0);
      setIouAlerts(0);
      setWishlistAlerts(0);
      return;
    }
    const token = localStorage.getItem("token");
    if (!token) return;

    const fetchAlerts = () => {
      fetch("/api/trade/pending-count", {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (data && typeof data.count === 'number') {
            setTradeAlerts(data.count);
            setIouAlerts(data.iou_count || 0);
          }
        })
        .catch(err => {
          if (err.name !== 'TypeError') {
            console.error('Error fetching trade alerts:', err);
          }
        });

      fetch("/api/collection/wishlist/overlap", {
        headers: { Authorization: `Bearer ${token}` }
      })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (data && typeof data.count === 'number') {
            setWishlistAlerts(data.count);
          }
        })
        .catch(err => {
          if (err.name !== 'TypeError') {
            console.error('Error fetching wishlist alerts:', err);
          }
        });
    };

    fetchAlerts();
    const interval = setInterval(fetchAlerts, 30000);
    window.addEventListener("refreshAlerts", fetchAlerts);

    return () => {
      clearInterval(interval);
      window.removeEventListener("refreshAlerts", fetchAlerts);
    };
  }, [user]);

  const displayName = user?.username || user?.email || "Guest";
  const avatar = user?.avatar_url || `https://api.dicebear.com/7.x/identicon/svg?seed=${displayName}`;

  return (
    <>
      <nav className="top-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: '2rem' }}>
          <button className="logo-branding" onClick={() => navigate("/")} style={{ color: 'white', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
            <svg width="34" height="30" viewBox="0 0 38 34" aria-hidden="true">
              <rect x="14" y="3" width="20" height="28" rx="3" fill="none" stroke="var(--dg-copy)" strokeWidth="2.5" />
              <rect x="3" y="3" width="20" height="28" rx="3" fill="var(--dg-real)" />
            </svg>
            <span>Manabase</span>
          </button>

          <div className="desktop-nav-links" style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
            <Link className="nav-link" to="/wishlist" title="Proxies to print and real cards to trade for">Wishlist</Link>
            <Link className="nav-link" to="/trade">Trade</Link>
            <Link className="nav-link" to="/friends" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              Friends
              {totalSocialAlerts > 0 && (
                <span
                  style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    borderRadius: '10px',
                    padding: '1px 6px',
                    fontSize: '0.7rem',
                    fontWeight: 'bold',
                  }}
                >
                  {totalSocialAlerts}
                </span>
              )}
            </Link>
            <Link className="nav-link" to="/collection">Collection</Link>
            <Link className="nav-link" to="/decks">Decks</Link>
            <Link className="nav-link" to="/updater">Updater</Link>

            {(user?.email === "quantumaidan@gmail.com" || user?.email === "dev@manabase.com") && (
              <Link className="nav-link" style={{ color: '#fbbf24', fontWeight: 'bold' }} to="/admin">Admin</Link>
            )}

            <div className="nav-dropdown-container">
              <button className="nav-link dropdown-trigger" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
                Build <ChevronDownIcon style={{ width: '0.8em', height: '0.8em', marginLeft: '4px' }} />
              </button>
              <div className="nav-dropdown-menu">
                <Link className="nav-dropdown-item" to="/builder">
                  <CubeIcon className="dropdown-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '6px' }} /> Deckbuilder
                </Link>
                <Link className="nav-dropdown-item" to="/presets">
                  <MapPinIcon className="dropdown-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '6px' }} /> Land Presets
                </Link>
                <Link className="nav-dropdown-item" to="/packages">
                  <FolderIcon className="dropdown-icon" style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '6px' }} /> Custom Packages
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="nav-controls-right" style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div className="desktop-icons" style={{ display: 'flex', gap: '1rem', color: '#cbd5e1', fontSize: '1.2rem', cursor: 'pointer', alignItems: 'center' }}>
            <MoonIcon title="Toggle Dark Mode" style={{ width: '1.2em', height: '1.2em' }} />
            <MapPinIcon title="Pins" style={{ width: '1.2em', height: '1.2em' }} />
            <div className="nav-dropdown-container">
              <button className="nav-link dropdown-trigger" style={{ position: 'relative', display: 'flex', alignItems: 'center', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }} title="Notifications">
                <BellIcon style={{ width: '1.2em', height: '1.2em', color: '#cbd5e1' }} />
                {totalNotifications > 0 && (
                  <div style={{
                    position: 'absolute',
                    top: '-8px',
                    right: '-10px',
                    background: '#ef4444',
                    color: 'white',
                    borderRadius: '50%',
                    width: '18px',
                    height: '18px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.7rem',
                    fontWeight: 'bold'
                  }}>
                    {totalNotifications}
                  </div>
                )}
              </button>
              <div className="nav-dropdown-menu" style={{ right: 0, left: 'auto', minWidth: '220px', top: '100%' }}>
                {unreadMessagesCount > 0 && (
                  <Link className="nav-dropdown-item" to="/friends">
                    {unreadMessagesCount} unread message{unreadMessagesCount !== 1 ? 's' : ''}
                  </Link>
                )}
                {pendingRequestsCount > 0 && (
                  <Link className="nav-dropdown-item" to="/friends">
                    {pendingRequestsCount} friend request{pendingRequestsCount !== 1 ? 's' : ''}
                  </Link>
                )}
                {tradeAlerts > 0 && (
                  <Link className="nav-dropdown-item" to="/trade">
                    You have {tradeAlerts} pending trade{tradeAlerts !== 1 ? 's' : ''}
                  </Link>
                )}
                {iouAlerts > 0 && (
                  <Link className="nav-dropdown-item" to="/trade?tab=history">
                    {iouAlerts} IOU{iouAlerts !== 1 ? 's' : ''} to confirm
                  </Link>
                )}
                {wishlistAlerts > 0 && (
                  <Link className="nav-dropdown-item" to="/alerts/wishlist-overlap">
                    {wishlistAlerts} wishlist card{wishlistAlerts !== 1 ? 's' : ''} in your collection!
                  </Link>
                )}
                {totalNotifications === 0 && (
                  <div className="nav-dropdown-item" style={{ color: '#94a3b8', cursor: 'default' }}>
                    No new notifications
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="nav-profile desktop-profile" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {user ? (
              <>
                <button style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} onClick={logout} title="Log out">
                  <img src={avatar} alt="Profile" className="nav-avatar" />
                </button>
                {isTestUser && (
                  <button
                    className="cycle-user-btn"
                    onClick={handleCycleUser}
                    title={`Cycle to ${nextTestUser.username}`}
                  >
                    <ArrowPathRoundedSquareIcon style={{ width: '1.2em', height: '1.2em', verticalAlign: 'middle', marginRight: '4px' }} /> Switch: {nextTestUser.username}
                  </button>
                )}
              </>
            ) : (
              <button
                className="login-btn"
                onClick={() => setShowLogin((v) => !v)}
              >
                {showLogin ? "Close Login" : "Log in / Sign up"}
              </button>
            )}
          </div>

          <button className="mobile-menu-toggle" aria-label="Menu" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(!mobileMenuOpen)} style={{ cursor: 'pointer', color: 'white', background: 'none', border: 'none', display: 'none' }}>
            {mobileMenuOpen ? <XMarkIcon style={{ width: '2rem', height: '2rem' }} /> : <Bars3Icon style={{ width: '2rem', height: '2rem' }} />}
          </button>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div className="mobile-menu-overlay">
          <div className="mobile-menu-content">
            <Link className="mobile-nav-link" to="/" onClick={() => setMobileMenuOpen(false)}>Home</Link>
            <Link className="mobile-nav-link" to="/wishlist" onClick={() => setMobileMenuOpen(false)}>Wishlist</Link>
            <Link className="mobile-nav-link" to="/trade" onClick={() => setMobileMenuOpen(false)}>Trade</Link>
            <Link className="mobile-nav-link" to="/friends" onClick={() => setMobileMenuOpen(false)}>
              Friends {totalSocialAlerts > 0 ? `(${totalSocialAlerts})` : ""}
            </Link>
            <Link className="mobile-nav-link" to="/collection" onClick={() => setMobileMenuOpen(false)}>Collection</Link>
            <Link className="mobile-nav-link" to="/decks" onClick={() => setMobileMenuOpen(false)}>Decks</Link>
            <Link className="mobile-nav-link" to="/updater" onClick={() => setMobileMenuOpen(false)}>Deck Updater</Link>
            <Link className="mobile-nav-link" to="/builder" onClick={() => setMobileMenuOpen(false)}>Deckbuilder</Link>
            <Link className="mobile-nav-link" to="/presets" onClick={() => setMobileMenuOpen(false)}>Land Presets</Link>
            <Link className="mobile-nav-link" to="/packages" onClick={() => setMobileMenuOpen(false)}>Custom Packages</Link>

            {(user?.email === "quantumaidan@gmail.com" || user?.email === "dev@manabase.com") && (
              <Link className="mobile-nav-link" style={{ color: '#fbbf24' }} to="/admin" onClick={() => setMobileMenuOpen(false)}>Admin Dashboard</Link>
            )}

            <div className="mobile-nav-divider"></div>

            {user ? (
              <>
                <div className="mobile-profile-section">
                  <img src={avatar} alt="Profile" className="nav-avatar" />
                  <span className="mobile-nav-name">{displayName}</span>
                </div>
                <button className="mobile-action-btn" onClick={() => { logout(); setMobileMenuOpen(false); }}>Log out</button>
              </>
            ) : (
              <button className="mobile-action-btn" onClick={() => { setShowLogin(true); setMobileMenuOpen(false); }}>Log in / Sign up</button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

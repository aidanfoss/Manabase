// src/App.jsx
import React, { useState, useRef, useEffect } from "react";
import { CubeIcon, FolderIcon, MapPinIcon, BellIcon, ArrowPathRoundedSquareIcon, Bars3Icon, XMarkIcon, ChevronDownIcon, SparklesIcon, UserGroupIcon, Squares2X2Icon, ArrowRightOnRectangleIcon, ChatBubbleLeftRightIcon, RectangleStackIcon, Cog6ToothIcon, QuestionMarkCircleIcon } from "@heroicons/react/24/solid";
import FriendCodeChip from "./components/friends/FriendCodeChip";
import NavDropdown from "./components/nav/NavDropdown";
import Avatar from "./components/Avatar";

import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation, Link, NavLink } from "react-router-dom";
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
  const location = useLocation();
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
  const isAdmin = Boolean(user?.is_admin);
  const navClass = ({ isActive }) => `nav-link${isActive ? " active" : ""}`;
  const mobileClass = ({ isActive }) => `mobile-nav-link${isActive ? " active" : ""}`;
  const buildActive = ["/builder", "/presets", "/packages"].some((p) => location.pathname.startsWith(p));

  return (
    <>
      <nav className="top-nav">
        <div className="nav-left">
          <button className="logo-branding" onClick={() => navigate("/")} aria-label="Manabase home">
            <svg width="34" height="30" viewBox="0 0 38 34" aria-hidden="true">
              <rect x="14" y="3" width="20" height="28" rx="3" fill="none" stroke="var(--dg-copy)" strokeWidth="2.5" />
              <rect x="3" y="3" width="20" height="28" rx="3" fill="var(--dg-real)" />
            </svg>
            <span>Manabase</span>
          </button>

          <div className="desktop-nav-links">
            <NavLink className={navClass} to="/wishlist" title="Proxies to print and real cards to trade for">Wishlist</NavLink>
            <NavLink className={navClass} to="/trade">Trade</NavLink>
            <NavLink className={navClass} to="/friends">
              Friends
              {totalSocialAlerts > 0 && <span className="nav-badge" aria-label={`${totalSocialAlerts} new`}>{totalSocialAlerts}</span>}
            </NavLink>
            <NavLink className={navClass} to="/collection">Collection</NavLink>
            <NavLink className={navClass} to="/decks">Decks</NavLink>
            <NavLink className={navClass} to="/updater">Updater</NavLink>

            <NavDropdown
              triggerClassName={`nav-link dropdown-trigger${buildActive ? " active" : ""}`}
              trigger={<>Build <ChevronDownIcon className="nav-chevron" aria-hidden="true" /></>}
            >
              <NavLink className="nav-dropdown-item" to="/builder">
                <CubeIcon className="dropdown-icon" aria-hidden="true" /> Deckbuilder
              </NavLink>
              <NavLink className="nav-dropdown-item" to="/presets">
                <MapPinIcon className="dropdown-icon" aria-hidden="true" /> Land Presets
              </NavLink>
              <NavLink className="nav-dropdown-item" to="/packages">
                <FolderIcon className="dropdown-icon" aria-hidden="true" /> Custom Packages
              </NavLink>
            </NavDropdown>

            {isAdmin && (
              <NavLink className={({ isActive }) => `nav-link nav-link-admin${isActive ? " active" : ""}`} to="/admin">Admin</NavLink>
            )}
          </div>
        </div>

        <div className="nav-controls-right">
          {user && (
            <div className="desktop-icons">
              <NavDropdown
                align="right"
                label={totalNotifications > 0 ? `Notifications (${totalNotifications} new)` : "Notifications"}
                triggerClassName="nav-icon-btn dropdown-trigger"
                trigger={<>
                  <BellIcon className="nav-icon" aria-hidden="true" />
                  {totalNotifications > 0 && <span className="nav-badge nav-badge-floating">{totalNotifications}</span>}
                </>}
              >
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
                    {tradeAlerts} pending trade{tradeAlerts !== 1 ? 's' : ''}
                  </Link>
                )}
                {iouAlerts > 0 && (
                  <Link className="nav-dropdown-item" to="/trade?tab=history">
                    {iouAlerts} IOU{iouAlerts !== 1 ? 's' : ''} to confirm
                  </Link>
                )}
                {wishlistAlerts > 0 && (
                  <Link className="nav-dropdown-item" to="/alerts/wishlist-overlap">
                    {wishlistAlerts} wishlist card{wishlistAlerts !== 1 ? 's' : ''} already in your collection
                  </Link>
                )}
                {totalNotifications === 0 && (
                  <div className="nav-dropdown-empty">No new notifications</div>
                )}
              </NavDropdown>
            </div>
          )}

          <div className="nav-profile desktop-profile">
            {user ? (
              <>
                <NavDropdown
                  align="right"
                  label="Account menu"
                  triggerClassName="nav-avatar-btn dropdown-trigger"
                  trigger={<Avatar src={user.avatar_url} name={displayName} size={36} className="nav-avatar" />}
                >
                  <div className="nav-dropdown-header">
                    <Avatar src={user.avatar_url} name={displayName} size={40} className="nav-dropdown-header-avatar" />
                    <div className="nav-dropdown-header-text">
                      <span className="nav-dropdown-header-name">{displayName}</span>
                      {user.email && user.email !== displayName && (
                        <span className="nav-dropdown-header-label">{user.email}</span>
                      )}
                    </div>
                  </div>
                  <FriendCodeChip compact />
                  <div className="nav-dropdown-divider" role="separator" />
                  <Link className="nav-dropdown-item" to="/friends?tab=friends">
                    <UserGroupIcon className="dropdown-icon" aria-hidden="true" /> Friends
                    {pendingRequestsCount > 0 && <span className="nav-badge nav-dropdown-badge" aria-label={`${pendingRequestsCount} pending requests`}>{pendingRequestsCount}</span>}
                  </Link>
                  <Link className="nav-dropdown-item" to="/friends?tab=messages">
                    <ChatBubbleLeftRightIcon className="dropdown-icon" aria-hidden="true" /> Messages
                    {unreadMessagesCount > 0 && <span className="nav-badge nav-dropdown-badge" aria-label={`${unreadMessagesCount} unread`}>{unreadMessagesCount}</span>}
                  </Link>
                  <div className="nav-dropdown-divider" role="separator" />
                  <Link className="nav-dropdown-item" to="/collection">
                    <Squares2X2Icon className="dropdown-icon" aria-hidden="true" /> My collection
                  </Link>
                  <Link className="nav-dropdown-item" to="/decks">
                    <RectangleStackIcon className="dropdown-icon" aria-hidden="true" /> My decks
                  </Link>
                  <Link className="nav-dropdown-item" to="/wishlist?tab=settings">
                    <Cog6ToothIcon className="dropdown-icon" aria-hidden="true" /> Proxy settings
                  </Link>
                  <div className="nav-dropdown-divider" role="separator" />
                  <Link className="nav-dropdown-item" to="/faq">
                    <QuestionMarkCircleIcon className="dropdown-icon" aria-hidden="true" /> Help &amp; FAQ
                  </Link>
                  <button type="button" className="nav-dropdown-item nav-dropdown-danger" onClick={logout}>
                    <ArrowRightOnRectangleIcon className="dropdown-icon" aria-hidden="true" /> Log out
                  </button>
                </NavDropdown>
                {isTestUser && (
                  <button
                    className="cycle-user-btn"
                    onClick={handleCycleUser}
                    title={`Cycle to ${nextTestUser.username}`}
                  >
                    <ArrowPathRoundedSquareIcon className="nav-inline-icon" aria-hidden="true" /> Switch: {nextTestUser.username}
                  </button>
                )}
              </>
            ) : (
              <button
                className="login-btn"
                onClick={() => setShowLogin((v) => !v)}
              >
                {showLogin ? "Close" : "Log in / Sign up"}
              </button>
            )}
          </div>

          <button className="mobile-menu-toggle" aria-label={mobileMenuOpen ? "Close menu" : "Open menu"} aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
            {mobileMenuOpen ? <XMarkIcon className="mobile-menu-icon" aria-hidden="true" /> : <Bars3Icon className="mobile-menu-icon" aria-hidden="true" />}
          </button>
        </div>
      </nav>

      {mobileMenuOpen && (
        <div className="mobile-menu-overlay">
          <nav className="mobile-menu-content" aria-label="Main" onClick={(e) => { if (e.target.closest("a")) setMobileMenuOpen(false); }}>
            <NavLink className={mobileClass} to="/" end>Home</NavLink>
            <NavLink className={mobileClass} to="/wishlist">Wishlist</NavLink>
            <NavLink className={mobileClass} to="/trade">Trade</NavLink>
            <NavLink className={mobileClass} to="/friends">
              Friends {totalSocialAlerts > 0 && <span className="nav-badge">{totalSocialAlerts}</span>}
            </NavLink>
            <NavLink className={mobileClass} to="/collection">Collection</NavLink>
            <NavLink className={mobileClass} to="/decks">Decks</NavLink>
            <NavLink className={mobileClass} to="/updater">Updater</NavLink>
            <div className="mobile-nav-group-label">Build</div>
            <NavLink className={mobileClass} to="/builder">Deckbuilder</NavLink>
            <NavLink className={mobileClass} to="/presets">Land Presets</NavLink>
            <NavLink className={mobileClass} to="/packages">Custom Packages</NavLink>

            {isAdmin && (
              <NavLink className={({ isActive }) => `mobile-nav-link nav-link-admin${isActive ? " active" : ""}`} to="/admin">Admin</NavLink>
            )}

            <div className="mobile-nav-divider"></div>

            {user ? (
              <>
                <div className="mobile-profile-section">
                  <Avatar src={user.avatar_url} name={displayName} size={36} className="nav-avatar" />
                  <span className="mobile-nav-name">{displayName}</span>
                </div>
                <FriendCodeChip compact />
                <Link className="mobile-nav-link" to="/friends?tab=messages">
                  Messages {unreadMessagesCount > 0 && <span className="nav-badge">{unreadMessagesCount}</span>}
                </Link>
                <Link className="mobile-nav-link" to="/wishlist?tab=settings">Proxy settings</Link>
                <NavLink className={mobileClass} to="/faq">Help &amp; FAQ</NavLink>
                <button className="mobile-action-btn" onClick={() => { logout(); setMobileMenuOpen(false); }}>Log out</button>
              </>
            ) : (
              <button className="mobile-action-btn" onClick={() => { setShowLogin(true); setMobileMenuOpen(false); }}>Log in / Sign up</button>
            )}
          </nav>
        </div>
      )}
    </>
  );
}

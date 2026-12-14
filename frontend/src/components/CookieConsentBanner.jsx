// frontend/src/components/CookieConsentBanner.jsx
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';

export default function CookieConsentBanner() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // Check if the user has already consented or declined
    const consent = localStorage.getItem('cookie_consent');
    if (!consent) {
      setIsVisible(true);
    }
  }, []);

  const handleAccept = () => {
    localStorage.setItem('cookie_consent', 'accepted');
    setIsVisible(false);
  };

  const handleDecline = () => {
    localStorage.setItem('cookie_consent', 'declined');
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div
      role="dialog"
      aria-labelledby="cookie-banner-title"
      className="cookie-banner"
    >
      <div>
        <p id="cookie-banner-title">
          We use strictly necessary cookies to keep you logged in and ensure application security. For more details,
          please read our <Link to="/cookie-policy">Cookie Policy</Link> and <Link to="/privacy">Privacy Policy</Link>.
        </p>
      </div>
      <div className="cookie-banner-actions">
        <button
          type="button"
          className="cookie-banner-btn"
          onClick={handleDecline}
          aria-label="Decline Optional Cookies"
        >
          Decline Optional
        </button>
        <button
          type="button"
          className="cookie-banner-btn primary"
          onClick={handleAccept}
          aria-label="Accept Essential Cookies"
        >
          Got it
        </button>
      </div>
    </div>
  );
}

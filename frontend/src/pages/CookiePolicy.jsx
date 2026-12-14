// frontend/src/pages/CookiePolicy.jsx
import React from 'react';
import { Link } from 'react-router-dom';

export default function CookiePolicy() {
  return (
    <div className="static-page">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <h1>Cookie Policy</h1>
          <p>Last updated: October 8, 2026</p>
        </div>
      </header>

      <div className="static-page-body">
        <section>
          <h2>1. What Are Cookies</h2>
          <p>
            Cookies are small text files stored on your device when you visit a website. They are widely used to make websites work efficiently
            and provide reporting information to site operators.
          </p>
        </section>

        <section>
          <h2>2. How We Use Cookies</h2>
          <p>
            Manabase uses strictly necessary cookies and local storage tokens to maintain your session authentication, remember your preferences
            (such as dark mode and land cycles), and ensure application security. We do not use third-party tracking or advertising cookies.
          </p>
        </section>

        <section>
          <h2>3. Managing Cookies</h2>
          <p>
            You can control or delete cookies through your browser settings. Note that disabling essential session cookies may prevent you from
            logging in or using core features of Manabase.
          </p>
        </section>

        <section>
          <h2>4. Contact Us</h2>
          <p>
            If you have questions about our cookie usage, contact us at <a href="mailto:support@manabase.com">support@manabase.com</a>.
          </p>
        </section>

        <nav className="static-page-links" aria-label="Related pages">
          <Link to="/">Back to Home</Link>
          <Link to="/privacy">Privacy Policy</Link>
        </nav>
      </div>
    </div>
  );
}

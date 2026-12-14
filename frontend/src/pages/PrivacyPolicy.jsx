// frontend/src/pages/PrivacyPolicy.jsx
import React from 'react';
import { Link } from 'react-router-dom';

export default function PrivacyPolicy() {
  return (
    <div className="static-page">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <h1>Privacy Policy</h1>
          <p>Last updated: October 8, 2026</p>
        </div>
      </header>

      <div className="static-page-body">
        <section>
          <h2>1. Introduction</h2>
          <p>
            Welcome to Manabase ("we," "our," or "us"). We respect your privacy and are committed to protecting your personal data.
            This Privacy Policy explains how we collect, use, and safeguard your information when you use our web application and services.
          </p>
        </section>

        <section>
          <h2>2. Information We Collect</h2>
          <p>
            We may collect information you provide directly to us when creating an account, syncing decks (via Archidekt, Moxfield),
            managing your collection, or communicating with us. This includes your username, email address, authentication credentials,
            and deck lists or card inventories you input.
          </p>
        </section>

        <section>
          <h2>3. How We Use Your Information</h2>
          <p>
            We use the information we collect to provide, maintain, and improve our services, authenticate your sessions, sync your decks,
            calculate mana base recommendations, and facilitate community trading and wishlist features.
          </p>
        </section>

        <section>
          <h2>4. Data Security</h2>
          <p>
            We implement industry-standard security measures to protect your data from unauthorized access, alteration, disclosure, or destruction.
            However, no transmission over the internet is 100% secure.
          </p>
        </section>

        <section>
          <h2>5. Contact Us</h2>
          <p>
            If you have any questions about this Privacy Policy, please contact us at <a href="mailto:support@manabase.com">support@manabase.com</a>.
          </p>
        </section>

        <nav className="static-page-links" aria-label="Related pages">
          <Link to="/">Back to Home</Link>
          <Link to="/terms">View Terms of Service</Link>
        </nav>
      </div>
    </div>
  );
}

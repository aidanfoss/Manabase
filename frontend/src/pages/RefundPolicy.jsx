// frontend/src/pages/RefundPolicy.jsx
import React from 'react';
import { Link } from 'react-router-dom';

export default function RefundPolicy() {
  return (
    <div className="static-page">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <h1>Refund Policy</h1>
          <p>Last updated: October 8, 2026</p>
        </div>
      </header>

      <div className="static-page-body">
        <section>
          <h2>1. Digital Services Overview</h2>
          <p>
            Manabase is a free-to-use digital utility for Magic: The Gathering deckbuilding. For any optional donations or digital premium features
            (if introduced in the future), this policy outlines your rights regarding refunds and cancellations.
          </p>
        </section>

        <section>
          <h2>2. Subscription or Digital Purchases</h2>
          <p>
            Due to the immediate access nature of digital services, any future optional donations or premium subscriptions are generally non-refundable
            once access is granted. If you experience technical disruptions preventing your use of purchased features, please contact support within 14 days.
          </p>
        </section>

        <section>
          <h2>3. Exemptions & Exceptional Circumstances</h2>
          <p>
            Refunds requested due to billing errors or duplicated charges will be processed promptly upon verification (typically within 5-10 business days).
          </p>
        </section>

        <section>
          <h2>4. Contact for Billing Inquiries</h2>
          <p>
            Please direct all refund and billing inquiries to <a href="mailto:billing@manabase.com">billing@manabase.com</a>.
          </p>
        </section>

        <nav className="static-page-links" aria-label="Related pages">
          <Link to="/">Back to Home</Link>
          <Link to="/terms">Terms of Service</Link>
        </nav>
      </div>
    </div>
  );
}

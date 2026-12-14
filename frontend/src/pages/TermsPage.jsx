// frontend/src/pages/TermsPage.jsx
import React from 'react';
import { Link } from 'react-router-dom';

export default function TermsPage() {
  return (
    <div className="static-page">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <h1>Terms of Service</h1>
          <p>Last updated: October 8, 2026</p>
        </div>
      </header>

      <div className="static-page-body">
        <section>
          <h2>1. Acceptance of Terms</h2>
          <p>
            By accessing or using Manabase, you agree to be bound by these Terms of Service. If you do not agree to all of these terms,
            do not use our application or services.
          </p>
        </section>

        <section>
          <h2>2. Use of Service</h2>
          <p>
            Manabase provides deckbuilding, land calculation, proxy management, and collection tools for Magic: The Gathering.
            You agree to use the service only for lawful purposes and in accordance with these Terms.
          </p>
        </section>

        <section>
          <h2>3. Intellectual Property</h2>
          <p>
            Magic: The Gathering is a trademark of Wizards of the Coast LLC, a subsidiary of Hasbro, Inc. Manabase is unofficial Fan Content
            permitted under the Fan Content Policy. Card data, images, and symbols are copyright Wizards of the Coast.
          </p>
        </section>

        <section>
          <h2>4. Limitation of Liability</h2>
          <p>
            Manabase is provided on an "as is" and "as available" basis without warranties of any kind, whether express or implied.
            We do not guarantee uninterrupted availability or absolute accuracy of pricing and card data.
          </p>
        </section>

        <section>
          <h2>5. Changes to Terms</h2>
          <p>
            We reserve the right to modify or replace these Terms at any time. Continued use of Manabase after any changes constitutes
            acceptance of those changes.
          </p>
        </section>

        <nav className="static-page-links" aria-label="Related pages">
          <Link to="/">Back to Home</Link>
          <Link to="/privacy">View Privacy Policy</Link>
        </nav>
      </div>
    </div>
  );
}

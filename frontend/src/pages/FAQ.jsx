// frontend/src/pages/FAQ.jsx
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDownIcon } from '@heroicons/react/24/solid';

const FAQ_ITEMS = [
  {
    q: "How does Manabase calculate optimal mana bases?",
    a: "Manabase analyzes your deck's color requirements, mana curves, spell color symbols, and land cycles (fetch lands, shocks, duals, basics) using advanced probability heuristics and customizable land presets to ensure maximum color consistency."
  },
  {
    q: "Can I sync decks from Archidekt or Moxfield?",
    a: "Yes! Manabase includes built-in sync support for Archidekt and Moxfield decks so your collection, wishlists, and proxy orders stay automatically up to date."
  },
  {
    q: "How do proxy orders and wishlists work?",
    a: "You can manage your wishlist, track overlap with your physical inventory collection, and organize proxy orders cleanly for printing or order fulfillment."
  },
  {
    q: "Is Manabase free to use?",
    a: "Yes, Manabase core deckbuilding, collection management, and land calculation features are completely free to use."
  },
  {
    q: "Is Manabase affiliated with Wizards of the Coast?",
    a: "No. Manabase is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. Not approved/endorsed by WotC."
  }
];

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <div className="static-page">
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <h1>Frequently Asked Questions</h1>
          <p>Got questions about Manabase? We've got answers.</p>
        </div>
      </header>

      <div className="static-page-body">
        <div className="faq-list">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={idx} className="faq-item">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                >
                  <span>{item.q}</span>
                  <ChevronDownIcon aria-hidden="true" />
                </button>
                {isOpen && <p>{item.a}</p>}
              </div>
            );
          })}
        </div>

        <nav className="static-page-links" aria-label="Related pages">
          <Link to="/">Back to Home</Link>
          <Link to="/builder">Open Deckbuilder</Link>
        </nav>
      </div>
    </div>
  );
}

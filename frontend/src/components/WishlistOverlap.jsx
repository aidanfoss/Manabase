import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeftIcon, RectangleStackIcon } from "@heroicons/react/24/solid";
import Card from "./Card";
import { api } from "../api/client";
import "../styles/doppelgang.css";
import "../styles/tradelist.css";

export default function WishlistOverlap() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [overlappingCards, setOverlappingCards] = useState([]);

  useEffect(() => {
    let isMounted = true;
    
    const fetchOverlap = async () => {
      try {
        setLoading(true);
        const token = localStorage.getItem("token");
        if (!token) {
          throw new Error("You must be logged in to view alerts.");
        }
        
        // 1. Fetch overlap names (now includes source_decks) from our backend
        const res = await fetch("/api/collection/wishlist/overlap", {
          headers: { Authorization: `Bearer ${token}` }
        });
        
        if (!res.ok) {
          throw new Error("Failed to fetch overlap data");
        }
        
        const data = await res.json();
        
        if (!data.cards || data.cards.length === 0) {
          if (isMounted) setOverlappingCards([]);
          return;
        }

        // 2. Fetch full card details from Scryfall proxy cache
        const names = data.cards.map(c => c.name);
        const fullCardsMap = await api.getCardDetailsBatch(names);
        
        // Combine the objects for the UI
        const fullCards = data.cards.map(backendCard => {
          const details = fullCardsMap[backendCard.name] || {};
          return {
            name: backendCard.name,
            wishlist_qty: backendCard.wishlist_qty,
            owned_qty: backendCard.owned_qty,
            source_decks: backendCard.source_decks || [],
            ...details
          };
        });
        
        if (isMounted) setOverlappingCards(fullCards);
      } catch (err) {
        console.error("Error fetching wishlist overlap:", err);
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchOverlap();
    return () => { isMounted = false; };
  }, []);

  return (
    <>
      <header className="dg proxy-hero">
        <div className="proxy-hero-inner">
          <h1>Wishlist Overlap</h1>
          <p>
            These are cards on your Wishlist that you already own a copy of.
            The deck badge shows which synced deck added the card to your wishlist.
          </p>
        </div>
      </header>
      <div className="overlap-page">
        <button type="button" className="overlap-back" onClick={() => navigate(-1)}>
          <ArrowLeftIcon aria-hidden="true" />
          Back
        </button>

        {loading ? (
          <div className="overlap-message">Loading cards...</div>
        ) : error ? (
          <div className="overlap-message error" role="alert">{error}</div>
        ) : overlappingCards.length === 0 ? (
          <div className="overlap-message">None of the cards on your wishlist are in your collection.</div>
        ) : (
          <div className="grid">
            {overlappingCards.map((it) => (
              <Card key={it.name} item={it} imageOverlay={
                <div className="overlap-info">
                  <div className="overlap-counts">
                    <span>Wishlist: <strong>{it.wishlist_qty}</strong></span>
                    <span>Owned: <strong>{it.owned_qty}</strong></span>
                  </div>
                  <div className="overlap-decks">
                    {it.source_decks.length > 0 ? (
                      it.source_decks.map(deck => (
                        <span
                          key={deck.deck_id}
                          className="overlap-deck"
                          title={`This card was added to your wishlist by: ${deck.deck_name}`}
                        >
                          <RectangleStackIcon aria-hidden="true" />
                          <span>{deck.deck_name}</span>
                        </span>
                      ))
                    ) : (
                      <span className="overlap-deck">Manually added</span>
                    )}
                  </div>
                </div>
              } />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

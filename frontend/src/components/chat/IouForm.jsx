// frontend/src/components/chat/IouForm.jsx
import React, { useEffect, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/solid";
import { api } from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { useToast } from "../../context/ToastContext";
import "../../styles/iou.css";

const getImage = (card) => card.image_uris?.small || card.card_faces?.[0]?.image_uris?.small || null;
const getPrice = (card) => card.prices?.usd || card.prices?.usd_foil || null;

export default function IouForm({ friend, onClose }) {
  const { addSentMessage } = useChat();
  const { showToast } = useToast();

  const [direction, setDirection] = useState("given");
  const [amount, setAmount] = useState("");
  const [amountEdited, setAmountEdited] = useState(false);
  const [cardQuery, setCardQuery] = useState("");
  const [selectedCard, setSelectedCard] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const amountRef = useRef(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    amountRef.current?.focus();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Suggest cards while typing. A free-text name is fine too, so failures stay quiet.
  useEffect(() => {
    const query = cardQuery.trim();
    if (selectedCard || query.length < 2) {
      setSuggestions([]);
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const results = await api.getCardSearch(query);
        if (!stale) setSuggestions((results || []).slice(0, 5));
      } catch {
        if (!stale) setSuggestions([]);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [cardQuery, selectedCard]);

  const pickCard = (card) => {
    setSelectedCard(card);
    setCardQuery(card.name);
    setSuggestions([]);
    // Never overwrite a value the user typed themselves.
    const price = getPrice(card);
    if (!amountEdited) setAmount(price ? Number(price).toFixed(2) : "");
  };

  const value = Number(amount);
  const canSubmit = !saving && amount !== "" && value >= 0.01;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    try {
      const res = await api.logIou({
        partnerId: friend.id,
        direction,
        amount: value,
        cardName: cardQuery.trim() || null,
        cardSet: selectedCard?.set || null,
        cardCollectorNumber: selectedCard?.collector_number || null,
        cardImageUrl: selectedCard ? getImage(selectedCard) : null,
        notes: notes.trim() || null,
      });
      addSentMessage(res.message);
      window.dispatchEvent(new Event("iousChanged"));
      // A late response must not close a form opened since for someone else.
      if (mountedRef.current) onClose();
    } catch (err) {
      showToast(err.message || "Failed to log IOU.", "error");
      setSaving(false);
    }
  };

  return (
    <form
      className="iou-form"
      aria-label={`Log IOU with ${friend.username}`}
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        if (suggestions.length > 0) setSuggestions([]);
        else onClose();
      }}
    >
      <div className="iou-form-header">
        <strong>Log IOU</strong>
        <button type="button" className="iou-icon-btn" onClick={onClose} aria-label="Close IOU form">
          <XMarkIcon />
        </button>
      </div>

      <div className="iou-direction" role="group" aria-label="IOU direction">
        <button type="button" aria-pressed={direction === "given"} onClick={() => setDirection("given")}>
          I gave a card
          <small>{friend.username} owes me</small>
        </button>
        <button type="button" aria-pressed={direction === "received"} onClick={() => setDirection("received")}>
          I got a card
          <small>I owe {friend.username}</small>
        </button>
      </div>

      <label className="iou-field">
        <span>Value ($)</span>
        <input
          ref={amountRef}
          type="number"
          inputMode="decimal"
          min="0.01"
          max="100000"
          step="0.01"
          required
          placeholder="2.50"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setAmountEdited(e.target.value !== "");
          }}
        />
      </label>

      <label className="iou-field">
        <span>Card (optional)</span>
        <input
          type="text"
          autoComplete="off"
          maxLength={200}
          placeholder="Search or type a name"
          value={cardQuery}
          onChange={(e) => {
            setCardQuery(e.target.value);
            setSelectedCard(null);
          }}
        />
      </label>
      {suggestions.length > 0 && (
        <ul className="iou-suggestions" aria-label="Card suggestions">
          {suggestions.map((card) => (
            <li key={card.id || card.name}>
              <button type="button" onClick={() => pickCard(card)}>
                <span>{card.name}</span>
                {getPrice(card) && <span className="iou-muted">${getPrice(card)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="iou-field">
        <span>Note (optional)</span>
        <input
          type="text"
          maxLength={500}
          placeholder="Pulled from a pack"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      <p className="iou-muted">
        {direction === "given" ? `${friend.username} will owe you` : `You will owe ${friend.username}`}
        {value > 0 ? ` $${value.toFixed(2)}` : ""} once they confirm. Your collection is not changed.
      </p>

      <button type="submit" className="iou-btn primary" disabled={!canSubmit}>
        {saving ? "Logging..." : "Log IOU"}
      </button>
    </form>
  );
}

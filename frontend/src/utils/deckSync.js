import { api } from "../api/client";

const isMoxfield = (deck) => deck.source === "moxfield";

export const platformName = (deck) => (isMoxfield(deck) ? "Moxfield" : "Archidekt");

export const deckUrl = (deck) =>
  isMoxfield(deck)
    ? `https://www.moxfield.com/decks/${deck.deck_id}`
    : `https://archidekt.com/decks/${deck.deck_id}/`;

/** Pull a deck from its platform again, using the board choices saved on it. */
export const syncDeck = (deck) =>
  isMoxfield(deck) ? api.syncMoxfieldDeck(deck.deck_id) : api.syncArchidektDeck(deck.deck_id);

export const updateDeckOptions = (deck, options) =>
  isMoxfield(deck)
    ? api.updateMoxfieldDeckOptions(deck.deck_id, options)
    : api.updateArchidektDeckOptions(deck.deck_id, options);

/** One sentence on what a sync changed. */
export function describeSync({ added = 0, removed = 0, excluded = 0 } = {}) {
  const changes = added || removed ? `${added} added, ${removed} removed` : "No changes";
  return excluded ? `${changes}, ${excluded} kept off your lists.` : `${changes}.`;
}

export const BOARD_NAMES = { sideboard: "Sideboard", maybeboard: "Maybeboard and cuts" };

export function formatRelativeTime(dateString) {
  if (!dateString) return "Never";
  // SQLite timestamps are UTC but carry no zone, so the browser would read them as local time.
  const text = String(dateString);
  const date = new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(text) ? `${text.replace(" ", "T")}Z` : dateString);
  const minutes = Math.floor((Date.now() - date) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d ago` : date.toLocaleDateString();
}

import React from "react";
import { HandRaisedIcon, RectangleStackIcon } from "@heroicons/react/24/solid";

// Lists that mean "I still want this card", and what each says about the slot it fills.
// tradelist: the deck plays a proxy and wants a real copy. wishlist: the deck has no copy at all.
const WANT_LISTS = ["tradelist", "wishlist", "optional_proxies"];
const SLOT_LABELS = {
  tradelist: { text: "Proxied", tone: "is-proxy" },
  wishlist: { text: "Missing", tone: "is-new" },
  optional_proxies: { text: "Optional", tone: "" },
};

// Same key as the backend's cardKey: front face, lower case.
const cardKey = (name) => name.split(" // ")[0].trim().toLowerCase();

const sum = (items) => items.reduce((total, item) => total + item.quantity, 0);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function findOrigin(origins, cardName) {
  if (!origins || !cardName) return null;
  if (origins[cardName]) return origins[cardName];
  const key = cardKey(cardName);
  const match = Object.keys(origins).find((name) => cardKey(name) === key);
  return match ? origins[match] : null;
}

function getSummary({ wantsReal, wantsAny, origin, isProxy }) {
  if (wantsReal && isProxy && !wantsAny) {
    return "This copy is a proxy, so it won't upgrade the slots you've already proxied.";
  }
  if (wantsReal) return "A real copy would replace a proxy you're playing now.";
  if (wantsAny && origin.proxy_qty > 0) {
    return `Fills an empty slot. You already hold ${plural(origin.proxy_qty, "proxy", "proxies")} of this card elsewhere.`;
  }
  if (wantsAny) return "Fills an empty slot: you have no copy of this card, real or proxy, for it yet.";
  return "Only wanted as an optional proxy.";
}

/**
 * Explains why the current user wants a card they're looking at in a trade:
 * which synced decks ask for it, whether it replaces a proxy or fills an empty
 * slot, and what was added by hand. Renders nothing for cards the user doesn't want.
 */
export default function NeedReasons({ card, origins }) {
  const origin = findOrigin(origins, card?.card_name);
  if (!origin) return null;

  const decks = origin.decks.filter((d) => WANT_LISTS.includes(d.list_type));
  const byHand = WANT_LISTS
    .map((listType) => ({
      listType,
      quantity: Math.max(0, (origin.lists[listType] || 0) - sum(decks.filter((d) => d.list_type === listType))),
    }))
    .filter((row) => row.quantity > 0);
  if (decks.length === 0 && byHand.length === 0) return null;

  const wants = (listType) =>
    decks.some((d) => d.list_type === listType) || byHand.some((r) => r.listType === listType);
  const wantsReal = wants("tradelist");
  const wantsAny = wants("wishlist");
  const isProxy = Boolean(card.is_proxy) || card.list_type === "proxy";

  let pill = { text: "Optional proxy", tone: "" };
  if (wantsReal && !(isProxy && !wantsAny)) pill = { text: "Replaces a proxy", tone: "is-proxy" };
  else if (wantsAny) pill = { text: "Fills an empty slot", tone: "is-new" };

  return (
    <section className="need-reasons" aria-label="Why you need this card">
      <div className="need-reasons-head">
        <span className="need-reasons-title">Why you need it</span>
        <span className={`need-tag ${pill.tone}`}>{pill.text}</span>
      </div>
      <p className="need-reasons-summary">{getSummary({ wantsReal, wantsAny, origin, isProxy })}</p>
      <ul className="need-reasons-list">
        {decks.map((d) => (
          <li key={`${d.deck_id}-${d.list_type}`}>
            <RectangleStackIcon aria-hidden="true" />
            <span className="need-reasons-source">{d.deck_name}</span>
            <span className={`need-tag ${SLOT_LABELS[d.list_type].tone}`}>
              {SLOT_LABELS[d.list_type].text}{d.quantity > 1 ? ` x${d.quantity}` : ""}
            </span>
          </li>
        ))}
        {byHand.map((row) => (
          <li key={`hand-${row.listType}`}>
            <HandRaisedIcon aria-hidden="true" />
            <span className="need-reasons-source">Added by hand</span>
            <span className={`need-tag ${SLOT_LABELS[row.listType].tone}`}>
              {SLOT_LABELS[row.listType].text}{row.quantity > 1 ? ` x${row.quantity}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <p className="need-reasons-holdings">
        You hold {plural(origin.real_qty, "real copy", "real copies")} and {plural(origin.proxy_qty || 0, "proxy", "proxies")}.
      </p>
    </section>
  );
}

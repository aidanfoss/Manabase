import React from "react";
import { ChevronDownIcon, HandRaisedIcon, RectangleStackIcon } from "@heroicons/react/24/solid";
import "../styles/card-trace.css";

const LIST_NAMES = {
  owned: "Collection",
  deck: "In Decks",
  wishlist: "Wishlist",
  tradelist: "Tradelist",
  optional_proxies: "Optional Proxies",
};
const REAL_LISTS = ["owned", "deck"];

const sum = (items) => items.reduce((total, item) => total + item.quantity, 0);

// Copies no synced deck accounts for, on one list or among the real cards.
const untracked = (total, decks) => Math.max(0, total - sum(decks));

function getSummary(deckNames, extra) {
  if (deckNames.length === 0) return "Not from a synced deck";
  const decks = deckNames.length === 1 ? `From ${deckNames[0]}` : `From ${deckNames.length} decks`;
  return extra > 0 ? `${decks}, plus ${extra} not from a deck` : decks;
}

function Route({ icon: Icon, from, quantity, to, here }) {
  return (
    <li className={here ? "here" : ""}>
      <span className="card-trace-from"><Icon aria-hidden="true" />{from}</span>
      <span className="card-trace-line"><span>{quantity}</span></span>
      <span className="card-trace-to">{LIST_NAMES[to]}</span>
    </li>
  );
}

/**
 * Shows how a card got onto a list: one line per deck or other source, drawn to the
 * list it feeds. Lines to other lists are dimmed but kept, so a card that a deck
 * counts as owned can be told apart from the copy on this list.
 */
export default function CardTrace({ origin, listType }) {
  if (!origin) return null;

  const { decks, lists, real_qty: realQty } = origin;
  const here = decks.filter((d) => d.list_type === listType);
  const elsewhere = decks.filter((d) => d.list_type !== listType);
  const extra = untracked(lists[listType] || 0, here);
  const looseReal = untracked(realQty, decks.filter((d) => REAL_LISTS.includes(d.list_type)));
  const deckNames = [...new Set(here.map((d) => d.deck_name))];
  // Only the tradelist is for cards you still need a real copy of.
  const conflict = listType === "tradelist" && here.length === 0 && realQty > 0;

  return (
    <details className={`card-trace ${conflict ? "conflict" : ""}`}>
      <summary>
        {getSummary(deckNames, extra)}{conflict && `, and you own ${realQty}`}
        <ChevronDownIcon aria-hidden="true" />
      </summary>
      <ul>
        {here.map((d) => (
          <Route key={d.deck_id} icon={RectangleStackIcon} from={d.deck_name} quantity={d.quantity} to={listType} here />
        ))}
        {extra > 0 && (
          <Route icon={HandRaisedIcon} from="Added by hand or left over" quantity={extra} to={listType} here />
        )}
        {elsewhere.map((d) => (
          <Route key={`${d.deck_id}-${d.list_type}`} icon={RectangleStackIcon} from={d.deck_name} quantity={d.quantity} to={d.list_type} />
        ))}
        {looseReal > 0 && (
          <Route icon={HandRaisedIcon} from="Not tied to a deck" quantity={looseReal} to="owned" />
        )}
      </ul>
      {conflict && <p>No synced deck asks for this card here. Remove it if you do not want another one.</p>}
    </details>
  );
}

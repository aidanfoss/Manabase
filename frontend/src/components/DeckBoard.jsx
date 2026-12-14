import React from "react";
import { Link } from "react-router-dom";
import { BOARD_NAMES } from "../utils/deckSync";
import { joinNames } from "../utils/joinNames";

const STATUS_LABELS = { real: "Real", proxy: "Proxy", in_use: "In use", tradable: "Tradable", missing: "Missing", basic: "Basic land" };

const cardNote = (card) => {
  if (card.kept_off_list) return `Tagged for your ${card.kept_off_list}, not added`;
  if (card.status === "tradable") {
    return <Link to={`/trade?partner=${encodeURIComponent(card.friends[0].id)}`}>{card.friends[0].username} has a real one</Link>;
  }
  if (card.status !== "real" && card.real_in_decks.length > 0) return `Your real one is in ${joinNames(card.real_in_decks)}`;
  if (card.status === "in_use") return "Your real one is on your In Decks list";
  return null;
};

function boardText(board) {
  if (!board.excluded) return "Part of this deck. Tagged cards here go on your wishlist and tradelist.";
  const kept = board.cards.filter((c) => c.kept_off_list).reduce((sum, c) => sum + c.quantity, 0);
  if (kept === 0) return "Left out of this deck. Nothing here goes on your wishlist or tradelist.";
  return `Left out of this deck, so ${kept} tagged ${kept === 1 ? "card stays" : "cards stay"} off your wishlist and tradelist.`;
}

/** The sideboard or maybeboard of a deck, and the switch for whether it counts. */
export default function DeckBoard({ board, cards, busy, onToggle }) {
  const name = BOARD_NAMES[board.board];
  return (
    <section className="dv-group dv-board" aria-label={name}>
      <div className="dv-wrap">
        <div className="dv-group-head">
          <div>
            <h2>{name} <span className="dv-count">{board.total}</span></h2>
            <p>{boardText(board)}</p>
          </div>
          <button type="button" className="dg-btn" disabled={busy} onClick={onToggle}>
            {board.excluded ? "Include" : "Leave out"} {board.board}
          </button>
        </div>
        <ul className="dv-rows">
          {cards.map((card) => {
            const note = cardNote(card);
            return (
              <li key={card.name}>
                <span className={`dv-swatch ${card.status}`} aria-hidden="true" />
                <span className="dv-row-name">
                  {card.quantity > 1 && `${card.quantity} `}
                  <a href={`https://scryfall.com/search?q=${encodeURIComponent(`!"${card.name}"`)}`} target="_blank" rel="noreferrer">{card.name}</a>
                  {note && <small>{note}</small>}
                </span>
                <span className="dv-row-status">{STATUS_LABELS[card.status]}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

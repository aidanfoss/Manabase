import React from "react";
import { Link } from "react-router-dom";
import {
  InformationCircleIcon,
  MinusIcon,
  PlusIcon,
  PrinterIcon,
  SparklesIcon,
  TrashIcon,
} from "@heroicons/react/24/solid";
import CardTrace from "../CardTrace";
import EdgeCard from "../EdgeCard";
import { RetailPrices } from "./ProxyRows";
import { getCardImageUrl } from "../../utils/WishlistHelpers";
import { joinNames } from "../../utils/joinNames";
import "../../styles/doppelgang.css";

const MAX_COPIES_SHOWN = 6;

function getStatus(source, sourcesFailed) {
  if (!source) return sourcesFailed ? "Could not check who has one" : "Checking who has one...";
  if (source.real_qty > 0) {
    if (source.free_qty === 0) {
      const copies = source.real_qty === 1 ? "Your real one is" : `Your ${source.real_qty} real ones are`;
      return `${copies} in ${joinNames(source.in_decks) || "your decks"}`;
    }
    return `You already own ${source.real_qty}`;
  }
  const [friend, ...others] = source.friends;
  if (!friend) return "Nobody in your playgroup has one";
  return others.length > 0
    ? `${friend.username} and ${others.length} more have one`
    : `${friend.username} has one`;
}

const printingLabel = (row) => `${row.set_code ? row.set_code.toUpperCase() : "Any set"}${row.is_foil ? " foil" : ""}`;

// Deck syncs keep one row per printing a deck asked for, so a card can be on the
// tradelist more than once. Show each card once, with every row's copies.
function groupByCard(cards) {
  const groups = new Map();
  for (const row of cards) {
    const group = groups.get(row.card_name);
    if (group) {
      group.rows.push(row);
      group.card = { ...group.card, quantity: group.card.quantity + row.quantity };
    } else {
      groups.set(row.card_name, { card: { ...row }, rows: [row] });
    }
  }
  return [...groups.values()];
}

// One card on the tradelist: a real copy the user still needs. Laid out like a
// proxy row, but the copies are dashed because none of them exist yet.
function TradeRow({ card, rows, source, sourcesFailed, ...props }) {
  const name = card.card_name;
  const [firstRow] = rows;
  const lastRow = rows[rows.length - 1];
  const printings = [...new Set(rows.map(printingLabel))];

  const removeAll = async () => {
    for (const row of rows) await props.deleteCard(row);
  };
  // Move every copy over as one row on Required Proxies.
  const proxyInstead = async () => {
    await props.updateCardDetails(firstRow, { quantity: card.quantity }, "proxy_wishlist");
    for (const row of rows.slice(1)) await props.deleteCard(row);
  };
  const image = getCardImageUrl(card, props.printsCache[name]);
  const shown = Math.min(card.quantity, MAX_COPIES_SHOWN);
  const friend = source?.friends[0];
  const nobodyHasOne = source && source.real_qty === 0 && !friend;

  const movePreview = (e) => props.setHoverPosition({ x: e.clientX + 16, y: e.clientY - 120 });
  const openDetails = () => {
    props.setHoveredCard(null);
    props.setModalCard(firstRow);
  };
  const preview = {
    onMouseEnter: (e) => {
      props.setHoveredCard(firstRow);
      movePreview(e);
    },
    onMouseMove: movePreview,
    onMouseLeave: () => props.setHoveredCard(null),
    onClick: openDetails,
  };

  return (
    <section className={`dg-row ${nobodyHasOne ? "unbacked" : ""}`} aria-label={name} data-testid="trade-row">
      <div className="dg-row-real">
        <button type="button" className="dg-card-btn" aria-label={`Details for ${name}`} {...preview}>
          <EdgeCard name={name} image={image} kind={nobodyHasOne ? "missing" : "real"} decorative />
        </button>
        <div>
          <h3>{name}</h3>
          <p>{getStatus(source, sourcesFailed)}</p>
          {printings.length > 1 && <p className="dg-printings">Printings: {printings.join(", ")}</p>}
          {friend && (
            <div className="dg-row-links">
              <Link className="dg-btn" to={`/trade?partner=${encodeURIComponent(friend.id)}`}>Trade with {friend.username}</Link>
            </div>
          )}
        </div>
      </div>
      <div className="dg-row-copies">
        <ul className="dg-copies" aria-label={`${card.quantity} real ${card.quantity === 1 ? "copy" : "copies"} of ${name} wanted`}>
          {Array.from({ length: shown }, (_, i) => (
            <li key={i}>
              <EdgeCard name={name} image={image} kind="missing" decorative />
              {source?.decks[i]}
            </li>
          ))}
          {card.quantity > shown && <li className="more">+{card.quantity - shown} more</li>}
        </ul>
        <div className="dg-row-controls">
          <div className="dg-stepper" role="group" aria-label={`Copies of ${name}`}>
            <button
              type="button"
              aria-label={card.quantity <= 1 ? `Remove ${name} from tradelist` : `Want one fewer ${name}`}
              // Take from the last row; at 0 the list route deletes that row.
              onClick={() => props.updateCardDetails(lastRow, { quantity: lastRow.quantity - 1 })}
            >
              <MinusIcon aria-hidden="true" />
            </button>
            <output>{card.quantity}</output>
            <button
              type="button"
              className="more"
              aria-label={`Want one more ${name}`}
              onClick={() => props.updateCardDetails(firstRow, { quantity: firstRow.quantity + 1 })}
            >
              <PlusIcon aria-hidden="true" />
            </button>
          </div>
          <RetailPrices
            retail={props.retailPrices[name]}
            loading={props.loadingRetail}
            showLotus={props.showLotusColumn}
            showManaPool={props.showManaPoolColumn}
          />
          <div className="dg-tools">
            <button
              type="button"
              title="Compare LotusVault and ManaPool"
              aria-label={`Compare store prices for ${name}`}
              onClick={() => {
                props.setDrawerCardName(name);
                props.setDrawerCardList([]);
                props.setShowMarketplaceDrawer(true);
              }}
            >
              <SparklesIcon aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Proxy it instead: move to Required Proxies"
              aria-label={`Move ${name} to Required Proxies`}
              onClick={proxyInstead}
            >
              <PrinterIcon aria-hidden="true" />
            </button>
            <button type="button" title="Card details" aria-label={`Show details for ${name}`} onClick={openDetails}>
              <InformationCircleIcon aria-hidden="true" />
            </button>
            <button type="button" title="Remove card" aria-label={`Remove ${name} from this list`} onClick={removeAll}>
              <TrashIcon aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <CardTrace origin={props.cardOrigins?.[name]} listType="tradelist" />
    </section>
  );
}

// Tradelist grouped by where a real copy could come from: a friend, nowhere in the
// playgroup, or the user's own collection (worth a second look before trading for it).
export default function TradeRows({ cards, proxySources, sourcesFailed, ...props }) {
  const fromFriend = [];
  const nobody = [];
  const owned = [];
  for (const { card, rows } of groupByCard(cards)) {
    const source = proxySources[card.card_name];
    let group = fromFriend; // also holds cards whose sources have not loaded yet
    if (source?.real_qty > 0) group = owned;
    else if (source && source.friends.length === 0) group = nobody;
    group.push({ card, rows, source });
  }

  const renderRow = ({ card, rows, source }) => (
    <TradeRow key={card.card_name} card={card} rows={rows} source={source} sourcesFailed={sourcesFailed} {...props} />
  );

  return (
    <div className="dg dg-groups">
      {fromFriend.length > 0 && <div className="dg-rows">{fromFriend.map(renderRow)}</div>}
      {nobody.length > 0 && (
        <section className="dg-rows" aria-labelledby="trade-nobody-title">
          <div className="dg-group-title">
            <h2 id="trade-nobody-title">Nobody in your playgroup has one</h2>
            <p>Compare store prices, or proxy it for now.</p>
          </div>
          {nobody.map(renderRow)}
        </section>
      )}
      {owned.length > 0 && (
        <section className="dg-rows" aria-labelledby="trade-owned-title">
          <div className="dg-group-title">
            <h2 id="trade-owned-title">You already own a real one</h2>
            <p>Keep these only if you want another copy.</p>
          </div>
          {owned.map(renderRow)}
        </section>
      )}
    </div>
  );
}

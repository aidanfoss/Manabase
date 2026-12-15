import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowsRightLeftIcon,
  InformationCircleIcon,
  MinusIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from "@heroicons/react/24/solid";
import CardTrace from "../CardTrace";
import EdgeCard from "../EdgeCard";
import { getCardImageUrl } from "../../utils/WishlistHelpers";
import { joinNames } from "../../utils/joinNames";
import "../../styles/doppelgang.css";

const MAX_COPIES_SHOWN = 6;

const money = (value) => `$${Number(value).toFixed(2)}`;
const isPrice = (value) => value !== null && value !== undefined && !isNaN(Number(value));

export function RetailPrices({ retail, loading, showLotus, showManaPool, showTcgPlayer }) {
  if (!showLotus && !showManaPool && !showTcgPlayer) return null;
  const pending = loading ? "..." : "--";
  const lotus = !retail ? pending : retail.lotusInStock && isPrice(retail.lotusPrice) ? money(retail.lotusPrice) : "Out of stock";
  const manaPool = isPrice(retail?.manaPrice) ? money(retail.manaPrice) : pending;
  const tcgPlayer = isPrice(retail?.tcgPrice) ? money(retail.tcgPrice) : pending;

  return (
    <div className="dg-prices">
      {showLotus && <span>LotusVault <strong>{lotus}</strong></span>}
      {showManaPool && <span>ManaPool <strong>{manaPool}</strong></span>}
      {showTcgPlayer && <span>TCGPlayer <strong>{tcgPlayer}</strong></span>}
    </div>
  );
}

// The user owns the card, but every real copy is already in a deck.
const isInUse = (source) => !!source && source.real_qty > 0 && source.free_qty === 0;

function getStatus(source, sourcesFailed) {
  if (!source) return sourcesFailed ? "Could not check your collection" : "Checking your collection...";
  if (isInUse(source)) {
    const copies = source.real_qty === 1 ? "Your real one is" : `Your ${source.real_qty} real ones are`;
    return `${copies} in ${joinNames(source.in_decks) || "your decks"}`;
  }
  if (source.free_qty < source.real_qty) return `${source.real_qty} real, ${source.free_qty} not in a deck`;
  if (source.real_qty > 0) return `${source.real_qty} real in your collection`;
  const [friend, ...others] = source.friends;
  if (!friend) return "No real one yet";
  return others.length > 0
    ? `${friend.username} and ${others.length} more have a real one`
    : `${friend.username} has a real one`;
}

function RealSide({ card, image, source, sourcesFailed, onOwn, owning, preview }) {
  const missing = source && source.real_qty === 0;
  const friend = source?.friends[0];

  return (
    <div className="dg-row-real">
      <button type="button" className="dg-card-btn" aria-label={`Details for ${card.card_name}`} {...preview}>
        <EdgeCard name={card.card_name} image={image} kind={missing && !friend ? "missing" : "real"} decorative />
      </button>
      <div>
        <h3>{card.card_name}</h3>
        <p>{getStatus(source, sourcesFailed)}</p>
        {(missing || (friend && isInUse(source))) && (
          <div className="dg-row-links">
            {missing && <button type="button" className="dg-btn" disabled={owning} onClick={() => onOwn(card)}>I own one</button>}
            {friend && (
              <Link className="dg-btn" to={`/trade?partner=${encodeURIComponent(friend.id)}`}>Trade with {friend.username}</Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ProxyRow({ card, source, sourcesFailed, ...props }) {
  const name = card.card_name;
  const image = getCardImageUrl(card, props.printsCache[name]);
  const shown = Math.min(card.quantity, MAX_COPIES_SHOWN);
  const onRequiredList = card.list_type === "wishlist";
  const otherList = onRequiredList ? "Optional Proxies" : "Required Proxies";

  const movePreview = (e) => props.setHoverPosition({ x: e.clientX + 16, y: e.clientY - 120 });
  const openDetails = () => {
    props.setHoveredCard(null);
    props.setModalCard(card);
  };
  const preview = {
    onMouseEnter: (e) => {
      props.setHoveredCard(card);
      movePreview(e);
    },
    onMouseMove: movePreview,
    onMouseLeave: () => props.setHoveredCard(null),
    onClick: openDetails,
  };

  return (
    <section
      className={`dg-row ${source && source.real_qty === 0 ? "unbacked" : ""}`}
      aria-label={name}
      data-testid="proxy-row"
    >
      <RealSide
        card={card}
        image={image}
        source={source}
        sourcesFailed={sourcesFailed}
        onOwn={props.markOwned}
        owning={props.owningCard === name}
        preview={preview}
      />
      <div className="dg-row-copies">
        <ul className="dg-copies" aria-label={`${card.quantity} ${card.quantity === 1 ? "copy" : "copies"} of ${name}`}>
          {Array.from({ length: shown }, (_, i) => (
            <li key={i}>
              <EdgeCard name={name} image={image} kind="copy" decorative />
              {source?.decks[i]}
            </li>
          ))}
          {card.quantity > shown && <li className="more">+{card.quantity - shown} more</li>}
        </ul>
        <div className="dg-row-controls">
          <div className="dg-stepper" role="group" aria-label={`Copies of ${name}`}>
            <button
              type="button"
              aria-label={`Remove a copy of ${name}`}
              disabled={card.quantity <= 1}
              onClick={() => props.updateCardDetails(card, { quantity: card.quantity - 1 })}
            >
              <MinusIcon aria-hidden="true" />
            </button>
            <output>{card.quantity}</output>
            <button
              type="button"
              className="more"
              aria-label={`Add a copy of ${name}`}
              onClick={() => props.updateCardDetails(card, { quantity: card.quantity + 1 })}
            >
              <PlusIcon aria-hidden="true" />
            </button>
          </div>
          <RetailPrices
            retail={props.retailPrices[name]}
            loading={props.loadingRetail}
            showLotus={props.showLotusColumn}
            showManaPool={props.showManaPoolColumn}
            showTcgPlayer={props.showTcgPlayerColumn}
          />
          <div className="dg-tools">
            <button
              type="button"
              title="Compare LotusVault, ManaPool and TCGPlayer"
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
              title={`Move to ${otherList}`}
              aria-label={`Move ${name} to ${otherList}`}
              onClick={() => props.updateCardDetails(card, {}, onRequiredList ? "optional_proxies" : "proxy_wishlist")}
            >
              <ArrowsRightLeftIcon aria-hidden="true" />
            </button>
            <button type="button" title="Card details" aria-label={`Show details for ${name}`} onClick={openDetails}>
              <InformationCircleIcon aria-hidden="true" />
            </button>
            <button type="button" title="Remove card" aria-label={`Remove ${name} from this list`} onClick={() => props.deleteCard(card)}>
              <TrashIcon aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <CardTrace origin={props.cardOrigins?.[name]} listType={card.list_type} />
    </section>
  );
}

// Proxy list grouped by whether a real card stands behind the copies: one that is
// free, one that is in use in another deck, or none. Cards without one can still be
// printed; they are only called out.
export default function ProxyRows({ cards, proxySources, sourcesFailed, ...props }) {
  const backed = [];
  const inUse = [];
  const unbacked = [];
  for (const card of cards) {
    const source = proxySources[card.card_name];
    const group = isInUse(source) ? inUse : source && source.real_qty === 0 ? unbacked : backed;
    group.push({ card, source });
  }

  const renderRow = ({ card, source }) => (
    <ProxyRow key={card.id} card={card} source={source} sourcesFailed={sourcesFailed} {...props} />
  );

  return (
    <div className="dg dg-groups">
      {backed.length > 0 && <div className="dg-rows">{backed.map(renderRow)}</div>}
      {inUse.length > 0 && (
        <section className="dg-rows" aria-labelledby="in-use-title">
          <div className="dg-group-title">
            <h2 id="in-use-title">In use in another deck</h2>
            <p>You own the real card, but a deck already has it. These proxies are your extra copies.</p>
          </div>
          {inUse.map(renderRow)}
        </section>
      )}
      {unbacked.length > 0 && (
        <div className="dg-rows">
          <div className="dg-group-title">
            <h2>No real copy of your own</h2>
            <p>You can still print these. Mark a card as owned once you have the real one.</p>
          </div>
          {unbacked.map(renderRow)}
        </div>
      )}
    </div>
  );
}

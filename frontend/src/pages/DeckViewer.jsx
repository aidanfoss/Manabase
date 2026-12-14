import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api/client";
import EdgeCard from "../components/EdgeCard";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { getCardImageUrl } from "../utils/WishlistHelpers";
import { joinNames } from "../utils/joinNames";
import "../styles/doppelgang.css";
import "../styles/deck-viewer.css";

// Ordered by what still needs doing.
const GROUPS = [
  { status: "missing", label: "Missing", title: "Missing", text: "No real one, no proxy, and no trade partner has it." },
  { status: "tradable", label: "Tradable", title: "A friend has the real one", text: "You have neither a real one nor a proxy for this deck." },
  { status: "in_use", label: "In use", title: "In use in another deck", text: "You own the real card, but another deck has it. Proxy it to play it here too." },
  { status: "proxy", label: "Proxy", title: "Proxies", text: "A copy is standing in for the real card." },
  { status: "real", label: "Real", title: "Real", text: "The real card is in this deck or free in your collection." },
];

const EDGES = { real: "real", in_use: "real", tradable: "real", proxy: "copy", missing: "missing" };

const tradeLink = (friend) => `/trade?partner=${encodeURIComponent(friend.id)}`;

function CardNotes({ card }) {
  const [friend] = card.friends;
  return (
    <>
      {card.is_commander && <p><strong>Commander</strong></p>}
      {card.status === "real" && !card.in_this_deck && <p>Free in your collection</p>}
      {card.status === "proxy" && card.free_real > 0 && <p>You have a real one free to swap in</p>}
      {card.status !== "real" && card.real_in_decks.length > 0 && (
        <p>Your real one is in {joinNames(card.real_in_decks)}</p>
      )}
      {card.status === "in_use" && card.real_in_decks.length === 0 && <p>Your real one is on your In Decks list</p>}
      {(card.status === "proxy" || card.status === "in_use") && friend && (
        <p><Link to={tradeLink(friend)}>{friend.username} has a real one</Link></p>
      )}
    </>
  );
}

function DeckCard({ card, image, adding, onAdd }) {
  const [friend, ...otherFriends] = card.friends;
  const needsCopy = ["missing", "tradable", "in_use"].includes(card.status);

  return (
    <li className="dv-card" data-status={card.status}>
      <div className="dv-card-art">
        <EdgeCard name={card.name} image={image} kind={EDGES[card.status]} decorative />
        {card.status === "tradable" && (
          <span className="dg-holder">{friend.username}{otherFriends.length > 0 && ` +${otherFriends.length}`}</span>
        )}
      </div>
      <h3>
        <a href={`https://scryfall.com/search?q=${encodeURIComponent(`!"${card.name}"`)}`} target="_blank" rel="noreferrer">{card.name}</a>
      </h3>
      <CardNotes card={card} />
      {needsCopy && (
        <div className="dv-card-action">
          {card.status === "tradable" && (
            <Link className="dg-btn solid" style={{ marginBottom: "0.5rem" }} to={tradeLink(friend)}>Trade with {friend.username}</Link>
          )}
          {card.on_proxy_list ? (
            <p>On your <Link to="/wishlist">proxy list</Link></p>
          ) : (
            <button type="button" className="dg-btn" disabled={adding} aria-label={`Add ${card.name} to proxy list`} onClick={() => onAdd([card])}>
              Add to proxy list
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function Group({ group, cards, images, adding, onAdd }) {
  const toAdd = cards.filter((c) => !c.on_proxy_list);
  return (
    <section className={`dv-group ${group.status}`} aria-label={group.title}>
      <div className="dv-wrap">
        <div className="dv-group-head">
          <div>
            <h2>{group.title}</h2>
            <p>{group.text}</p>
          </div>
          {(group.status === "missing" || group.status === "in_use") && toAdd.length > 1 && (
            <button type="button" className="dg-btn solid" disabled={adding} onClick={() => onAdd(toAdd)}>
              Add all {toAdd.length} to proxy list
            </button>
          )}
        </div>
        <ul className="dv-cards">
          {cards.map((card) => (
            <DeckCard key={card.name} card={card} image={getCardImageUrl({ card_name: card.name }, images[card.name])} adding={adding} onAdd={onAdd} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function Message({ title, children }) {
  return (
    <div className="dg deck-viewer">
      <div className="dv-wrap dv-message">
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

export default function DeckViewer() {
  const { deckId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [decks, setDecks] = useState([]);
  const [deck, setDeck] = useState(null);
  const [error, setError] = useState(null);
  const [images, setImages] = useState({});
  const [filter, setFilter] = useState(null);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!user) return;
    api.getDecks().then(setDecks).catch((err) => console.error("Failed to load decks:", err));
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    let current = true;
    setDeck(null);
    setError(null);
    setFilter(null);
    setSearch("");
    api.getDeck(deckId)
      .then((result) => {
        if (!current) return;
        setDeck(result);
        api.getCardDetailsBatch(result.cards.filter((c) => c.status !== "basic").map((c) => c.name))
          .then((details) => current && setImages((prev) => ({ ...prev, ...details })))
          .catch((err) => console.error("Failed to load card images:", err));
      })
      .catch((err) => {
        console.error("Failed to load deck:", err);
        if (current) setError(err);
      });
    return () => { current = false; };
  }, [deckId, user]);

  const addToProxyList = async (cards) => {
    setAdding(true);
    try {
      await api.addToProxyList(cards.map((c) => c.name));
      const added = new Set(cards.map((c) => c.name));
      setDeck((prev) => ({
        ...prev,
        cards: prev.cards.map((c) => (added.has(c.name) ? { ...c, on_proxy_list: true } : c)),
      }));
      showToast(cards.length === 1 ? `Added ${cards[0].name} to your proxy list.` : `Added ${cards.length} cards to your proxy list.`, "success");
      window.dispatchEvent(new Event("refreshAlerts"));
    } catch (err) {
      console.error("Failed to add to proxy list:", err);
      showToast("Could not add to your proxy list. Try again.", "error");
    } finally {
      setAdding(false);
    }
  };

  if (!user) return <Message title="Log in to see your decks"><p>Your synced decks and the status of every card show up here.</p></Message>;
  if (error) {
    return (
      <Message title="This deck did not load">
        <p>It may have been removed, or the server had a problem. <Link to="/decks">Back to your decks</Link></p>
      </Message>
    );
  }
  if (!deck) return <Message title="Checking every card..." />;

  const tracked = GROUPS.reduce((sum, g) => sum + deck.counts[g.status], 0);
  const basics = deck.cards.filter((c) => c.status === "basic").map((c) => c.name);
  const query = search.trim().toLowerCase();
  const shown = deck.cards.filter((c) => c.name.toLowerCase().includes(query) && (!filter || c.status === filter));
  const groups = GROUPS.map((group) => ({ group, cards: shown.filter((c) => c.status === group.status) })).filter((g) => g.cards.length > 0);
  const remoteUrl = deck.source === "moxfield"
    ? `https://www.moxfield.com/decks/${deck.deck_id}`
    : `https://archidekt.com/decks/${deck.deck_id}/`;

  return (
    <div className="dg deck-viewer">
      <div className="dv-wrap">
        <div className="dv-head">
          <div>
            <h1>{deck.name}</h1>
            {deck.commander && <p>{deck.commander}</p>}
            <p className="dv-links">
              <Link to="/decks">All decks</Link>
              <a href={remoteUrl} target="_blank" rel="noreferrer">Open on {deck.source === "moxfield" ? "Moxfield" : "Archidekt"}</a>
            </p>
          </div>
          {decks.length > 1 && (
            <div className="dv-picker">
              <label htmlFor="deck-picker">Deck</label>
              <select id="deck-picker" value={deckId} onChange={(e) => navigate(`/decks/${encodeURIComponent(e.target.value)}`)}>
                {decks.map((d) => <option key={d.deck_id} value={d.deck_id}>{d.name}</option>)}
              </select>
            </div>
          )}
        </div>

        {tracked > 0 && (
          <>
            <div className="dv-bar" aria-hidden="true">
              {[...GROUPS].reverse().map(({ status }) => deck.counts[status] > 0 && (
                <span key={status} className={status} style={{ flex: deck.counts[status] }} />
              ))}
            </div>
            <div className="dv-filters" role="group" aria-label="Show cards by status">
              {[...GROUPS].reverse().map(({ status, label }) => (
                <button key={status} type="button" aria-pressed={filter === status} disabled={deck.counts[status] === 0} onClick={() => setFilter(filter === status ? null : status)}>
                  <span className={`dv-swatch ${status}`} aria-hidden="true" />
                  <strong>{deck.counts[status]}</strong> {label}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="dv-tools">
          <input className="dv-search" type="search" aria-label="Find a card in this deck" placeholder="Find a card in this deck" value={search} onChange={(e) => setSearch(e.target.value)} />
          {basics.length > 0 && <p className="dv-note">Basic lands are not tracked: {joinNames(basics)}.</p>}
        </div>
        {deck.status === "disabled" && (
          <p className="dv-note" style={{ marginTop: "1rem" }}>
            This deck is switched off, so its tags are not counted. Resync it from <Link to="/decks" style={{ color: "inherit" }}>your decks</Link> for exact results.
          </p>
        )}
      </div>

      {groups.map(({ group, cards }) => (
        <Group key={group.status} group={group} cards={cards} images={images} adding={adding} onAdd={addToProxyList} />
      ))}
      {groups.length === 0 && <div className="dv-wrap"><p>No cards match.</p></div>}
    </div>
  );
}

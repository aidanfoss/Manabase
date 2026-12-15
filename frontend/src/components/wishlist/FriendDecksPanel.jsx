import React, { useEffect, useState } from "react";
import { UserGroupIcon, RectangleStackIcon, QuestionMarkCircleIcon } from "@heroicons/react/24/solid";
import { api } from "../../api/client";

// Left rail of the wishlist card popup: which friends keep this card in a deck.
export default function FriendDecksPanel({ cardName }) {
  const [state, setState] = useState({ loading: true, error: false, friends: [] });

  useEffect(() => {
    if (!cardName) return undefined;
    let cancelled = false;
    setState({ loading: true, error: false, friends: [] });
    api.getFriendsWithCardInDecks(cardName)
      .then(friends => !cancelled && setState({ loading: false, error: false, friends: Array.isArray(friends) ? friends : [] }))
      .catch(() => !cancelled && setState({ loading: false, error: true, friends: [] }));
    return () => { cancelled = true; };
  }, [cardName]);

  const { loading, error, friends } = state;

  return (
    <aside className="friend-decks-panel" aria-label="Friends with this card in their decks">
      <h3 className="friend-decks-title">
        <UserGroupIcon aria-hidden="true" /> In Friends' Decks
      </h3>

      {loading && <p className="friend-decks-empty">Checking friends...</p>}
      {!loading && error && <p className="friend-decks-empty">Could not check your friends' decks.</p>}
      {!loading && !error && friends.length === 0 && (
        <p className="friend-decks-empty">None of your friends have this card in a deck.</p>
      )}

      {!loading && !error && friends.length > 0 && (
        <ul className="friend-decks-list">
          {friends.map(friend => (
            <li key={friend.user_id} className="friend-decks-friend">
              <div className="friend-decks-name">
                {friend.avatar_url
                  ? <img src={friend.avatar_url} alt="" className="friend-decks-avatar" />
                  : <span className="friend-decks-avatar friend-decks-avatar-fallback" aria-hidden="true">{(friend.username || "?").charAt(0).toUpperCase()}</span>}
                <span>{friend.username}</span>
              </div>
              <ul className="friend-decks-decks">
                {friend.decks.map(deck => (
                  <li key={deck.deck_id}>
                    <RectangleStackIcon aria-hidden="true" />
                    <span>{deck.deck_name}</span>
                    {deck.quantity > 1 && <span className="friend-decks-qty">x{deck.quantity}</span>}
                  </li>
                ))}
                {friend.unknown_quantity > 0 && (
                  <li className="friend-decks-unknown">
                    <QuestionMarkCircleIcon aria-hidden="true" />
                    <span>Unknown deck</span>
                    {friend.unknown_quantity > 1 && <span className="friend-decks-qty">x{friend.unknown_quantity}</span>}
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

import { db } from "../db/connection.js";
import { cardKey } from "./deckStatus.js";

const escapeLike = (value) => value.replace(/[\\%_]/g, (ch) => `\\${ch}`);

// Matches "Fire" against "Fire" and "Fire // Ice", case-insensitively.
function whereCardName(query, column, key) {
  return query.where(function () {
    this.whereRaw(`lower(${column}) = ?`, [key])
      .orWhereRaw(`lower(${column}) LIKE ? ESCAPE '\\'`, [`${escapeLike(key)} // %`]);
  });
}

async function mutualFriends(userId) {
  const [friends, blockedRows] = await Promise.all([
    db("friends as f1")
      .join("friends as f2", function () {
        this.on("f1.user_id", "=", "f2.friend_id").andOn("f1.friend_id", "=", "f2.user_id");
      })
      .join("users as u", "f1.friend_id", "u.id")
      .where("f1.user_id", userId)
      .select("u.id", "u.username", "u.avatar_url"),
    db("blocked_users").where("user_id", userId).orWhere("blocked_id", userId).select("user_id", "blocked_id"),
  ]);
  const blocked = new Set(blockedRows.map((r) => (r.user_id === userId ? r.blocked_id : r.user_id)));
  return friends.filter((f) => !blocked.has(f.id));
}

/**
 * Which of the user's friends keep a real copy of this card in a deck.
 * Copies a synced deck accounts for are listed under that deck; the rest
 * (added by hand, or from a deck that is no longer synced) under unknown_quantity.
 */
export async function getFriendsWithCardInDecks(userId, cardName) {
  const key = cardKey(String(cardName || ""));
  if (!key) return [];

  const friends = await mutualFriends(userId);
  if (friends.length === 0) return [];
  const friendIds = friends.map((f) => f.id);

  const [deckCards, deckItems] = await Promise.all([
    whereCardName(
      db("user_cards")
        .whereIn("user_id", friendIds)
        .where("list_type", "deck")
        .where("quantity", ">", 0)
        .where(function () {
          this.where("is_proxy", false).orWhereNull("is_proxy");
        }),
      "card_name",
      key
    )
      .groupBy("user_id")
      .select("user_id")
      .sum("quantity as quantity"),
    whereCardName(
      db("user_archidekt_deck_items as di")
        .join("user_archidekt_decks as d", function () {
          this.on("d.deck_id", "=", "di.deck_id").andOn("d.user_id", "=", "di.user_id");
        })
        .whereIn("di.user_id", friendIds)
        .where("di.list_type", "deck")
        .where("di.quantity", ">", 0),
      "di.card_name",
      key
    )
      .groupBy("di.user_id", "di.deck_id", "d.deck_name")
      .orderBy("d.deck_name", "asc")
      .select("di.user_id", "di.deck_id", "d.deck_name")
      .sum("di.quantity as quantity"),
  ]);

  const owned = new Map(deckCards.map((r) => [r.user_id, Number(r.quantity) || 0]));

  return friends
    .filter((f) => owned.get(f.id) > 0)
    .map((f) => {
      const total = owned.get(f.id);
      const decks = deckItems
        .filter((d) => d.user_id === f.id)
        .map((d) => ({ deck_id: d.deck_id, deck_name: d.deck_name, quantity: Number(d.quantity) || 0 }));
      const named = decks.reduce((sum, d) => sum + d.quantity, 0);
      return {
        user_id: f.id,
        username: f.username,
        avatar_url: f.avatar_url || null,
        total_quantity: total,
        decks,
        unknown_quantity: Math.max(0, total - named),
      };
    })
    .sort((a, b) => (a.username || "").localeCompare(b.username || ""));
}

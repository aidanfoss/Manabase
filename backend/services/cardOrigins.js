import { db } from "../db/connection.js";
import { cardKey } from "./deckStatus.js";

const LISTS = ["wishlist", "tradelist", "optional_proxies"];

/**
 * Trace the cards on a user's wishlist, tradelist and optional proxies.
 * Returns, by card name:
 *   lists    copies on each list
 *   real_qty real copies the user has, in the collection or kept in a deck
 *   proxy_qty proxies the user has, so a real copy would replace one
 *   decks    what each synced deck asks for, whichever list its tag points to
 */
export async function getCardOrigins(userId) {
  const [cards, deckItems] = await Promise.all([
    db("user_cards")
      .where({ user_id: userId })
      .where("quantity", ">", 0)
      .whereIn("list_type", [...LISTS, "owned", "deck", "proxy"])
      .select("card_name", "list_type", "quantity", "is_proxy"),
    db("user_archidekt_deck_items as di")
      .leftJoin("user_archidekt_decks as d", function () {
        this.on("d.deck_id", "=", "di.deck_id").andOn("d.user_id", "=", "di.user_id");
      })
      .where("di.user_id", userId)
      .groupBy("di.card_name", "di.deck_id", "di.list_type")
      .orderBy("d.deck_name", "asc")
      .select("di.card_name", "di.deck_id", "di.list_type", "d.deck_name")
      .sum("di.quantity as quantity"),
  ]);

  const byKey = new Map();
  const origins = {};
  for (const card of cards) {
    if (!LISTS.includes(card.list_type)) continue;
    const key = cardKey(card.card_name);
    if (!byKey.has(key)) byKey.set(key, { real_qty: 0, proxy_qty: 0, lists: {}, decks: [] });
    const origin = byKey.get(key);
    origin.lists[card.list_type] = (origin.lists[card.list_type] || 0) + card.quantity;
    origins[card.card_name] = origin;
  }

  for (const card of cards) {
    if (LISTS.includes(card.list_type)) continue;
    const origin = byKey.get(cardKey(card.card_name));
    if (!origin) continue;
    if (card.list_type === "proxy" || card.is_proxy) origin.proxy_qty += card.quantity;
    else origin.real_qty += card.quantity;
  }

  for (const item of deckItems) {
    byKey.get(cardKey(item.card_name))?.decks.push({
      deck_id: item.deck_id,
      deck_name: item.deck_name || `Deck ${item.deck_id}`,
      list_type: item.list_type,
      quantity: Number(item.quantity),
    });
  }

  return origins;
}

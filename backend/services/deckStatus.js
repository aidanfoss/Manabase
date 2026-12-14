import { db } from "../db/connection.js";
import { getTradePartners } from "../utils/tradePartners.js";
import { SIDE_BOARDS, getDeckExclusions, isKeptOffList } from "./deckBoards.js";

export const CARD_STATUSES = ["real", "proxy", "in_use", "tradable", "missing", "basic"];

const BASIC_LANDS = new Set(
  ["plains", "island", "swamp", "mountain", "forest", "wastes"].flatMap((n) => [n, `snow-covered ${n}`])
);

// Lists store double-faced cards under either the full name or the front face.
export const cardKey = (name) => name.split(" // ")[0].trim().toLowerCase();

const parseJson = (value) => {
  try {
    return typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    return null;
  }
};

const parseCards = (cards) => {
  const parsed = parseJson(cards);
  return Array.isArray(parsed) ? parsed.filter(Boolean) : null;
};

const addTo = (map, key, amount) => map.set(key, (map.get(key) || 0) + amount);

/**
 * Work out where every card in a user's synced decks stands.
 *
 * A deck tag wins, because it is the user saying what is sleeved in that deck:
 *   owned     -> real
 *   deck      -> real (kept in this deck, not up for trade)
 *   tradelist -> proxy ("need real": a proxy is standing in)
 * Otherwise: real if a real copy is not already tagged to a deck, then proxy if
 * the user has one, then in_use if every real copy they own is in another deck, then
 * tradable if a trade partner owns a real one, else missing.
 * Basic lands are not tracked card by card, so they get their own status.
 *
 * `cards` and `counts` cover the main deck. The sideboard and maybeboard are in
 * `boards`, each with its own cards and counts and whether it is left out of the deck.
 * Decks synced before boards were stored have `boards: null` until the next sync.
 */
export async function getDeckStatuses(userId) {
  const [decks, items, myCards, partners] = await Promise.all([
    db("user_archidekt_decks").where({ user_id: userId }).orderBy("deck_name", "asc"),
    db("user_archidekt_deck_items").where({ user_id: userId }),
    db("user_cards")
      .where({ user_id: userId })
      .where("quantity", ">", 0)
      .whereIn("list_type", ["owned", "deck", "proxy", "wishlist", "optional_proxies"])
      .select("card_name", "list_type", "quantity", "is_proxy"),
    getTradePartners(userId),
  ]);
  if (decks.length === 0) return [];

  const real = new Map();
  const proxies = new Map();
  const inDecks = new Set(); // cards on the In Decks list, including ones no synced deck accounts for
  const proxyList = new Set();
  for (const card of myCards) {
    const key = cardKey(card.card_name);
    if (card.list_type === "wishlist" || card.list_type === "optional_proxies") proxyList.add(key);
    else if (card.list_type === "proxy" || card.is_proxy) addTo(proxies, key, card.quantity);
    else if (card.list_type === "deck") inDecks.add(key);
    else addTo(real, key, card.quantity);
  }

  const holders = new Map();
  if (partners.length > 0) {
    const names = new Map(partners.map((p) => [p.id, p.username]));
    const rows = await db("user_cards")
      .whereIn("user_id", [...names.keys()])
      .where("list_type", "owned")
      .where("quantity", ">", 0)
      .whereRaw("COALESCE(is_proxy, 0) = 0")
      .distinct("user_id", "card_name");
    for (const row of rows) {
      const key = cardKey(row.card_name);
      if (!holders.has(key)) holders.set(key, new Map());
      holders.get(key).set(row.user_id, { id: row.user_id, username: names.get(row.user_id) });
    }
  }

  const deckNames = new Map(decks.map((d) => [d.deck_id, d.deck_name]));
  const tagsByDeck = new Map(); // deck_id -> card key -> { owned, deck, tradelist, wishlist }
  const placedReal = new Map(); // card key -> real copies tagged to any deck
  const realDecks = new Map(); // card key -> deck ids holding a real copy
  for (const item of items) {
    if (!deckNames.has(item.deck_id)) continue;
    const key = cardKey(item.card_name);
    if (!tagsByDeck.has(item.deck_id)) tagsByDeck.set(item.deck_id, new Map());
    const deckTags = tagsByDeck.get(item.deck_id);
    if (!deckTags.has(key)) deckTags.set(key, { name: item.card_name, owned: 0, deck: 0, tradelist: 0, wishlist: 0 });
    if (item.list_type in deckTags.get(key)) deckTags.get(key)[item.list_type] += item.quantity;
    // "deck" copies are not in the owned list, so they never use up a free real copy.
    if (item.list_type === "owned") addTo(placedReal, key, item.quantity);
    if (item.list_type === "owned" || item.list_type === "deck") {
      realDecks.set(key, (realDecks.get(key) || new Set()).add(item.deck_id));
    }
  }

  return decks.map((deck) => {
    const deckTags = tagsByDeck.get(deck.deck_id) || new Map();
    const boards = parseJson(deck.boards);
    const exclusions = getDeckExclusions(deck);

    const describe = (entries, board) => {
      const cards = new Map();
      for (const { name, quantity = 1, list } of entries) {
        const key = cardKey(name);
        if (cards.has(key)) {
          cards.get(key).quantity += quantity;
          continue;
        }

        const tags = deckTags.get(key) || { owned: 0, deck: 0, tradelist: 0, wishlist: 0 };
        // Excluded boards write no wishlist or tradelist rows, so read the tag itself.
        const keptOff = deck.status === "active" && isKeptOffList(board, list, exclusions) ? list : null;
        const proxied = tags.tradelist > 0 || keptOff === "tradelist";
        const freeReal = Math.max(0, (real.get(key) || 0) - (placedReal.get(key) || 0));
        const friends = [...(holders.get(key)?.values() || [])];

        let status = "missing";
        if (BASIC_LANDS.has(key)) status = "basic";
        else if (proxied) status = "proxy";
        else if (tags.owned > 0 || tags.deck > 0 || freeReal > 0) status = "real";
        else if (proxies.has(key)) status = "proxy";
        else if (inDecks.has(key) || realDecks.has(key)) status = "in_use";
        else if (friends.length > 0) status = "tradable";

        cards.set(key, {
          name,
          quantity,
          status,
          is_commander: !!deck.commander && cardKey(deck.commander) === key,
          in_this_deck: tags.owned > 0 || tags.deck > 0 || proxied,
          free_real: freeReal,
          real_in_decks: [...(realDecks.get(key) || [])].filter((id) => id !== deck.deck_id).map((id) => deckNames.get(id)),
          friends,
          on_proxy_list: proxyList.has(key),
          kept_off_list: keptOff,
        });
      }

      const counts = Object.fromEntries(CARD_STATUSES.map((s) => [s, 0]));
      let total = 0;
      for (const card of cards.values()) {
        counts[card.status] += 1;
        total += card.quantity;
      }
      return { total, counts, cards: [...cards.values()].sort((a, b) => a.name.localeCompare(b.name)) };
    };

    // Decks saved before card names were stored only know their tagged cards.
    const mainEntries = boards?.main
      || (parseCards(deck.cards) || [...deckTags.values()].map((t) => t.name)).map((name) => ({ name }));
    const lists = { owned: 0, deck: 0, tradelist: 0, wishlist: 0 };
    for (const item of items) {
      if (item.deck_id === deck.deck_id && item.list_type in lists) lists[item.list_type] += item.quantity;
    }

    return {
      deck_id: deck.deck_id,
      name: deck.deck_name,
      commander: deck.commander,
      source: deck.source || "archidekt",
      status: deck.status,
      is_public: !!deck.is_public,
      updated_at: deck.updated_at,
      exclude_sideboard: exclusions.sideboard,
      exclude_maybeboard: exclusions.maybeboard,
      lists,
      ...describe(mainEntries, "main"),
      boards: boards && SIDE_BOARDS.map((board) => ({
        board,
        excluded: exclusions[board],
        ...describe(boards[board] || [], board),
      })),
    };
  });
}

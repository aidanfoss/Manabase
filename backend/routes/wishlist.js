import express from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { updateListCard } from "../utils/listCards.js";
import { getLocalCardsBatch } from "./scryfallLocal.js";
import { getCardFaces } from "../utils/cardHelpers.js";
import { getTradePartners } from "../utils/tradePartners.js";
import { cardKey } from "../services/deckStatus.js";

const router = express.Router();

// GET /api/collection/wishlist
router.get("/", requireAuth, async (req, res) => {
  try {
    const cards = await db("user_cards")
      .where({ "user_cards.user_id": req.user.id, "user_cards.list_type": "wishlist" })
      .select("user_cards.*")
      .orderBy("user_cards.card_name", "asc");

    const proxyArts = await db("user_proxy_arts").where("user_id", req.user.id);

    // Fetch Scryfall metadata to determine true double-faced cards
    const uniqueNames = Array.from(new Set(cards.map(item => item.card_name)));
    const scryfallData = await getLocalCardsBatch(uniqueNames);

    const cardsWithArts = cards.map(item => {
      const meta = scryfallData[item.card_name];
      const { frontName, backName } = getCardFaces(item.card_name, meta);

      const frontArt = proxyArts.find(a => a.card_name === frontName);
      const backArt = backName ? proxyArts.find(a => a.card_name === backName) : null;

      return {
        ...item,
        mpcfill_id: frontArt?.mpcfill_id || null,
        mpcfill_name: frontArt?.mpcfill_name || null,
        mpcfill_query: frontArt?.mpcfill_query || null,
        mpcfill_back_id: backArt?.mpcfill_id || null,
        mpcfill_back_name: backArt?.mpcfill_name || null,
        mpcfill_back_query: backArt?.mpcfill_query || null
      };
    });

    res.json(cardsWithArts);
  } catch (err) {
    console.error(" Failed to fetch wishlist cards:", err);
    res.status(500).json({ error: "Failed to fetch wishlist cards" });
  }
});

// POST /api/collection/wishlist
router.post("/", requireAuth, async (req, res) => {
  const { id, card_name, quantity, set_code, collector_number, is_foil, card_condition, card_language } = req.body;

  if (!card_name) {
    return res.status(400).json({ error: "card_name is required" });
  }

  const normSetCode = (set_code || "").trim().toUpperCase();
  const normCollectorNum = (collector_number || "").trim();
  const normFoil = !!is_foil;
  const normCondition = card_condition || "NM";
  const normLanguage = card_language || "EN";

  try {
    if (id) {
      // Direct row update by ID
      const existing = await db("user_cards")
        .where({ id, user_id: req.user.id })
        .first();

      if (!existing) {
        return res.status(404).json({ error: "Card row not found" });
      }

      const newQty = quantity !== undefined ? Math.max(0, quantity) : existing.quantity;

      if (newQty <= 0) {
        await db("user_cards").where({ id }).delete();
        return res.json({ message: "Card removed due to zero quantity", deleted: true });
      }

      const updated = await updateListCard(existing, {
        quantity: newQty,
        set_code: normSetCode,
        collector_number: normCollectorNum,
        is_foil: normFoil,
        card_condition: card_condition || existing.card_condition,
        card_language: card_language || existing.card_language
      });

      return res.json(updated);
    } else {
      // Adding/Incrementing card from Search autocomplete
      const existing = await db("user_cards")
        .where({
          user_id: req.user.id,
          card_name,
          list_type: "wishlist",
          set_code: normSetCode,
          is_foil: normFoil,
          card_condition: normCondition,
          card_language: normLanguage
        })
        .first();

      if (existing) {
        const addQty = quantity !== undefined ? Math.max(1, quantity) : 1;
        const [updated] = await db("user_cards")
          .where({ id: existing.id })
          .update({
            quantity: existing.quantity + addQty,
            collector_number: normCollectorNum || existing.collector_number,
            updated_at: db.fn.now()
          })
          .returning("*");
        return res.json(updated);
      } else {
        const [inserted] = await db("user_cards")
          .insert({
            user_id: req.user.id,
            card_name,
            list_type: "wishlist",
            quantity: quantity !== undefined ? Math.max(1, quantity) : 1,
            set_code: normSetCode,
            collector_number: normCollectorNum,
            is_foil: normFoil,
            card_condition: normCondition,
            card_language: normLanguage
          })
          .returning("*");
        return res.json(inserted);
      }
    }
  } catch (err) {
    console.error(" Failed to add/update wishlist card:", err);
    res.status(500).json({ error: "Failed to save card details" });
  }
});

// DELETE /api/collection/wishlist
router.delete("/", requireAuth, async (req, res) => {
  const { id, card_name, clear_all } = req.body;

  if (!id && !card_name && !clear_all) {
    return res.status(400).json({ error: "id, card_name, or clear_all is required" });
  }

  try {
    let deletedCount = 0;
    if (clear_all) {
      deletedCount = await db("user_cards")
        .where({ user_id: req.user.id, list_type: "wishlist" })
        .delete();
    } else if (id) {
      deletedCount = await db("user_cards")
        .where({ id, user_id: req.user.id, list_type: "wishlist" })
        .delete();
    } else {
      deletedCount = await db("user_cards")
        .where({ user_id: req.user.id, card_name, list_type: "wishlist" })
        .delete();
    }

    if (deletedCount === 0 && !clear_all) {
      return res.status(404).json({ error: "Card not found in wishlist" });
    }

    res.json({ message: "Card(s) deleted successfully", deleted: true, count: deletedCount });
  } catch (err) {
    console.error(" Failed to delete wishlist card:", err);
    res.status(500).json({ error: "Failed to delete card" });
  }
});

// GET /api/collection/wishlist/overlap
router.get("/overlap", requireAuth, async (req, res) => {
  try {
    // Fetch overlapping cards (wishlist + owned)
    const overlaps = await db.raw(`
      SELECT 
        w.card_name,
        (SELECT SUM(quantity) FROM user_cards WHERE user_id = ? AND list_type = 'wishlist' AND card_name = w.card_name) as wishlist_qty,
        (SELECT SUM(quantity) FROM user_cards WHERE user_id = ? AND list_type = 'owned' AND card_name = w.card_name) as owned_qty
      FROM user_cards w
      WHERE w.user_id = ? AND w.list_type = 'wishlist'
      AND EXISTS (SELECT 1 FROM user_cards WHERE user_id = ? AND list_type = 'owned' AND card_name = w.card_name)
      GROUP BY w.card_name
    `, [req.user.id, req.user.id, req.user.id, req.user.id]);

    if (overlaps.length === 0) {
      return res.json({ count: 0, cards: [] });
    }

    // For each overlapping card, find which synced deck(s) placed it on the wishlist
    const cardNames = overlaps.map(r => r.card_name);
    const deckSourceRows = await db("user_archidekt_deck_items as di")
      .join("user_archidekt_decks as d", function() {
        this.on("d.deck_id", "=", "di.deck_id").andOn("d.user_id", "=", "di.user_id");
      })
      .where("di.user_id", req.user.id)
      .where("di.list_type", "wishlist")
      .whereIn("di.card_name", cardNames)
      .select("di.card_name", "d.deck_name", "d.deck_id", "d.source");

    // Group deck names by card name
    const decksByCard = {};
    for (const row of deckSourceRows) {
      if (!decksByCard[row.card_name]) decksByCard[row.card_name] = [];
      // Avoid duplicate deck names
      if (!decksByCard[row.card_name].some(d => d.deck_id === row.deck_id)) {
        decksByCard[row.card_name].push({ deck_id: row.deck_id, deck_name: row.deck_name, source: row.source || "archidekt" });
      }
    }

    res.json({
      count: overlaps.length,
      cards: overlaps.map(r => ({
        name: r.card_name,
        wishlist_qty: r.wishlist_qty,
        owned_qty: r.owned_qty,
        source_decks: decksByCard[r.card_name] || []
      }))
    });
  } catch (err) {
    console.error(" Failed to fetch wishlist overlap:", err);
    res.status(500).json({ error: "Failed to fetch wishlist overlap" });
  }
});

// Lists of cards the user still wants: proxies to print, and real copies to trade for.
const WANT_LISTS = ["wishlist", "optional_proxies", "tradelist"];

// GET /api/collection/wishlist/sources
// For every card on the want lists (proxy lists and tradelist):
//   real_qty  real copies the user owns, in the collection or in a deck
//   free_qty  how many of those are not in a deck
//   in_decks  synced decks holding a real copy
//   friends   trade partners who own a real copy
//   decks     synced decks that asked for it
router.get("/sources", requireAuth, async (req, res) => {
  try {
    const me = req.user.id;
    const wanted = await db("user_cards")
      .where("user_id", me)
      .whereIn("list_type", WANT_LISTS)
      .distinct("card_name");
    if (wanted.length === 0) return res.json({});

    const sources = {};
    const byCard = new Map();
    for (const { card_name } of wanted) {
      sources[card_name] = { real_qty: 0, free_qty: 0, in_decks: [], friends: [], decks: [] };
      const key = cardKey(card_name);
      byCard.set(key, [...(byCard.get(key) || []), sources[card_name]]);
    }

    const partners = await getTradePartners(me);
    const partnerNames = new Map(partners.map((p) => [p.id, p.username]));

    const realCards = await db("user_cards")
      .whereIn("user_id", [me, ...partnerNames.keys()])
      .where((q) => q
        .where("list_type", "owned")
        // Cards in someone else's decks are not up for trade, so only count your own.
        .orWhere({ user_id: me, list_type: "deck" }))
      .whereRaw("COALESCE(is_proxy, 0) = 0")
      .where("quantity", ">", 0)
      .groupBy("user_id", "card_name", "list_type")
      .select("user_id", "card_name", "list_type")
      .sum("quantity as quantity");

    for (const row of realCards) {
      for (const source of byCard.get(cardKey(row.card_name)) || []) {
        if (row.user_id === me) {
          source.real_qty += Number(row.quantity);
          if (row.list_type === "owned") source.free_qty += Number(row.quantity);
        } else if (!source.friends.some((f) => f.id === row.user_id)) {
          source.friends.push({ id: row.user_id, username: partnerNames.get(row.user_id) });
        }
      }
    }

    const deckRows = await db("user_archidekt_deck_items as di")
      .join("user_archidekt_decks as d", function () {
        this.on("d.deck_id", "=", "di.deck_id").andOn("d.user_id", "=", "di.user_id");
      })
      .where("di.user_id", me)
      .whereIn("di.list_type", [...WANT_LISTS, "owned", "deck"])
      .select("di.card_name", "di.list_type", "di.quantity", "d.deck_name")
      .orderBy("d.deck_name", "asc");

    for (const row of deckRows) {
      const holdsReal = row.list_type === "owned" || row.list_type === "deck";
      for (const source of byCard.get(cardKey(row.card_name)) || []) {
        const names = holdsReal ? source.in_decks : source.decks;
        if (row.deck_name && !names.includes(row.deck_name)) names.push(row.deck_name);
        // "deck" copies were never counted as free.
        if (row.list_type === "owned") source.free_qty = Math.max(0, source.free_qty - row.quantity);
      }
    }

    res.json(sources);
  } catch (err) {
    console.error("Failed to fetch proxy sources:", err);
    res.status(500).json({ error: "Failed to fetch proxy sources" });
  }
});

export default router;

import express from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import axios from "axios";
import { syncDeckInternal } from "../services/archidektSync.js";
import { recordFeatureUsage } from "../services/analyticsService.js";

const router = express.Router();

// PUT /api/archidekt/config
// Updates the user's archidekt tag mappings
router.put("/config", requireAuth, async (req, res) => {
  const { tag_mappings } = req.body;

  try {
    const updated = await db("users")
      .where({ id: req.user.id })
      .update({
        archidekt_tag_mappings: typeof tag_mappings === 'object' ? JSON.stringify(tag_mappings) : tag_mappings
      });
    
    res.json({ message: "Config updated successfully" });
  } catch (err) {
    console.error(" Failed to update archidekt config:", err);
    res.status(500).json({ error: "Failed to update config" });
  }
});

// GET /api/archidekt/deck/:id
// Proxy to fetch deck metadata (to show user what will be synced and what tags exist)
router.get("/deck/:id", requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    const response = await axios.get(`https://archidekt.com/api/decks/${id}/`);
    res.json(response.data);
  } catch (err) {
    console.error(" Failed to fetch archidekt deck:", err.message);
    res.status(err.response?.status || 500).json({ error: "Failed to fetch deck from Archidekt" });
  }
});

// POST /api/archidekt/sync/:id
// Syncs a specific deck based on the user's saved tag mappings
router.post("/sync/:id", requireAuth, async (req, res) => {
  const { id } = req.params;
  const { mappings, exclude_sideboard, exclude_maybeboard, exclude_side_and_maybeboards } = req.body; // allows overriding saved mappings for this specific sync

  try {
    if (mappings !== undefined) {
      await db("users")
        .where({ id: req.user.id })
        .update({
          archidekt_tag_mappings: typeof mappings === 'object' ? JSON.stringify(mappings) : mappings
        });
    }

    const options = {};
    if (exclude_sideboard !== undefined) options.excludeSideboard = !!exclude_sideboard;
    if (exclude_maybeboard !== undefined) options.excludeMaybeboard = !!exclude_maybeboard;
    if (exclude_side_and_maybeboards !== undefined) options.excludeSideAndMaybeboards = !!exclude_side_and_maybeboards;

    const result = await syncDeckInternal(id, req.user.id, mappings, options);
    recordFeatureUsage(req.user.id, "archidekt_sync", "sync_deck", { deckId: id }).catch(() => {});
    res.json({ message: "Sync successful", stats: result.stats });
  } catch (err) {
    console.error(" Failed to sync archidekt deck:", err.message);
    res.status(err.response?.status || 500).json({ error: "Failed to sync deck from Archidekt" });
  }
});

// Get all saved decks for the user
router.get("/decks", requireAuth, async (req, res) => {
  try {
    const decks = await db("user_archidekt_decks")
      .where({ user_id: req.user.id })
      .where(function() {
        this.whereNull("source").orWhere({ source: "archidekt" });
      })
      .orderBy("updated_at", "desc");

    const deckIds = decks.map(d => String(d.deck_id));
    const items = await db("user_archidekt_deck_items")
      .where({ user_id: req.user.id })
      .where(function() {
        this.whereNull("source").orWhere({ source: "archidekt" });
      })
      .whereIn("deck_id", deckIds);

    const itemsByDeckId = {};
    for (const item of items) {
      if (!itemsByDeckId[item.deck_id]) {
        itemsByDeckId[item.deck_id] = [];
      }
      itemsByDeckId[item.deck_id].push(item);
    }

    const result = decks.map(({ boards, ...deck }) => ({
      ...deck,
      items: itemsByDeckId[deck.deck_id] || []
    }));

    res.json(result);
  } catch (error) {
    console.error("Archidekt fetch decks error:", error.message);
    res.status(500).json({ error: "Failed to fetch saved decks" });
  }
});

// Update deck options without syncing cards
router.put("/decks/:deckId", requireAuth, async (req, res) => {
  try {
    const { is_public, status, exclude_sideboard, exclude_maybeboard, exclude_side_and_maybeboards } = req.body;
    const updateData = {
      updated_at: db.fn.now()
    };
    if (is_public !== undefined) updateData.is_public = is_public;
    if (status !== undefined) updateData.status = status;
    if (exclude_sideboard !== undefined) updateData.exclude_sideboard = !!exclude_sideboard;
    if (exclude_maybeboard !== undefined) updateData.exclude_maybeboard = !!exclude_maybeboard;
    if (exclude_side_and_maybeboards !== undefined) {
      updateData.exclude_side_and_maybeboards = !!exclude_side_and_maybeboards;
      if (exclude_sideboard === undefined) updateData.exclude_sideboard = !!exclude_side_and_maybeboards;
      if (exclude_maybeboard === undefined) updateData.exclude_maybeboard = !!exclude_side_and_maybeboards;
    } else if (exclude_sideboard !== undefined && exclude_maybeboard !== undefined) {
      updateData.exclude_side_and_maybeboards = !!(exclude_sideboard && exclude_maybeboard);
    }

    await db("user_archidekt_decks")
      .where({ user_id: req.user.id, deck_id: req.params.deckId })
      .update(updateData);

    // Board changes move cards on and off the user's lists, so resync to apply them now.
    // A sync switches the deck back on, so leave disabled and archived decks alone.
    const saved = await db("user_archidekt_decks").where({ user_id: req.user.id, deck_id: req.params.deckId }).first("status");
    const isActive = (saved?.status || "active") === "active";
    let resynced = false;
    if (isActive && (exclude_sideboard !== undefined || exclude_maybeboard !== undefined || exclude_side_and_maybeboards !== undefined)) {
      try {
        const syncOptions = {};
        if (exclude_sideboard !== undefined) syncOptions.excludeSideboard = !!exclude_sideboard;
        if (exclude_maybeboard !== undefined) syncOptions.excludeMaybeboard = !!exclude_maybeboard;
        if (exclude_side_and_maybeboards !== undefined) syncOptions.excludeSideAndMaybeboards = !!exclude_side_and_maybeboards;

        await syncDeckInternal(req.params.deckId, req.user.id, null, syncOptions);
        resynced = true;
      } catch (syncErr) {
        console.warn("Could not resync cards on options update:", syncErr.message);
      }
    }

    res.json({ message: "Deck options updated", resynced });
  } catch (error) {
    console.error("Archidekt update deck error:", error.message);
    res.status(500).json({ error: "Failed to update deck options" });
  }
});

// POST /api/archidekt/refresh-lists
// Clears the tradelist and wishlist entries that came from deck syncs,
// then resyncs every active deck to repopulate them cleanly.
router.post("/refresh-lists", requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    // 1. Fetch all active Archidekt decks for this user (Moxfield decks have their own refresh)
    const activeDecks = await db("user_archidekt_decks")
      .where({ user_id: userId })
      .where(function() {
        this.whereNull("source").orWhere({ source: "archidekt" });
      })
      .whereNot({ status: "archived" });

    if (activeDecks.length === 0) {
      return res.json({
        message: "No active decks found to refresh.",
        stats: { decks: 0, added: 0, removed: 0 }
      });
    }

    // 2. Collect the tradelist/wishlist entries those decks contributed
    const deckItems = await db("user_archidekt_deck_items")
      .where({ user_id: userId })
      .where(function() {
        this.whereNull("source").orWhere({ source: "archidekt" });
      })
      .whereIn("list_type", ["tradelist", "wishlist"]);

    // 3. Reduce the quantity of those specific cards in user_cards (or remove them)
    //    so we start clean without touching manually-added cards.
    await db.transaction(async (trx) => {
      for (const item of deckItems) {
        const isFoil = item.is_foil === true || item.is_foil === 1;
        const existing = await trx("user_cards")
          .where({
            user_id: userId,
            card_name: item.card_name,
            list_type: item.list_type,
            set_code: item.set_code,
            is_foil: isFoil,
            card_condition: "NM",
            card_language: "EN"
          })
          .first();

        if (existing) {
          const newTotal = existing.quantity - item.quantity;
          if (newTotal <= 0) {
            await trx("user_cards").where({ id: existing.id }).delete();
          } else {
            await trx("user_cards")
              .where({ id: existing.id })
              .update({ quantity: newTotal, updated_at: trx.fn.now() });
          }
        }
      }

      // 4. Wipe the deck_items tracking rows so next sync treats it as fresh
      await trx("user_archidekt_deck_items")
        .where({ user_id: userId })
        .where(function() {
          this.whereNull("source").orWhere({ source: "archidekt" });
        })
        .whereIn("list_type", ["tradelist", "wishlist"])
        .delete();
    });

    // 5. Resync all active decks to repopulate tradelist/wishlist
    let totalStats = { added: 0, removed: 0, ignored: 0, excluded: 0 };
    const errors = [];

    for (const deck of activeDecks) {
      try {
        const result = await syncDeckInternal(deck.deck_id, userId);
        if (result.stats) {
          totalStats.added += result.stats.added || 0;
          totalStats.removed += result.stats.removed || 0;
          totalStats.ignored += result.stats.ignored || 0;
          totalStats.excluded += result.stats.excluded || 0;
        }
      } catch (err) {
        console.error(` Failed to resync deck ${deck.deck_id} during refresh:`, err.message);
        errors.push({ deckId: deck.deck_id, error: err.message });
      }
    }

    const response = {
      message: `Refreshed ${activeDecks.length} deck(s). Tradelist and wishlist repopulated.`,
      stats: {
        decks: activeDecks.length,
        ...totalStats
      }
    };

    if (errors.length > 0) {
      response.warnings = errors;
    }

    res.json(response);
  } catch (err) {
    console.error(" Failed to refresh lists:", err.message);
    res.status(500).json({ error: "Failed to refresh tradelist and wishlist" });
  }
});

export default router;

import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { getDeckStatuses } from "../services/deckStatus.js";

const router = express.Router();

// GET /api/decks - synced decks with how many cards are real, proxy, tradable or missing
router.get("/", requireAuth, async (req, res) => {
  try {
    const decks = await getDeckStatuses(req.user.id);
    res.json(decks.map(({ cards, boards, ...summary }) => ({
      ...summary,
      boards: boards && boards.map(({ cards: boardCards, ...board }) => board),
    })));
  } catch (err) {
    console.error("Failed to fetch deck statuses:", err);
    res.status(500).json({ error: "Failed to fetch decks" });
  }
});

// GET /api/decks/:deckId - one deck with the status of every card
router.get("/:deckId", requireAuth, async (req, res) => {
  try {
    const decks = await getDeckStatuses(req.user.id);
    const deck = decks.find((d) => d.deck_id === req.params.deckId);
    if (!deck) return res.status(404).json({ error: "Deck not found" });
    res.json(deck);
  } catch (err) {
    console.error("Failed to fetch deck status:", err);
    res.status(500).json({ error: "Failed to fetch deck" });
  }
});

export default router;

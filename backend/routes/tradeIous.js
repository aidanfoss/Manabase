// backend/routes/tradeIous.js
// IOUs track the value of cards handed over outside of a logged trade. They are
// logged from chat, confirmed by the other party, and then count toward the ledger.
import express from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";
import { sendToUser } from "../services/websocket.js";

const router = express.Router();

const MAX_AMOUNT = 100000;
const CARD_IMAGE_HOST = "cards.scryfall.io";

// Which status each action applies to, the status it produces, and who may do it.
const TRANSITIONS = {
  confirm: { from: "pending", to: "confirmed", allowed: (iou, me) => iou.creator_id !== me, denied: "Only the other party can confirm this IOU." },
  decline: { from: "pending", to: "declined", allowed: (iou, me) => iou.creator_id !== me, denied: "Only the other party can decline this IOU." },
  cancel: { from: "pending", to: "cancelled", allowed: (iou, me) => iou.creator_id === me, denied: "Only the person who logged this IOU can cancel it." },
  settle: { from: "confirmed", to: "settled", allowed: (iou, me) => iou.creditor_id === me, denied: "Only the person who is owed can mark this IOU settled." },
};

function cleanText(value, maxLength) {
  if (typeof value !== "string") return null;
  return value.trim().slice(0, maxLength) || null;
}

// The image is rendered in the other user's browser, so only accept Scryfall's CDN.
function cleanImageUrl(value) {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === CARD_IMAGE_HOST ? url.href : null;
  } catch {
    return null;
  }
}

function isBlockedPair(a, b) {
  return db("blocked_users")
    .where({ user_id: a, blocked_id: b })
    .orWhere({ user_id: b, blocked_id: a })
    .first();
}

// POST /api/trade/ious - Log a new IOU
router.post("/", requireAuth, async (req, res) => {
  const { partnerId, direction, amount } = req.body;
  const me = req.user.id;

  if (!partnerId || typeof partnerId !== "string") {
    return res.status(400).json({ error: "Partner ID is required." });
  }
  if (partnerId === me) {
    return res.status(400).json({ error: "You cannot log an IOU with yourself." });
  }
  if (direction !== "given" && direction !== "received") {
    return res.status(400).json({ error: "Direction must be 'given' or 'received'." });
  }
  const isNumeric = typeof amount === "number" || (typeof amount === "string" && amount.trim() !== "");
  const value = isNumeric ? Math.round(Number(amount) * 100) / 100 : NaN;
  if (!Number.isFinite(value) || value <= 0 || value > MAX_AMOUNT) {
    return res.status(400).json({ error: `Amount must be between $0.01 and $${MAX_AMOUNT}.` });
  }

  const cardName = cleanText(req.body.cardName, 200);
  const cardSet = cleanText(req.body.cardSet, 10);
  const cardCollectorNumber = cleanText(req.body.cardCollectorNumber, 20);
  const cardImageUrl = cleanImageUrl(req.body.cardImageUrl);
  const notes = cleanText(req.body.notes, 500);

  try {
    if (await isBlockedPair(me, partnerId)) {
      return res.status(403).json({ error: "Communication blocked." });
    }

    const friendship = await db("friends")
      .where({ user_id: me, friend_id: partnerId, allow_trading: true })
      .first();
    const reverseFriendship = await db("friends")
      .where({ user_id: partnerId, friend_id: me, allow_trading: true })
      .first();
    if (!friendship || !reverseFriendship) {
      return res.status(403).json({ error: "You both need to be friends with trading enabled to log an IOU." });
    }

    const creditorId = direction === "given" ? me : partnerId;
    const debtorId = direction === "given" ? partnerId : me;

    const { iou, message } = await db.transaction(async (trx) => {
      const [created] = await trx("trade_ious").insert({
        creator_id: me,
        creditor_id: creditorId,
        debtor_id: debtorId,
        amount: value,
        card_name: cardName,
        card_set: cardSet,
        card_collector_number: cardCollectorNumber,
        card_image_url: cardImageUrl,
        notes,
        status: "pending",
      }).returning("*");

      const [dm] = await trx("direct_messages").insert({
        sender_id: me,
        recipient_id: partnerId,
        // Plain-text form, shown in conversation previews to both people.
        content: `IOU: ${cardName || "Card value"} ($${value.toFixed(2)})`,
        message_type: "iou",
        metadata: JSON.stringify({
          iou_id: created.id,
          amount: value,
          card_name: cardName,
          card_set: cardSet,
          card_image_url: cardImageUrl,
          notes,
          creditor_id: creditorId,
          debtor_id: debtorId,
          status: "pending",
        }),
      }).returning("*");

      await trx("trade_ious").where({ id: created.id }).update({ message_id: dm.id });
      return { iou: { ...created, message_id: dm.id }, message: dm };
    });

    // Only notify once the rows are committed.
    sendToUser(partnerId, { type: "new_message", message });
    sendToUser(me, { type: "message_sent", message });

    res.status(201).json({ success: true, iou, message });
  } catch (err) {
    console.error("Failed to log IOU:", err);
    res.status(500).json({ error: "Failed to log IOU." });
  }
});

// POST /api/trade/ious/:id/action - Confirm, decline, cancel or settle an IOU
router.post("/:id/action", requireAuth, async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  const me = req.user.id;

  const transition = Object.hasOwn(TRANSITIONS, action) ? TRANSITIONS[action] : null;
  if (!transition) {
    return res.status(400).json({ error: "Invalid action." });
  }

  try {
    const iou = await db("trade_ious").where({ id }).first();
    if (!iou || (iou.creditor_id !== me && iou.debtor_id !== me)) {
      return res.status(404).json({ error: "IOU not found." });
    }
    if (!transition.allowed(iou, me)) {
      return res.status(403).json({ error: transition.denied });
    }

    const result = await db.transaction(async (trx) => {
      // Matching on the current status makes concurrent actions safe: only one wins.
      const updated = await trx("trade_ious")
        .where({ id, status: transition.from })
        .update({ status: transition.to, updated_at: trx.fn.now() });
      if (!updated) return null;

      const dm = iou.message_id
        ? await trx("direct_messages").where({ id: iou.message_id }).first()
        : null;
      if (!dm) return { message: null };

      const metadata = JSON.stringify({ ...JSON.parse(dm.metadata || "{}"), status: transition.to });
      await trx("direct_messages").where({ id: dm.id }).update({ metadata });
      return { message: { ...dm, metadata } };
    });

    if (!result) {
      const current = await db("trade_ious").where({ id }).first("status");
      return res.status(409).json({ error: `This IOU is ${current?.status || "no longer available"} and cannot be changed that way.` });
    }

    if (result.message) {
      const event = { type: "message_updated", message: result.message };
      sendToUser(me, event);
      // Existing debts can still be resolved after a block, but without contacting the other user.
      const partnerId = iou.creditor_id === me ? iou.debtor_id : iou.creditor_id;
      if (!(await isBlockedPair(me, partnerId))) sendToUser(partnerId, event);
    }

    res.json({ success: true, status: transition.to, message: result.message });
  } catch (err) {
    console.error("Failed to update IOU:", err);
    res.status(500).json({ error: "Failed to update IOU." });
  }
});

export default router;

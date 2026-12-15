// backend/services/tradeLog.js
// Posts a "trade_log" entry into the direct message thread between two traders,
// so every proposal, counter, accept, decline and completion shows up in chat.
import { db } from "../db/connection.js";
import { sendToUser } from "./websocket.js";

const SUMMARIES = {
  proposed: "proposed a trade",
  countered: "sent a counter-offer",
  accepted: "accepted the trade",
  declined: "declined the trade",
  completed: "marked the trade as completed",
};

export const TRADE_LOG_ACTIONS = Object.keys(SUMMARIES);

async function isBlockedPair(a, b) {
  const row = await db("blocked_users")
    .where(function () {
      this.where({ user_id: a, blocked_id: b }).orWhere({ user_id: b, blocked_id: a });
    })
    .first();
  return !!row;
}

/**
 * Record a trade event in the DM thread between the two traders.
 * Call it after the trade change is committed. It never throws: a failed log
 * must not fail the trade action itself.
 *
 * @param {object} opts
 * @param {string} opts.tradeId
 * @param {string} opts.actorId - the user who performed the action
 * @param {string} opts.action - one of TRADE_LOG_ACTIONS
 * @returns {Promise<object|null>} the saved message, or null
 */
export async function logTradeEvent({ tradeId, actorId, action }) {
  if (!SUMMARIES[action]) return null;
  try {
    const trade = await db("trades").where({ id: tradeId }).first();
    if (!trade) return null;

    const partnerId = trade.sender_id === actorId ? trade.receiver_id : trade.sender_id;
    if (await isBlockedPair(actorId, partnerId)) return null;

    const actor = await db("users").where({ id: actorId }).first("username");
    const items = await db("trade_items")
      .where({ trade_id: tradeId })
      .select("user_id", "card_name", "quantity", "set_code", "collector_number", "is_foil", "price");

    const totals = {};
    for (const item of items) {
      const price = parseFloat(item.price) || 0;
      totals[item.user_id] = (totals[item.user_id] || 0) + price * (item.quantity || 1);
    }

    const cardCount = items.reduce((sum, i) => sum + (i.quantity || 1), 0);
    const actorName = actor?.username || "Someone";
    const content = `${actorName} ${SUMMARIES[action]}${cardCount ? ` (${cardCount} card${cardCount === 1 ? "" : "s"})` : ""}`;

    const metadata = JSON.stringify({
      trade_id: tradeId,
      action,
      status: trade.status,
      sender_id: trade.sender_id,
      receiver_id: trade.receiver_id,
      items: items.map((i) => ({
        user_id: i.user_id,
        card_name: i.card_name,
        quantity: i.quantity || 1,
        set_code: i.set_code || "",
        collector_number: i.collector_number || "",
        is_foil: !!i.is_foil,
        price: parseFloat(i.price) || 0,
      })),
      totals,
    });

    const [inserted] = await db("direct_messages")
      .insert({
        sender_id: actorId,
        recipient_id: partnerId,
        content,
        message_type: "trade_log",
        metadata,
      })
      .returning("*");

    const message = typeof inserted === "object" && inserted !== null
      ? inserted
      : await db("direct_messages").where({ id: inserted }).first();

    sendToUser(partnerId, { type: "new_message", message });
    sendToUser(actorId, { type: "message_sent", message });
    return message;
  } catch (err) {
    console.error("Failed to log trade event to messages:", err);
    return null;
  }
}

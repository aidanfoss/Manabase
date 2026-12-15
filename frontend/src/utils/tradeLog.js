// Helpers for trade log entries posted into direct messages.

export const TRADE_LOG_LABELS = {
  proposed: "Proposed",
  countered: "Counter-offer",
  accepted: "Accepted",
  declined: "Declined",
  completed: "Completed",
};

const ACTION_PHRASES = {
  proposed: "proposed a trade",
  countered: "sent a counter-offer",
  accepted: "accepted the trade",
  declined: "declined the trade",
  completed: "completed the trade",
};

export const formatTradeValue = (value) => `$${(Number(value) || 0).toFixed(2)}`;

// SQLite hands JSON columns back as strings, so metadata may need parsing.
export function parseTradeLogMessage(message) {
  if (message?.message_type !== "trade_log" || !message.metadata) return null;
  try {
    const log = typeof message.metadata === "string" ? JSON.parse(message.metadata) : message.metadata;
    return log?.trade_id ? log : null;
  } catch {
    return null;
  }
}

// "You proposed a trade" / "Sam accepted the trade"
export function describeTradeLog(log, { isMe, partnerName }) {
  const phrase = ACTION_PHRASES[log.action] || "updated the trade";
  return `${isMe ? "You" : partnerName} ${phrase}`;
}

// Split the trade's cards into what the current user gives and gets.
export function splitTradeItems(log, currentUserId) {
  const items = Array.isArray(log.items) ? log.items : [];
  const give = items.filter((i) => i.user_id === currentUserId);
  const get = items.filter((i) => i.user_id !== currentUserId);
  const sum = (list) => list.reduce((total, i) => total + (Number(i.price) || 0) * (i.quantity || 1), 0);
  return { give, get, giveValue: sum(give), getValue: sum(get) };
}

// Where "View trade" should go: open trades live on the Active tab, finished ones in History.
export function tradeLogLink(log) {
  const finished = log.action === "completed" || log.action === "declined";
  return `/trade?tab=${finished ? "history" : "active"}`;
}

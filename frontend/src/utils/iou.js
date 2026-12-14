// Helpers shared by the chat IOU card and the trade ledger.

export const formatIouAmount = (amount) => `$${(Number(amount) || 0).toFixed(2)}`;

// SQLite hands JSON columns back as strings, so metadata may need parsing.
export function parseIouMessage(message) {
  if (message?.message_type !== "iou" || !message.metadata) return null;
  try {
    const iou = typeof message.metadata === "string" ? JSON.parse(message.metadata) : message.metadata;
    return iou?.iou_id ? iou : null;
  } catch {
    return null;
  }
}

// The actions the current user can take on an IOU, mirroring the backend rules.
export function getIouActions({ status, isCreator, owedToMe }) {
  if (status === "pending") return isCreator ? ["cancel"] : ["confirm", "decline"];
  if (status === "confirmed" && owedToMe) return ["settle"];
  return [];
}

import { db } from "../db/connection.js";

// Friends whose collections a user may see: mutual friends where both sides
// allow trading and neither has blocked the other (same rule as /api/trade/matches).
export async function getTradePartners(userId) {
  const [friends, blocks] = await Promise.all([
    db("friends as mine")
      .join("friends as theirs", function () {
        this.on("mine.user_id", "=", "theirs.friend_id").andOn("mine.friend_id", "=", "theirs.user_id");
      })
      .join("users as u", "mine.friend_id", "u.id")
      .where({ "mine.user_id": userId, "mine.allow_trading": true, "theirs.allow_trading": true })
      .select("u.id", "u.username")
      .orderBy("u.username", "asc"),
    db("blocked_users").where("user_id", userId).orWhere("blocked_id", userId).select("user_id", "blocked_id"),
  ]);

  const blocked = new Set(blocks.map((b) => (b.user_id === userId ? b.blocked_id : b.user_id)));
  return friends.filter((f) => !blocked.has(f.id));
}

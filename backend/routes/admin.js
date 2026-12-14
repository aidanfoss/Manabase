// backend/routes/admin.js
import express from "express";
import { db } from "../db/connection.js";
import { requireAdmin } from "../middleware/auth.js";

const router = express.Router();

router.get("/stats", requireAdmin, async (req, res) => {
  try {
    // Basic counts
    const userCount = await db("users").count("id as count").first();
    const friendshipCount = await db("friends").count("id as count").first();
    const proxyOrderCount = await db("proxy_orders").count("id as count").first();
    const tradeCount = await db("trades").count("id as count").first();
    const activeDecksCount = await db("user_archidekt_decks").count("id as count").first();
    const userCardsCount = await db("user_cards").count("id as count").first();

    // Recent signups (last 50)
    const recentSignups = await db("users")
      .select("id", "email", "username", "created_at", "google_id", "discord_id")
      .orderBy("created_at", "desc")
      .limit(50);

    res.json({
      metrics: {
        totalUsers: userCount.count || 0,
        totalFriendships: Math.floor((friendshipCount?.count || 0) / 2),
        totalProxyOrders: proxyOrderCount.count || 0,
        totalTrades: tradeCount.count || 0,
        totalDecksSynced: activeDecksCount.count || 0,
        totalCardsTracked: userCardsCount.count || 0,
      },
      recentSignups
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    res.status(500).json({ error: "Failed to fetch admin stats" });
  }
});

const PROXY_ACCESS_LIMIT = 100;

// GET /api/admin/proxy-access?q= - Who can see whose proxy list, one row per direction of a friendship
router.get("/proxy-access", requireAdmin, async (req, res) => {
  try {
    const search = String(req.query.q || "").trim().toLowerCase();
    const friendships = db("friends as f")
      .join("users as owner", "f.user_id", "owner.id")
      .join("users as viewer", "f.friend_id", "viewer.id");
    if (search) {
      friendships.where((q) => {
        for (const column of ["owner.username", "owner.email", "viewer.username", "viewer.email"]) {
          q.orWhereRaw("instr(lower(??), ?) > 0", [column, search]);
        }
      });
    }

    const { count } = await friendships.clone().count("f.id as count").first();
    const rows = await friendships
      .select(
        "f.id",
        "owner.id as owner_id", "owner.username as owner_name", "owner.email as owner_email",
        "viewer.id as viewer_id", "viewer.username as viewer_name", "viewer.email as viewer_email",
        "f.allow_proxy_orders as allowed", "f.proxy_orders_forced as forced"
      )
      .orderByRaw("lower(owner.username), lower(viewer.username)")
      .limit(PROXY_ACCESS_LIMIT);

    res.json({ total: count, rows: rows.map((r) => ({ ...r, allowed: !!r.allowed, forced: !!r.forced })) });
  } catch (error) {
    console.error("Admin proxy access error:", error);
    res.status(500).json({ error: "Failed to fetch proxy access" });
  }
});

// PUT /api/admin/proxy-access - Force an owner's proxy list to be shared with a friend, or stop forcing it
router.put("/proxy-access", requireAdmin, async (req, res) => {
  const { owner_id, viewer_id, forced } = req.body;
  if (typeof owner_id !== "string" || typeof viewer_id !== "string" || typeof forced !== "boolean") {
    return res.status(400).json({ error: "owner_id, viewer_id and forced are required" });
  }

  try {
    const updated = await db("friends")
      .where({ user_id: owner_id, friend_id: viewer_id })
      .update({ proxy_orders_forced: forced, updated_at: db.fn.now() });
    if (!updated) return res.status(404).json({ error: "These users are not friends" });

    console.log(`[Admin] ${req.user.id} set forced proxy access to ${forced}: owner ${owner_id}, viewer ${viewer_id}`);
    res.json({ success: true, forced });
  } catch (error) {
    console.error("Admin proxy access update error:", error);
    res.status(500).json({ error: "Failed to update proxy access" });
  }
});

export default router;

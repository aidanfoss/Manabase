// backend/tests/tradeLog.test.js
import { describe, it, expect, vi } from "vitest";
import request from "supertest";

vi.mock("../services/scryfall.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    // Keep the test offline: give every card a fixed price.
    fetchBatchPricesFromScryfall: async (items) => items.map((i) => ({ ...i, price: 2.5 })),
  };
});

const { default: app } = await import("../server.js");
const { db } = await import("../db/connection.js");

async function register(name) {
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const res = await request(app).post("/api/auth/register").send({
    email: `${name}_${stamp}@example.com`,
    username: `${name}_${stamp}`,
    password: "password123",
  });
  return { token: res.body.token, id: res.body.user.id, username: res.body.user.username };
}

async function makeTradingFriends(a, b) {
  await db("friends").insert([
    { user_id: a, friend_id: b, allow_trading: true, allow_proxy_orders: false },
    { user_id: b, friend_id: a, allow_trading: true, allow_proxy_orders: false },
  ]);
}

const parse = (m) => (typeof m.metadata === "string" ? JSON.parse(m.metadata) : m.metadata);

describe("Trade logs in direct messages", () => {
  it("posts a trade_log message for each step of a trade", async () => {
    const a = await register("logA");
    const b = await register("logB");
    await makeTradingFriends(a.id, b.id);

    const propose = await request(app)
      .post("/api/trade/propose")
      .set("Authorization", `Bearer ${a.token}`)
      .send({
        partnerId: b.id,
        offer: [{ card_name: "Sol Ring", quantity: 2, set_code: "C21" }],
        demand: [{ card_name: "Arcane Signet", quantity: 1 }],
      });
    expect(propose.status).toBe(200);
    const tradeId = propose.body.trade_id;
    expect(tradeId).toBeTruthy();

    // Counter by B, accept by A, complete by B
    const counter = await request(app)
      .post(`/api/trade/${tradeId}/action`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({ action: "counter", offer: [{ card_name: "Arcane Signet", quantity: 1 }], demand: [{ card_name: "Sol Ring", quantity: 1 }] });
    expect(counter.status).toBe(200);

    const accept = await request(app)
      .post(`/api/trade/${tradeId}/action`)
      .set("Authorization", `Bearer ${a.token}`)
      .send({ action: "accept" });
    expect(accept.status).toBe(200);

    const complete = await request(app)
      .post(`/api/trade/${tradeId}/action`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({ action: "complete" });
    expect(complete.status).toBe(200);

    // B reads the thread: all four log entries, oldest first
    const thread = await request(app)
      .get(`/api/messages/${a.id}`)
      .set("Authorization", `Bearer ${b.token}`);
    expect(thread.status).toBe(200);

    const logs = thread.body.messages.filter((m) => m.message_type === "trade_log");
    expect(logs.map((m) => parse(m).action)).toEqual(["proposed", "countered", "accepted", "completed"]);

    const proposed = logs[0];
    expect(proposed.sender_id).toBe(a.id);
    expect(proposed.recipient_id).toBe(b.id);
    expect(proposed.content).toContain(a.username);
    const meta = parse(proposed);
    expect(meta.trade_id).toBe(tradeId);
    expect(meta.items).toHaveLength(2);
    expect(meta.totals[a.id]).toBeCloseTo(5); // 2 x Sol Ring at 2.50
    expect(meta.totals[b.id]).toBeCloseTo(2.5);

    // The counter carries the new item list and was sent by B
    expect(logs[1].sender_id).toBe(b.id);
    expect(parse(logs[1]).status).toBe("countered");

    // Conversation preview shows the latest log entry
    const convs = await request(app)
      .get("/api/messages/conversations")
      .set("Authorization", `Bearer ${a.token}`);
    const conv = convs.body.find((c) => c.friend.id === b.id);
    expect(conv.last_message.message_type).toBe("trade_log");
  });

  it("logs a declined trade", async () => {
    const a = await register("decA");
    const b = await register("decB");
    await makeTradingFriends(a.id, b.id);

    const propose = await request(app)
      .post("/api/trade/propose")
      .set("Authorization", `Bearer ${a.token}`)
      .send({ partnerId: b.id, offer: [{ card_name: "Sol Ring", quantity: 1 }], demand: [] });
    const tradeId = propose.body.trade_id;

    await request(app)
      .post(`/api/trade/${tradeId}/action`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({ action: "decline" });

    const logs = await db("direct_messages")
      .where({ message_type: "trade_log" })
      .orderBy("created_at", "asc");
    const actions = logs.map((m) => parse(m).action);
    expect(actions).toContain("declined");
    const declined = logs.find((m) => parse(m).action === "declined");
    expect(declined.sender_id).toBe(b.id);
    expect(declined.recipient_id).toBe(a.id);
  });
});

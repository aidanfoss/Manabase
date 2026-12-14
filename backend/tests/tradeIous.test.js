import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../server.js";
import { db } from "../db/connection.js";

describe("Trade IOUs", () => {
  let me, zach, other;

  // Inserted directly: the register endpoint is rate limited across the suite.
  async function createUser(name) {
    const email = `${name}@example.com`;
    const [user] = await db("users").insert({ email, username: name }).returning("*");
    const token = jwt.sign({ id: user.id, email }, process.env.JWT_SECRET || "dev_secret");
    return { id: user.id, token };
  }

  const post = (user, path, body) =>
    request(app).post(path).set("Authorization", `Bearer ${user.token}`).send(body);
  const get = (user, path) => request(app).get(path).set("Authorization", `Bearer ${user.token}`);
  const logIou = (user, body = {}) =>
    post(user, "/api/trade/ious", { partnerId: zach.id, direction: "given", amount: 2.5, ...body });
  const act = (user, id, action) => post(user, `/api/trade/ious/${id}/action`, { action });
  const ledgerFor = async (user, partner) =>
    (await get(user, "/api/trade/ledger")).body.find((l) => l.partner_id === partner.id);

  beforeEach(async () => {
    me = await createUser("iou_me");
    zach = await createUser("iou_zach");
    other = await createUser("iou_other");
    await db("friends").insert([
      { user_id: me.id, friend_id: zach.id, allow_trading: true },
      { user_id: zach.id, friend_id: me.id, allow_trading: true },
    ]);
  });

  it("logs an IOU with no inventory involved and posts it to the chat", async () => {
    const res = await logIou(me, { cardName: "Sol Ring" });
    expect(res.status).toBe(201);
    expect(res.body.iou).toMatchObject({ creditor_id: me.id, debtor_id: zach.id, status: "pending" });

    const chat = await get(zach, `/api/messages/${me.id}`);
    expect(chat.body.messages).toHaveLength(1);
    expect(chat.body.messages[0].message_type).toBe("iou");
    expect(JSON.parse(chat.body.messages[0].metadata)).toMatchObject({
      iou_id: res.body.iou.id, amount: 2.5, card_name: "Sol Ring", status: "pending",
    });
    expect(await db("user_cards")).toHaveLength(0);
  });

  it("does not require a card and swaps the parties for 'received'", async () => {
    const res = await logIou(me, { direction: "received" });
    expect(res.status).toBe(201);
    expect(res.body.iou).toMatchObject({ creditor_id: zach.id, debtor_id: me.id, card_name: null });
  });

  it("only counts toward the ledger while confirmed", async () => {
    const { id } = (await logIou(me)).body.iou;
    let ledger = await ledgerFor(me, zach);
    expect(ledger.net_balance).toBe(0);
    expect(ledger.ious).toHaveLength(1);

    expect((await act(zach, id, "confirm")).body.status).toBe("confirmed");
    expect((await ledgerFor(me, zach)).net_balance).toBe(2.5);
    expect((await ledgerFor(zach, me)).net_balance).toBe(-2.5);

    const settled = await act(me, id, "settle");
    expect(JSON.parse(settled.body.message.metadata).status).toBe("settled");
    ledger = await ledgerFor(me, zach);
    expect(ledger.net_balance).toBe(0);
    expect(ledger.ious).toHaveLength(0);
  });

  it("alerts only the party who needs to confirm, separately from trades", async () => {
    const { id } = (await logIou(me)).body.iou;
    expect((await get(zach, "/api/trade/pending-count")).body).toEqual({ count: 0, iou_count: 1 });
    expect((await get(me, "/api/trade/pending-count")).body).toEqual({ count: 0, iou_count: 0 });
    await act(zach, id, "decline");
    expect((await get(zach, "/api/trade/pending-count")).body.iou_count).toBe(0);
  });

  it("enforces who can perform each action", async () => {
    const { id } = (await logIou(me)).body.iou;
    expect((await act(me, id, "confirm")).status).toBe(403);
    expect((await act(me, id, "decline")).status).toBe(403);
    expect((await act(zach, id, "cancel")).status).toBe(403);
    for (const action of ["confirm", "decline", "cancel", "settle"]) {
      expect((await act(other, id, action)).status).toBe(404);
    }
    await act(zach, id, "confirm");
    expect((await act(zach, id, "settle")).status).toBe(403);
  });

  it("rejects transitions from the wrong status", async () => {
    const { id } = (await logIou(me)).body.iou;
    expect((await act(me, id, "settle")).status).toBe(409);
    await act(me, id, "cancel");
    expect((await act(zach, id, "confirm")).status).toBe(409);
    expect((await act(zach, id, "constructor")).status).toBe(400);
    expect((await db("trade_ious").where({ id }).first()).status).toBe("cancelled");
  });

  it("validates input", async () => {
    for (const amount of [0, -1, 0.001, "abc", "", null, true, [5], 1e9]) {
      expect((await logIou(me, { amount })).status).toBe(400);
    }
    expect((await logIou(me, { direction: "sideways" })).status).toBe(400);
    expect((await logIou(me, { partnerId: me.id })).status).toBe(400);
    expect((await logIou(me, { partnerId: { a: 1 } })).status).toBe(400);
    expect(await db("trade_ious")).toHaveLength(0);
  });

  it("only keeps card images hosted by Scryfall", async () => {
    const good = "https://cards.scryfall.io/small/front/a/b/ab.jpg";
    expect((await logIou(me, { cardImageUrl: good })).body.iou.card_image_url).toBe(good);
    expect((await logIou(me, { cardImageUrl: "https://evil.example/x.png" })).body.iou.card_image_url).toBeNull();
    expect((await logIou(me, { cardImageUrl: "javascript:alert(1)" })).body.iou.card_image_url).toBeNull();
  });

  it("requires mutual trading permission and no block", async () => {
    expect((await logIou(me, { partnerId: other.id })).status).toBe(403);
    await db("friends").where({ user_id: zach.id }).update({ allow_trading: false });
    expect((await logIou(me)).status).toBe(403);
    await db("friends").where({ user_id: zach.id }).update({ allow_trading: true });
    await db("blocked_users").insert({ user_id: zach.id, blocked_id: me.id });
    expect((await logIou(me)).status).toBe(403);
  });
});

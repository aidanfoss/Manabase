import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../server.js";
import { db } from "../db/connection.js";

async function register(tag) {
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const res = await request(app).post("/api/auth/register").send({
    email: `${tag}_${stamp}@example.com`,
    username: `${tag}_${stamp}`,
    password: "password123",
  });
  return { token: res.body.token, id: res.body.user.id, username: res.body.user.username };
}

async function befriend(a, b) {
  await db("friends").insert([
    { user_id: a.id, friend_id: b.id },
    { user_id: b.id, friend_id: a.id },
  ]);
}

async function addDeckCard(user, card_name, quantity, extra = {}) {
  await db("user_cards").insert({ user_id: user.id, card_name, list_type: "deck", quantity, ...extra });
}

async function addSyncedDeck(user, deck_id, deck_name, card_name, quantity) {
  await db("user_archidekt_decks").insert({ user_id: user.id, deck_id, deck_name });
  await db("user_archidekt_deck_items").insert({ user_id: user.id, deck_id, card_name, list_type: "deck", quantity });
}

const lookup = (user, name) =>
  request(app)
    .get(`/api/friends/card-decks?name=${encodeURIComponent(name)}`)
    .set("Authorization", `Bearer ${user.token}`);

describe("GET /api/friends/card-decks", () => {
  let me, alice, bob;

  beforeEach(async () => {
    me = await register("me");
    alice = await register("alice");
    bob = await register("bob");
  });

  it("requires a card name", async () => {
    const res = await lookup(me, "");
    expect(res.status).toBe(400);
  });

  it("lists named decks and puts unattributed copies under unknown", async () => {
    await befriend(me, alice);
    await addDeckCard(alice, "Sol Ring", 3);
    await addSyncedDeck(alice, "d1", "Atraxa Superfriends", "Sol Ring", 1);
    await addSyncedDeck(alice, "d2", "Krenko Goblins", "Sol Ring", 1);

    const res = await lookup(me, "sol ring");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      user_id: alice.id,
      total_quantity: 3,
      unknown_quantity: 1,
    });
    expect(res.body[0].decks.map((d) => d.deck_name)).toEqual(["Atraxa Superfriends", "Krenko Goblins"]);
  });

  it("reports an unknown deck when no synced deck holds the card", async () => {
    await befriend(me, alice);
    await addDeckCard(alice, "Fire // Ice", 1);

    const res = await lookup(me, "Fire");
    expect(res.body).toHaveLength(1);
    expect(res.body[0].decks).toEqual([]);
    expect(res.body[0].unknown_quantity).toBe(1);
  });

  it("ignores non-friends, one-way friends, blocked friends and proxies", async () => {
    const carol = await register("carol");
    const dave = await register("dave");
    await addDeckCard(alice, "Sol Ring", 1); // not a friend
    await db("friends").insert({ user_id: me.id, friend_id: bob.id }); // one-way only
    await addDeckCard(bob, "Sol Ring", 1);
    await befriend(me, carol);
    await db("blocked_users").insert({ user_id: carol.id, blocked_id: me.id });
    await addDeckCard(carol, "Sol Ring", 1);
    await befriend(me, dave);
    await addDeckCard(dave, "Sol Ring", 1, { is_proxy: true });

    const res = await lookup(me, "Sol Ring");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("does not treat a deck's wanted cards as cards in the deck", async () => {
    await befriend(me, alice);
    await addDeckCard(alice, "Sol Ring", 1, { list_type: "wishlist" });

    const res = await lookup(me, "Sol Ring");
    expect(res.body).toEqual([]);
  });
});

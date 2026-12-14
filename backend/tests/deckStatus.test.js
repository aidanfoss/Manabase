import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server.js';
import { db } from '../db/connection.js';

const register = async (name) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `${name}@example.com`, username: name, password: 'password123' });
  return { id: res.body.user.id, token: res.body.token };
};

describe('Deck viewer API', () => {
  let me;
  let friend;

  const get = (path, user = me) => request(app).get(path).set('Authorization', `Bearer ${user.token}`);
  const addDeck = (deck_id, deck_name, cards, extra = {}) =>
    db('user_archidekt_decks').insert({
      user_id: me.id, deck_id, deck_name, cards: cards && JSON.stringify(cards), ...extra
    });
  const tag = (deck_id, card_name, list_type, quantity = 1) =>
    db('user_archidekt_deck_items').insert({ user_id: me.id, deck_id, card_name, list_type, quantity });
  const give = (user, card_name, list_type = 'owned', extra = {}) =>
    db('user_cards').insert({ user_id: user.id, card_name, list_type, quantity: 1, ...extra });
  const statuses = async (deckId) => {
    const { body } = await get(`/api/decks/${deckId}`);
    return Object.fromEntries(body.cards.map((c) => [c.name, c]));
  };

  beforeEach(async () => {
    me = await register('deckowner');
    friend = await register('deckfriend');
    await db('friends').insert([
      { user_id: me.id, friend_id: friend.id, allow_trading: true },
      { user_id: friend.id, friend_id: me.id, allow_trading: true }
    ]);
  });

  it('requires a login and hides other people\'s decks', async () => {
    await addDeck('d1', 'Mine', ['Sol Ring']);
    expect((await request(app).get('/api/decks/d1')).status).toBe(401);
    expect((await get('/api/decks/d1', friend)).status).toBe(404);
    expect((await get('/api/decks', friend)).body).toEqual([]);
  });

  it('gives every card one status and counts them', async () => {
    await addDeck('d1', 'Clones', ['Sol Ring', 'Mana Crypt', 'Ancient Tomb', 'Gaea\'s Cradle', 'Island'], { commander: 'Sol Ring' });
    await give(me, 'Sol Ring');
    await give(me, 'Mana Crypt', 'owned', { is_proxy: true });
    await give(friend, 'Ancient Tomb');
    await give(friend, 'Gaea\'s Cradle', 'owned', { is_proxy: true });

    const cards = await statuses('d1');
    expect(cards['Sol Ring']).toMatchObject({ status: 'real', is_commander: true, in_this_deck: false });
    expect(cards['Mana Crypt'].status).toBe('proxy');
    expect(cards['Ancient Tomb']).toMatchObject({
      status: 'tradable', friends: [{ id: friend.id, username: 'deckfriend' }]
    });
    expect(cards['Gaea\'s Cradle']).toMatchObject({ status: 'missing', friends: [] });
    expect(cards['Island'].status).toBe('basic');

    const { body } = await get('/api/decks');
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ name: 'Clones', counts: { real: 1, proxy: 1, tradable: 1, missing: 1, basic: 1 } });
    expect(body[0].cards).toBeUndefined();
  });

  it('counts one real copy in only the deck it is tagged to', async () => {
    await addDeck('d1', 'First', ['Sol Ring']);
    await addDeck('d2', 'Second', ['Sol Ring']);
    await give(me, 'Sol Ring');
    await tag('d1', 'Sol Ring', 'owned');

    expect((await statuses('d1'))['Sol Ring']).toMatchObject({ status: 'real', in_this_deck: true, real_in_decks: [] });
    expect((await statuses('d2'))['Sol Ring']).toMatchObject({ status: 'in_use', free_real: 0, real_in_decks: ['First'] });

    await db('user_cards').where({ user_id: me.id, card_name: 'Sol Ring' }).update({ quantity: 2 });
    expect((await statuses('d2'))['Sol Ring']).toMatchObject({ status: 'real', free_real: 1 });
  });

  it('counts a card mapped to In Decks as real in that deck only', async () => {
    await addDeck('d1', 'Amalia', ['Sol Ring']);
    await addDeck('d2', 'Second', ['Sol Ring']);
    await give(me, 'Sol Ring', 'deck');
    await tag('d1', 'Sol Ring', 'deck');

    expect((await statuses('d1'))['Sol Ring']).toMatchObject({ status: 'real', in_this_deck: true, free_real: 0 });
    expect((await statuses('d2'))['Sol Ring']).toMatchObject({ status: 'in_use', free_real: 0, real_in_decks: ['Amalia'] });

    await give(me, 'Sol Ring');
    expect((await statuses('d2'))['Sol Ring']).toMatchObject({ status: 'real', free_real: 1 });
  });

  it('counts an In Decks card that no synced deck accounts for as in use, ahead of a friend who has one', async () => {
    await addDeck('d1', 'Clones', ['Doppelgang', 'Sol Ring']);
    await give(me, 'Doppelgang', 'deck');
    await give(friend, 'Doppelgang');
    await give(me, 'Sol Ring', 'deck', { is_proxy: true });

    const cards = await statuses('d1');
    expect(cards['Doppelgang']).toMatchObject({ status: 'in_use', real_in_decks: [], friends: [{ username: 'deckfriend' }] });
    expect(cards['Sol Ring'].status).toBe('proxy');
  });

  it('treats a card tagged as needing a real one as a proxy, and says when a real one is free', async () => {
    await addDeck('d1', 'Proxied', ['Mana Crypt', 'Rhystic Study']);
    await tag('d1', 'Mana Crypt', 'tradelist');
    await tag('d1', 'Rhystic Study', 'wishlist');
    await give(me, 'Mana Crypt');
    await give(me, 'Rhystic Study', 'wishlist');

    const cards = await statuses('d1');
    expect(cards['Mana Crypt']).toMatchObject({ status: 'proxy', free_real: 1 });
    expect(cards['Rhystic Study']).toMatchObject({ status: 'missing', on_proxy_list: true });
  });

  it('matches double-faced cards by front face and survives decks with no saved card list', async () => {
    await addDeck('d1', 'Faces', ['Boggart Trawler // Boggart Bog']);
    await give(me, 'Boggart Trawler');
    expect((await statuses('d1'))['Boggart Trawler // Boggart Bog'].status).toBe('real');

    await addDeck('d2', 'Old sync', null);
    await tag('d2', 'Sol Ring', 'tradelist');
    expect((await statuses('d2'))['Sol Ring'].status).toBe('proxy');
  });
});

import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../server.js';
import { db } from '../db/connection.js';

const register = async (name) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `${name}@example.com`, username: name, password: 'password123' });
  return { id: res.body.user.id, token: res.body.token };
};

const card = (user, card_name, list_type, extra = {}) => ({
  user_id: user.id, card_name, list_type, quantity: 1, ...extra
});

const getSources = (user) =>
  request(app).get('/api/collection/wishlist/sources').set('Authorization', `Bearer ${user.token}`);

describe('GET /api/collection/wishlist/sources', () => {
  it('requires a login', async () => {
    const res = await request(app).get('/api/collection/wishlist/sources');
    expect(res.status).toBe(401);
  });

  it('returns an empty object when the proxy lists are empty', async () => {
    const me = await register('sourceempty');
    const res = await getSources(me);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({});
  });

  it('counts real cards only, across printings, and lists the decks that want them', async () => {
    const me = await register('sourceme');
    await db('user_cards').insert([
      card(me, 'Breeding Pool', 'wishlist', { quantity: 3 }),
      card(me, 'Breeding Pool', 'owned', { set_code: 'RNA' }),
      card(me, 'Breeding Pool', 'owned', { set_code: 'GTC', quantity: 2 }),
      card(me, 'Ancient Tomb', 'optional_proxies'),
      card(me, 'Ancient Tomb', 'owned', { is_proxy: true }),
      card(me, 'Sol Ring', 'owned')
    ]);
    await db('user_archidekt_decks').insert({ user_id: me.id, deck_id: 'd1', deck_name: 'Temur Lands' });
    await db('user_archidekt_deck_items').insert({
      user_id: me.id, deck_id: 'd1', card_name: 'Breeding Pool', list_type: 'wishlist'
    });

    const { body } = await getSources(me);
    expect(body).toEqual({
      'Breeding Pool': { real_qty: 3, free_qty: 3, in_decks: [], friends: [], decks: ['Temur Lands'] },
      'Ancient Tomb': { real_qty: 0, free_qty: 0, in_decks: [], friends: [], decks: [] }
    });
  });

  it('covers tradelist cards too, so friends with a real copy show up', async () => {
    const me = await register('sourcetrade');
    const trader = await register('sourcetradefriend');
    await db('friends').insert([
      { user_id: me.id, friend_id: trader.id, allow_trading: true },
      { user_id: trader.id, friend_id: me.id, allow_trading: true }
    ]);
    await db('user_cards').insert([
      card(me, 'Gaea\'s Cradle', 'tradelist'),
      card(trader, 'Gaea\'s Cradle', 'owned')
    ]);
    await db('user_archidekt_decks').insert({ user_id: me.id, deck_id: 'td1', deck_name: 'Elves' });
    await db('user_archidekt_deck_items').insert({
      user_id: me.id, deck_id: 'td1', card_name: 'Gaea\'s Cradle', list_type: 'tradelist'
    });

    const { body } = await getSources(me);
    expect(body).toEqual({
      'Gaea\'s Cradle': {
        real_qty: 0, free_qty: 0, in_decks: [],
        friends: [{ id: trader.id, username: 'sourcetradefriend' }],
        decks: ['Elves']
      }
    });
  });

  it('counts real cards that are tied up in decks, and names those decks', async () => {
    const me = await register('sourcetied');
    const trader = await register('sourcetiedfriend');
    await db('friends').insert([
      { user_id: me.id, friend_id: trader.id, allow_trading: true },
      { user_id: trader.id, friend_id: me.id, allow_trading: true }
    ]);
    await db('user_cards').insert([
      ...['Doppelgang', 'Sol Ring', 'Boggart Trawler', 'Mana Crypt'].map((name) => card(me, name, 'wishlist')),
      card(me, 'Doppelgang', 'deck'),
      card(me, 'Sol Ring', 'owned', { quantity: 2 }),
      card(me, 'Boggart Trawler // Boggart Bog', 'owned'),
      card(me, 'Mana Crypt', 'deck', { is_proxy: true }),
      card(trader, 'Doppelgang', 'deck')
    ]);
    await db('user_archidekt_decks').insert([
      { user_id: me.id, deck_id: 'd1', deck_name: 'Temur Clones' },
      { user_id: me.id, deck_id: 'd2', deck_name: 'Second Clones' }
    ]);
    const tag = (deck_id, card_name, list_type) => ({ user_id: me.id, deck_id, card_name, list_type, quantity: 1 });
    await db('user_archidekt_deck_items').insert([
      tag('d1', 'Doppelgang', 'deck'),
      tag('d2', 'Doppelgang', 'wishlist'),
      tag('d1', 'Sol Ring', 'owned'),
      tag('d1', 'Boggart Trawler // Boggart Bog', 'owned')
    ]);

    const { body } = await getSources(me);
    expect(body).toEqual({
      'Doppelgang': { real_qty: 1, free_qty: 0, in_decks: ['Temur Clones'], friends: [], decks: ['Second Clones'] },
      'Sol Ring': { real_qty: 2, free_qty: 1, in_decks: ['Temur Clones'], friends: [], decks: [] },
      'Boggart Trawler': { real_qty: 1, free_qty: 0, in_decks: ['Temur Clones'], friends: [], decks: [] },
      'Mana Crypt': { real_qty: 0, free_qty: 0, in_decks: [], friends: [], decks: [] }
    });
  });

  it('only names friends when trading is allowed both ways and nobody is blocked', async () => {
    const me = await register('sourcewant');
    const trader = await register('sourcetrader');
    const oneWay = await register('sourceoneway');
    const blocked = await register('sourceblocked');
    const stranger = await register('sourcestranger');

    const link = (a, b, allow_trading) => ({ user_id: a.id, friend_id: b.id, allow_trading });
    await db('friends').insert([
      link(me, trader, true), link(trader, me, true),
      link(me, oneWay, true), link(oneWay, me, false),
      link(me, blocked, true), link(blocked, me, true)
    ]);
    await db('blocked_users').insert({ user_id: blocked.id, blocked_id: me.id });
    await db('user_cards').insert([
      card(me, 'Zagoth Triome', 'wishlist'),
      ...[trader, oneWay, blocked, stranger].map((u) => card(u, 'Zagoth Triome', 'owned'))
    ]);

    const { body } = await getSources(me);
    expect(body['Zagoth Triome'].friends).toEqual([{ id: trader.id, username: 'sourcetrader' }]);
  });
});

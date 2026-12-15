import { describe, it, expect, vi, afterEach } from 'vitest';
import axios from 'axios';
import request from 'supertest';
import app from '../server.js';
import { db } from '../db/connection.js';

const CARD = 'Liliana, the Repentant';

const deck = (id, label) => ({
  id,
  name: `Deck ${id}`,
  categories: [],
  cards: [{ quantity: 1, label, categories: [], card: { edition: { editioncode: 'zzz' }, oracleCard: { name: CARD } } }]
});

const mappings = { Have: 'owned', Need: 'tradelist' };

const register = async (name) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `${name}@example.com`, username: name, password: 'password123' });
  const auth = (req) => req.set('Authorization', `Bearer ${res.body.token}`);
  return {
    id: res.body.user.id,
    sync: async (id, label) => {
      vi.spyOn(axios, 'get').mockResolvedValue({ data: deck(id, label) });
      const synced = await auth(request(app).post(`/api/archidekt/sync/${id}`)).send({ mappings });
      expect(synced.status).toBe(200);
    },
    edit: (body) => auth(request(app).post('/api/collection/tradelist')).send({ card_name: CARD, ...body }),
    origins: async () => (await auth(request(app).get('/api/lists/origins'))).body
  };
};

const tradelist = (userId) => db('user_cards').where({ user_id: userId, list_type: 'tradelist' });

describe('Synced list cards', () => {
  afterEach(() => vi.restoreAllMocks());

  it('leaves the tradelist once a deck has the card, even if its printing was edited', async () => {
    const me = await register('OriginEdit');
    await me.sync(1, 'Need');
    const [row] = await tradelist(me.id);

    const edited = await me.edit({ id: row.id, quantity: 1, set_code: 'abc', is_foil: true });
    expect(edited.body).toMatchObject({ id: row.id, set_code: 'ABC' });
    expect(await tradelist(me.id)).toHaveLength(1);

    await me.sync(1, 'Have');
    expect(await tradelist(me.id)).toEqual([]);
  });

  it('keeps copies added by hand when the deck stops asking', async () => {
    const me = await register('OriginManual');
    await me.sync(1, 'Need');
    await db('user_cards').insert({ user_id: me.id, card_name: CARD, list_type: 'tradelist', set_code: 'ABC', quantity: 2 });

    await me.sync(1, 'Have');
    expect(await tradelist(me.id)).toMatchObject([{ set_code: 'ABC', quantity: 2 }]);
  });

  it('combines two rows when an edit gives them the same printing', async () => {
    const me = await register('OriginMerge');
    await me.sync(1, 'Need');
    const [synced] = await tradelist(me.id);
    await db('user_cards').insert({ user_id: me.id, card_name: CARD, list_type: 'tradelist', set_code: 'ABC', quantity: 2 });

    const res = await me.edit({ id: synced.id, quantity: 1, set_code: 'ABC' });
    expect(res.status).toBe(200);
    expect(await tradelist(me.id)).toMatchObject([{ set_code: 'ABC', quantity: 3 }]);

    await me.sync(1, 'Have');
    expect(await tradelist(me.id)).toMatchObject([{ quantity: 2 }]);
  });

  it('traces a card to every deck and shows copies no deck asked for', async () => {
    const me = await register('OriginTrace');
    await me.sync(1, 'Have');
    await me.sync(2, 'Have');
    expect(await me.origins()).toEqual({});

    await db('user_cards').insert({ user_id: me.id, card_name: CARD, list_type: 'tradelist', quantity: 1 });
    expect(await me.origins()).toEqual({
      [CARD]: {
        real_qty: 2,
        proxy_qty: 0,
        lists: { tradelist: 1 },
        decks: [
          { deck_id: '1', deck_name: 'Deck 1', list_type: 'owned', quantity: 1 },
          { deck_id: '2', deck_name: 'Deck 2', list_type: 'owned', quantity: 1 }
        ]
      }
    });
  });

  it('counts proxies apart from real copies', async () => {
    const me = await register('OriginProxy');
    await me.sync(1, 'Need');
    await db('user_cards').insert([
      { user_id: me.id, card_name: CARD, list_type: 'proxy', quantity: 2 },
      { user_id: me.id, card_name: CARD, list_type: 'owned', set_code: 'PRX', is_proxy: true, quantity: 1 },
      { user_id: me.id, card_name: CARD, list_type: 'owned', set_code: 'REA', quantity: 1 }
    ]);
    expect(await me.origins()).toMatchObject({
      [CARD]: {
        real_qty: 1,
        proxy_qty: 3,
        lists: { tradelist: 1 },
        decks: [{ deck_id: '1', deck_name: 'Deck 1', list_type: 'tradelist', quantity: 1 }]
      }
    });
  });

  it('requires a login to trace cards', async () => {
    expect((await request(app).get('/api/lists/origins')).status).toBe(401);
  });

  it('refreshes Archidekt lists without touching Moxfield cards', async () => {
    const me = await register('OriginRefresh');
    await me.sync(1, 'Need');
    await db('user_archidekt_decks').insert({ user_id: me.id, deck_id: 'mox', deck_name: 'Mox', source: 'moxfield' });
    await db('user_archidekt_deck_items').insert({ user_id: me.id, deck_id: 'mox', card_name: 'Sol Ring', list_type: 'tradelist', source: 'moxfield' });
    await db('user_cards').insert({ user_id: me.id, card_name: 'Sol Ring', list_type: 'tradelist', quantity: 1 });

    const user = await db('users').where({ id: me.id }).first();
    const login = await request(app).post('/api/auth/login').send({ email: user.email, password: 'password123' });
    const res = await request(app).post('/api/archidekt/refresh-lists').set('Authorization', `Bearer ${login.body.token}`);
    expect(res.body.stats.decks).toBe(1);
    expect((await tradelist(me.id)).map((c) => c.card_name).sort()).toEqual([CARD, 'Sol Ring']);
  });
});

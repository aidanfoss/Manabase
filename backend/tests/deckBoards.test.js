import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios from 'axios';
import fetch from 'node-fetch';
import request from 'supertest';
import app from '../server.js';
import { db } from '../db/connection.js';

vi.mock('node-fetch', async (importOriginal) => ({ ...(await importOriginal()), default: vi.fn() }));

const archidektCard = (name, label, categories, quantity = 1) => ({
  quantity, label: `${label},#fff`, categories, modifier: 'Normal',
  card: { oracleCard: { name }, edition: { editioncode: 'tst' } }
});

const ARCHIDEKT_DECK = {
  id: 1, name: 'Boards',
  categories: [
    { name: 'Commander', includedInDeck: true },
    { name: 'Sideboard', includedInDeck: false },
    { name: 'Bench', includedInDeck: false }
  ],
  cards: [
    archidektCard('Krenko, Mob Boss', 'Have', ['Commander']),
    archidektCard('Island', '', ['Land'], 12),
    archidektCard('Main Want', 'Getting', ['Ramp']),
    archidektCard('Side Want', 'Getting', ['Sideboard'], 2),
    archidektCard('Side Proxy', 'Proxied', ['Sideboard']),
    archidektCard('Side Owned', 'Have', ['Sideboard']),
    archidektCard('Bench Want', 'Getting', ['Bench'])
  ]
};

const MAPPINGS = { Have: 'owned', Getting: 'wishlist', Proxied: 'tradelist' };

describe('Sideboards and maybeboards', () => {
  let user;
  const as = (method, path) => request(app)[method](path).set('Authorization', `Bearer ${user.token}`);
  const list = async (list_type) => (await db('user_cards').where({ user_id: user.id, list_type }).orderBy('card_name')).map((c) => c.card_name);

  beforeEach(async () => {
    const res = await request(app).post('/api/auth/register')
      .send({ email: 'boards@example.com', username: 'boards', password: 'password123' });
    user = { id: res.body.user.id, token: res.body.token };
    vi.spyOn(axios, 'get').mockResolvedValue({ data: ARCHIDEKT_DECK });
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps excluded boards off the wishlist and tradelist but still tracks owned cards', async () => {
    const res = await as('post', '/api/archidekt/sync/1').send({ mappings: MAPPINGS });
    expect(res.body.stats).toMatchObject({ added: 3, ignored: 12, excluded: 4 });
    expect(await list('wishlist')).toEqual(['Main Want']);
    expect(await list('tradelist')).toEqual([]);
    expect(await list('owned')).toEqual(['Krenko, Mob Boss', 'Side Owned']);
  });

  it('cleans up cards an earlier sync put on the wishlist', async () => {
    await db('user_archidekt_deck_items').insert({ user_id: user.id, deck_id: '1', card_name: 'Side Want', list_type: 'wishlist', set_code: 'TST', quantity: 2 });
    await db('user_cards').insert({ user_id: user.id, card_name: 'Side Want', list_type: 'wishlist', set_code: 'TST', quantity: 3, is_foil: false, card_condition: 'NM', card_language: 'EN' });
    await as('post', '/api/archidekt/sync/1').send({ mappings: MAPPINGS });
    // The one the user added by hand stays.
    expect(await db('user_cards').where({ user_id: user.id, card_name: 'Side Want' }).first()).toMatchObject({ quantity: 1 });
  });

  it('shows both boards on the deck and adds their cards once included', async () => {
    await as('post', '/api/archidekt/sync/1').send({ mappings: MAPPINGS });

    let { body } = await as('get', '/api/decks/1');
    expect(body).toMatchObject({ total: 14, exclude_sideboard: true, lists: { owned: 2, wishlist: 1, tradelist: 0 } });
    expect(body.cards.map((c) => c.name)).toEqual(['Island', 'Krenko, Mob Boss', 'Main Want']);
    const [side, maybe] = body.boards;
    expect(side).toMatchObject({ board: 'sideboard', excluded: true, total: 4 });
    expect(side.cards.map((c) => [c.name, c.status, c.kept_off_list])).toEqual([
      ['Side Owned', 'real', null], ['Side Proxy', 'proxy', 'tradelist'], ['Side Want', 'missing', 'wishlist']
    ]);
    expect(maybe).toMatchObject({ board: 'maybeboard', excluded: true, total: 1 });

    const put = await as('put', '/api/archidekt/decks/1').send({ exclude_sideboard: false });
    expect(put.body.resynced).toBe(true);
    expect(await list('wishlist')).toEqual(['Main Want', 'Side Want']);
    expect(await list('tradelist')).toEqual(['Side Proxy']);
    ({ body } = await as('get', '/api/decks/1'));
    expect(body.boards.map((b) => b.excluded)).toEqual([false, true]);
    expect((await as('get', '/api/decks')).body[0].boards[0].cards).toBeUndefined();
  });

  it('marks a sideboard card whose real copy is in another deck as in use', async () => {
    await as('post', '/api/archidekt/sync/1').send({ mappings: MAPPINGS });
    await db('user_archidekt_decks').insert({ user_id: user.id, deck_id: '2', deck_name: 'Other' });
    await db('user_archidekt_deck_items').insert({ user_id: user.id, deck_id: '2', card_name: 'Side Want', list_type: 'owned' });

    const { body } = await as('get', '/api/decks/1');
    expect(body.boards[0].counts).toMatchObject({ in_use: 1 });
    expect(body.boards[0].cards.find((c) => c.name === 'Side Want')).toMatchObject({ status: 'in_use', real_in_decks: ['Other'] });
  });

  it('does not reactivate a deck that is being archived', async () => {
    await as('post', '/api/archidekt/sync/1').send({ mappings: MAPPINGS });
    const put = await as('put', '/api/archidekt/decks/1').send({ status: 'archived', exclude_sideboard: false });
    expect(put.body.resynced).toBe(false);
    expect((await db('user_archidekt_decks').first()).status).toBe('archived');
  });

  it('applies the same rules to Moxfield decks, which the Archidekt refresh leaves alone', async () => {
    const card = (name, quantity = 1) => ({ [name]: { quantity, card: { name, set: 'tst' } } });
    fetch.mockResolvedValue({ ok: true, json: async () => ({
      publicId: 'mox1', name: 'Mox', commanders: card('Krenko, Mob Boss'), mainboard: card('Main Want'), sideboard: card('Side Want', 3), maybeboard: card('Maybe Want')
    }) });
    const mappings = { Mainboard: 'wishlist', Sideboard: 'wishlist', Maybeboard: 'wishlist' };
    const res = await as('post', '/api/moxfield/sync/mox1').send({ mappings });
    expect(res.body.stats).toMatchObject({ added: 1, excluded: 4 });
    expect(await list('wishlist')).toEqual(['Main Want']);

    const { body } = await as('get', '/api/decks/mox1');
    expect(body.boards.map((b) => b.total)).toEqual([3, 1]);

    const refresh = await as('post', '/api/archidekt/refresh-lists');
    expect(refresh.body.stats.decks).toBe(0);
    expect(await list('wishlist')).toEqual(['Main Want']);

    await as('put', '/api/moxfield/decks/mox1').send({ exclude_maybeboard: false });
    expect(await list('wishlist')).toEqual(['Main Want', 'Maybe Want']);
  });
});

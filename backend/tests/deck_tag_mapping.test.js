import { describe, it, expect, vi, afterEach } from 'vitest';
import axios from 'axios';
import fetch from 'node-fetch';
import request from 'supertest';
import app from '../server.js';
import { db } from '../db/connection.js';

vi.mock('node-fetch', () => ({ default: vi.fn() }));

const archidektDeck = {
  id: 999001,
  name: 'Amalia',
  categories: [],
  cards: [
    { quantity: 1, label: 'Have,#37d67a', categories: ['Commander'], card: { edition: { editioncode: 'lci' }, oracleCard: { name: 'Amalia Benavides Aguirre' } } },
    { quantity: 1, label: 'Getting,#2ccce4', categories: ['Ramp'], card: { edition: { editioncode: 'c21' }, oracleCard: { name: 'Sol Ring' } } }
  ]
};

const moxfieldDeck = {
  publicId: 'amaliaMox',
  name: 'Amalia',
  commanders: { a: { quantity: 1, card: { name: 'Amalia Benavides Aguirre', set: 'lci' } } }
};

const register = async (name) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email: `${name}@example.com`, username: name, password: 'password123' });
  expect(res.status).toBe(200);
  return { token: res.body.token, userId: res.body.user.id };
};

const sync = (platform, id, token, mappings) => request(app)
  .post(`/api/${platform}/sync/${id}`)
  .set('Authorization', `Bearer ${token}`)
  .send({ mappings });

const cardsFor = (userId) => db('user_cards')
  .where({ user_id: userId })
  .select('card_name', 'list_type', 'quantity')
  .orderBy('card_name');

describe('"deck" tag mapping', () => {
  afterEach(() => vi.restoreAllMocks());

  it('imports Archidekt cards into In Decks once, even when resynced', async () => {
    vi.spyOn(axios, 'get').mockResolvedValue({ data: archidektDeck });
    const { token, userId } = await register('DeckTagArch');
    const mappings = { Have: 'deck', Getting: 'wishlist' };

    const first = await sync('archidekt', 999001, token, mappings);
    expect(first.status).toBe(200);
    expect(first.body.stats).toEqual({ added: 2, removed: 0, ignored: 0, excluded: 0 });

    const second = await sync('archidekt', 999001, token, mappings);
    expect(second.body.stats).toEqual({ added: 0, removed: 0, ignored: 0, excluded: 0 });

    expect(await cardsFor(userId)).toEqual([
      { card_name: 'Amalia Benavides Aguirre', list_type: 'deck', quantity: 1 },
      { card_name: 'Sol Ring', list_type: 'wishlist', quantity: 1 }
    ]);

    const tab = await request(app)
      .get('/api/collection/owned?list_type=deck')
      .set('Authorization', `Bearer ${token}`);
    expect(tab.status).toBe(200);
    expect(JSON.stringify(tab.body)).toContain('Amalia Benavides Aguirre');
  });

  it('moves cards rather than duplicating them when a tag is remapped', async () => {
    vi.spyOn(axios, 'get').mockResolvedValue({ data: archidektDeck });
    const { token, userId } = await register('DeckTagRemap');

    await sync('archidekt', 999001, token, { Have: 'owned' });
    await sync('archidekt', 999001, token, { Have: 'deck' });
    expect(await cardsFor(userId)).toEqual([
      { card_name: 'Amalia Benavides Aguirre', list_type: 'deck', quantity: 1 }
    ]);

    await sync('archidekt', 999001, token, { Have: 'ignore' });
    expect(await cardsFor(userId)).toEqual([]);
  });

  it('imports Moxfield cards into In Decks', async () => {
    fetch.mockResolvedValue({ ok: true, status: 200, json: async () => moxfieldDeck });
    const { token, userId } = await register('DeckTagMox');

    const res = await sync('moxfield', 'amaliaMox', token, { Commanders: 'deck' });
    expect(res.status).toBe(200);
    expect(await cardsFor(userId)).toEqual([
      { card_name: 'Amalia Benavides Aguirre', list_type: 'deck', quantity: 1 }
    ]);
  });
});

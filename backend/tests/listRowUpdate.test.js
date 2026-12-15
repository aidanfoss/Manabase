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

const insert = async (user, set_code) => {
  const [row] = await db('user_cards')
    .insert({ user_id: user.id, card_name: 'Knight of the White Orchid', list_type: 'tradelist', quantity: 1, set_code })
    .returning('*');
  return row;
};

const post = (user, body) =>
  request(app).post('/api/lists').set('Authorization', `Bearer ${user.token}`)
    .send({ card_name: 'Knight of the White Orchid', list_kind: 'tradelist', ...body });

// Two decks can ask for different printings, so one card can have two rows.
describe('POST /api/lists with an id', () => {
  it('changes only that row when the card has a row per printing', async () => {
    const me = await register('rowupdate');
    const first = await insert(me, 'ZEN');
    const second = await insert(me, 'C21');

    expect((await post(me, { id: second.id, quantity: 3 })).status).toBe(200);
    expect((await db('user_cards').where({ id: first.id }).first()).quantity).toBe(1);
    expect((await db('user_cards').where({ id: second.id }).first()).quantity).toBe(3);

    const res = await post(me, { id: first.id, quantity: 0 });
    expect(res.body.deleted).toBe(true);
    expect(await db('user_cards').where({ id: first.id }).first()).toBeUndefined();
    expect((await db('user_cards').where({ id: second.id }).first()).quantity).toBe(3);
  });

  it('refuses a row that belongs to someone else', async () => {
    const me = await register('rowupdateme');
    const other = await register('rowupdateother');
    const theirs = await insert(other, 'ZEN');

    expect((await post(me, { id: theirs.id, quantity: 5 })).status).toBe(404);
    expect((await db('user_cards').where({ id: theirs.id }).first()).quantity).toBe(1);
  });
});

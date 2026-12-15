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

const insertCard = async (user, list_type, quantity) => {
  const [row] = await db('user_cards')
    .insert({ user_id: user.id, card_name: 'Sol Ring', list_type, quantity, set_code: 'C21' })
    .returning('*');
  return row;
};

const setQuantity = (user, list_type, row, quantity) =>
  request(app)
    .post(`/api/collection/${list_type}`)
    .set('Authorization', `Bearer ${user.token}`)
    .send({ id: row.id, card_name: row.card_name, set_code: row.set_code, quantity });

describe.each(['tradelist', 'wishlist'])('POST /api/collection/%s quantity stepper', (list_type) => {
  it('sets the quantity on the row instead of adding to it', async () => {
    const me = await register(`qtyset${list_type}`);
    const row = await insertCard(me, list_type, 3);

    const res = await setQuantity(me, list_type, row, 2);

    expect(res.status).toBe(200);
    const saved = await db('user_cards').where({ id: row.id }).first();
    expect(saved.quantity).toBe(2);
  });

  it('removes the card when the last copy is taken off', async () => {
    const me = await register(`qtyzero${list_type}`);
    const row = await insertCard(me, list_type, 1);

    const res = await setQuantity(me, list_type, row, 0);

    expect(res.status).toBe(200);
    expect(res.body.deleted).toBe(true);
    expect(await db('user_cards').where({ id: row.id }).first()).toBeUndefined();
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../server.js';
import { db } from '../db/connection.js';

const register = async (name, email = `${name}@example.com`) => {
  const res = await request(app).post('/api/auth/register').send({ email, username: name, password: 'password123' });
  return { id: res.body.user.id, token: res.body.token };
};

describe('Admin proxy access', () => {
  let admin;
  let owner;
  let viewer;

  const as = (user, method, path) => request(app)[method](path).set('Authorization', `Bearer ${user.token}`);
  const force = (forced, by = admin) =>
    as(by, 'put', '/api/admin/proxy-access').send({ owner_id: owner.id, viewer_id: viewer.id, forced });
  const queue = async (user) => (await as(user, 'get', '/api/proxy-orders/friends-queue')).body.cards.map((c) => c.card_name);

  beforeEach(async () => {
    admin = await request(app).post('/api/auth/dev-login').then((res) => ({ token: res.body.token }));
    owner = await register('ProxyOwner');
    viewer = await register('ProxyViewer');
    await db('friends').insert([
      { user_id: owner.id, friend_id: viewer.id },
      { user_id: viewer.id, friend_id: owner.id }
    ]);
    await db('user_cards').insert([
      { user_id: owner.id, card_name: 'Black Lotus', list_type: 'wishlist', quantity: 1 },
      { user_id: viewer.id, card_name: 'Sol Ring', list_type: 'wishlist', quantity: 1 }
    ]);
  });

  it('is only for admins', async () => {
    expect((await request(app).get('/api/admin/proxy-access')).status).toBe(401);
    expect((await as(viewer, 'get', '/api/admin/proxy-access')).status).toBe(403);
    expect((await force(true, viewer)).status).toBe(403);
    expect(await queue(viewer)).toEqual(['Sol Ring']);
  });

  it('shares one direction, and the owner cannot turn it off', async () => {
    expect((await force(true)).status).toBe(200);
    expect((await queue(viewer)).sort()).toEqual(['Black Lotus', 'Sol Ring']);
    expect(await queue(owner)).toEqual(['Black Lotus']);

    await as(owner, 'put', `/api/friends/${viewer.id}/settings`).send({ allow_proxy_orders: false, proxy_orders_forced: false });
    expect(await queue(viewer)).toHaveLength(2);
    expect((await as(owner, 'get', '/api/friends')).body[0]).toMatchObject({ allow_proxy_orders: false, proxy_orders_forced: true, friend_allows_proxy_orders: false });
    expect((await as(viewer, 'get', '/api/friends')).body[0]).toMatchObject({ proxy_orders_forced: false, friend_allows_proxy_orders: true });
  });

  it('lets the viewer order the cards', async () => {
    const order = () => as(viewer, 'post', '/api/proxy-orders/confirm')
      .send({ cards: [{ user_id: owner.id, card_name: 'Black Lotus', quantity: 1 }] });
    expect((await order()).status).toBe(403);
    await force(true);
    expect((await order()).status).toBe(200);
  });

  it('goes back to the owner\'s own choice when it is lifted', async () => {
    await force(true);
    await force(false);
    expect(await queue(viewer)).toEqual(['Sol Ring']);

    await as(owner, 'put', `/api/friends/${viewer.id}/settings`).send({ allow_proxy_orders: true });
    await force(true);
    await force(false);
    expect(await queue(viewer)).toHaveLength(2);
  });

  it('ends when the friendship does', async () => {
    await force(true);
    await as(owner, 'delete', `/api/friends/${viewer.id}`);
    expect(await queue(viewer)).toEqual(['Sol Ring']);
    expect((await force(true)).status).toBe(404);
  });

  it('lists and searches friendships, and rejects bad input', async () => {
    const all = (await as(admin, 'get', '/api/admin/proxy-access')).body;
    expect(all.total).toBe(2);
    expect(all.rows[0]).toMatchObject({ owner_name: 'ProxyOwner', viewer_name: 'ProxyViewer', allowed: false, forced: false });
    expect((await as(admin, 'get', '/api/admin/proxy-access?q=PROXYOWNER')).body.total).toBe(2);
    expect((await as(admin, 'get', '/api/admin/proxy-access?q=%25')).body.total).toBe(0);
    expect((await as(admin, 'put', '/api/admin/proxy-access').send({ owner_id: owner.id, viewer_id: viewer.id, forced: 'yes' })).status).toBe(400);
  });
});

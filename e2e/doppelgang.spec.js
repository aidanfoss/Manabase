import { test, expect } from '@playwright/test';

const PASSWORD = 'password123';

// Reuses the same two accounts between runs so local databases do not fill up.
async function getSession(request, name) {
  const email = `${name.toLowerCase()}@example.com`;
  let res = await request.post('/api/auth/login', { data: { email, password: PASSWORD } });
  if (!res.ok()) {
    res = await request.post('/api/auth/register', { data: { email, username: name, password: PASSWORD } });
  }
  expect(res.ok()).toBeTruthy();
  const { token, user } = await res.json();
  return { token, user, headers: { Authorization: `Bearer ${token}` } };
}

async function befriend(request, a, b) {
  await request.post('/api/friends/request', { headers: a.headers, data: { target: b.user.id } });
  const { incoming } = await (await request.get('/api/friends/requests', { headers: b.headers })).json();
  const pending = incoming.find((r) => JSON.stringify(r).includes(a.user.id));
  if (pending) {
    await request.post(`/api/friends/requests/${pending.request_id}/accept`, { headers: b.headers, data: {} });
  }
  for (const [me, friend] of [[a, b], [b, a]]) {
    await request.put(`/api/friends/${friend.user.id}/settings`, { headers: me.headers, data: { allow_trading: true } });
  }
}

async function setOwned(request, session, names) {
  const { cards } = await (await request.get('/api/collection/owned?limit=500', { headers: session.headers })).json();
  for (const { id } of cards) {
    await request.post('/api/collection/owned', { headers: session.headers, data: { id, card_name: 'x', quantity: 0 } });
  }
  for (const card_name of names) {
    await request.post('/api/collection/owned', { headers: session.headers, data: { card_name, quantity: 1 } });
  }
}

test.describe('Doppelgang landing page', () => {
  test('X controls how many cards are copied', async ({ page }) => {
    await page.goto('/');
    const copies = page.locator('.dg-copy-row .dg-card');
    await expect(copies).toHaveCount(9);

    await page.getByRole('button', { name: '4', exact: true }).click();
    await expect(copies).toHaveCount(16);
    await expect(page.getByText('4 real cards, 4 copies of each, 16 proxies.')).toBeVisible();
    await expect(page.getByText(/X = 4 costs 14 mana/)).toBeVisible();
  });

  test('does not scroll sideways on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    for (const x of ['1', '2', '3', '4']) {
      await page.getByRole('button', { name: x, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
      const overflow = await page.locator('.dg-stage').evaluate((el) =>
        [...el.querySelectorAll('.dg-card')].some((c) => c.getBoundingClientRect().right > 360));
      expect(overflow).toBe(false);
    }
  });
});

test.describe('Proxy list', () => {
  let me;
  let friend;

  // Log in once: the auth routes are rate limited.
  test.beforeAll(async ({ request }) => {
    me = await getSession(request, 'E2EProxyMe');
    friend = await getSession(request, 'E2EProxyFriend');
    await befriend(request, me, friend);
  });

  test.beforeEach(async ({ request, page }) => {
    await setOwned(request, me, ['Breeding Pool']);
    await setOwned(request, friend, ['Ancient Tomb']);

    const list = await (await request.get('/api/lists/proxy_wishlist', { headers: me.headers })).json();
    if (list.length) {
      await request.post('/api/lists/bulk-delete', { headers: me.headers, data: { ids: list.map((c) => c.id) } });
    }
    await request.post('/api/lists/bulk', {
      headers: me.headers,
      data: {
        list_kind: 'proxy_wishlist',
        cards: [
          { card_name: 'Breeding Pool', quantity: 3 },
          { card_name: 'Ancient Tomb', quantity: 2 },
          { card_name: 'Zagoth Triome', quantity: 1 },
        ],
      },
    });

    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('token', token);
      localStorage.setItem('cookie_consent', 'accepted');
      localStorage.setItem(`onboarding_seen_${user.id}`, 'true');
    }, me);
    await page.goto('/wishlist');
  });

  test('shows whether a real card stands behind each proxy', async ({ page }) => {
    const row = (name) => page.getByRole('region', { name, exact: true });
    await expect(row('Breeding Pool')).toContainText('1 real in your collection');
    await expect(row('Breeding Pool').locator('.dg-card.copy')).toHaveCount(3);
    await expect(row('Ancient Tomb')).toContainText('E2EProxyFriend has a real one');
    await expect(row('Zagoth Triome')).toContainText('No real one yet');
    await expect(row('Zagoth Triome').locator('.dg-card.missing')).toHaveCount(1);
    await expect(page.getByText('6 proxies at $0.25 each, $1.50')).toBeVisible();

    await row('Ancient Tomb').getByRole('link', { name: 'Trade with E2EProxyFriend' }).click();
    await expect(page.getByRole('heading', { name: 'Trading with E2EProxyFriend' })).toBeVisible();
  });

  test('sets apart cards whose real copy is in another deck', async ({ page }) => {
    const source = (extra) => ({ real_qty: 0, free_qty: 0, in_decks: [], friends: [], decks: [], ...extra });
    await page.route(/\/api\/collection\/wishlist\/sources$/, (route) => route.fulfill({
      json: {
        'Breeding Pool': source({ real_qty: 2, free_qty: 1, in_decks: ['Temur Lands'] }),
        'Ancient Tomb': source({ real_qty: 1, in_decks: ['Temur Lands'] }),
        'Zagoth Triome': source(),
      },
    }));
    await page.reload();

    const inUse = page.getByRole('region', { name: 'In use in another deck' });
    await expect(inUse.getByTestId('proxy-row')).toHaveCount(1);
    await expect(inUse).toContainText('Your real one is in Temur Lands');
    await expect(inUse.getByRole('button', { name: 'I own one' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Breeding Pool', exact: true })).toContainText('2 real, 1 not in a deck');
    await expect(page.getByRole('region', { name: 'Zagoth Triome', exact: true })).toContainText('No real one yet');
  });

  test('adds copies and marks a card as owned', async ({ page }) => {
    const triome = page.getByRole('region', { name: 'Zagoth Triome', exact: true });
    await triome.getByRole('button', { name: 'Add a copy of Zagoth Triome' }).click();
    await expect(triome.locator('.dg-card.copy')).toHaveCount(2);
    await expect(page.getByText('7 proxies at $0.25 each, $1.75')).toBeVisible();

    await triome.getByRole('button', { name: 'I own one' }).click();
    await expect(triome).toContainText('1 real in your collection');
    await expect(triome.getByRole('button', { name: 'I own one' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Review order' }).click();
    await expect(page.locator('.modal-overlay').first()).toBeVisible();
  });
});

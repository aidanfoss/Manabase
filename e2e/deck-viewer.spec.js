import { test, expect } from '@playwright/test';

const card = (name, status, extra = {}) => ({
  name, status, is_commander: false, in_this_deck: false, free_real: 0, real_in_decks: [], friends: [], on_proxy_list: false, ...extra,
});

const DECK = {
  deck_id: 'demo', name: 'Clone Party', commander: 'Sol Ring', source: 'archidekt', status: 'active',
  counts: { real: 1, proxy: 1, in_use: 1, tradable: 1, missing: 2, basic: 1 },
  cards: [
    card('Ancient Tomb', 'tradable', { friends: [{ id: 'friend-1', username: 'Mira' }] }),
    card('Doppelgang', 'missing'),
    card('Island', 'basic'),
    card('Mana Crypt', 'proxy', { in_this_deck: true }),
    card('Sol Ring', 'real', { is_commander: true }),
    card('Spore Frog', 'in_use', { real_in_decks: ['Muldrotha'] }),
    card('Zagoth Triome', 'missing'),
  ],
};

// Decks come from Archidekt or Moxfield, so the deck answers are faked here.
// How a status is worked out is covered by backend/tests/deckStatus.test.js.
test.describe('Deck viewer', () => {
  let session;

  test.beforeAll(async ({ request }) => {
    session = await (await request.post('/api/auth/dev-login')).json();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(({ token, user }) => {
      localStorage.setItem('token', token);
      localStorage.setItem('cookie_consent', 'accepted');
      localStorage.setItem(`onboarding_seen_${user.id}`, 'true');
    }, session);
    const { cards, ...summary } = DECK;
    await page.route(/\/api\/decks$/, (route) => route.fulfill({ json: [summary, { ...summary, deck_id: 'other', name: 'Other Deck' }] }));
    await page.route(/\/api\/decks\/demo$/, (route) => route.fulfill({ json: DECK }));
    await page.route(/\/api\/decks\/other$/, (route) => route.fulfill({ json: { ...DECK, deck_id: 'other', name: 'Other Deck' } }));
    await page.goto('/decks/demo');
    await expect(page.getByRole('heading', { name: 'Clone Party' })).toBeVisible();
  });

  test('groups every card by status and filters', async ({ page }) => {
    const group = (name) => page.getByRole('region', { name, exact: true });
    await expect(group('Real').locator('.dg-card.real')).toHaveCount(1);
    await expect(group('Proxies').locator('.dg-card.copy')).toHaveCount(1);
    await expect(group('Missing').locator('.dg-card.missing')).toHaveCount(2);
    await expect(group('In use in another deck').locator('.dg-card.real')).toHaveCount(1);
    await expect(group('In use in another deck')).toContainText('Your real one is in Muldrotha');
    await expect(group('In use in another deck').getByRole('button', { name: 'Add Spore Frog to proxy list' })).toBeVisible();
    await expect(group('A friend has the real one').getByRole('link', { name: 'Trade with Mira' }))
      .toHaveAttribute('href', '/trade?partner=friend-1');
    await expect(page.getByText('Basic lands are not tracked: Island.')).toBeVisible();

    await page.getByRole('button', { name: '1 Proxy' }).click();
    await expect(page.locator('.dv-card')).toHaveCount(1);
    await expect(page.locator('.dv-card')).toContainText('Mana Crypt');
  });

  test('adds missing cards to the proxy list', async ({ page }) => {
    let sent;
    await page.route(/\/api\/lists\/bulk$/, (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({ json: { ok: true } });
    });
    await page.getByRole('button', { name: 'Add all 2 to proxy list' }).click();
    await expect(page.getByRole('region', { name: 'Missing', exact: true }).getByText('On your proxy list')).toHaveCount(2);
    expect(sent).toEqual({
      list_kind: 'proxy_wishlist',
      cards: [{ card_name: 'Doppelgang', quantity: 1 }, { card_name: 'Zagoth Triome', quantity: 1 }],
    });
  });

  test('switches decks and fits a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByLabel('Deck', { exact: true }).selectOption('other');
    await expect(page).toHaveURL(/\/decks\/other$/);
    await expect(page.getByRole('heading', { name: 'Other Deck', exact: true })).toBeVisible();
  });
});

import { test, expect } from '@playwright/test';

const card = (name, status, extra = {}) => ({
  name, status, quantity: 1, kept_off_list: null, is_commander: false, in_this_deck: false, free_real: 0, real_in_decks: [], friends: [], on_proxy_list: false, ...extra,
});

const DECK = {
  deck_id: 'demo', name: 'Clone Party', commander: 'Sol Ring', source: 'archidekt', status: 'active',
  exclude_sideboard: true, exclude_maybeboard: true, lists: { owned: 1, deck: 0, tradelist: 1, wishlist: 0 }, total: 7,
  updated_at: '2026-01-01 00:00:00',
  counts: { real: 1, proxy: 1, in_use: 1, tradable: 1, missing: 2, basic: 1 },
  boards: [
    {
      board: 'sideboard', excluded: true, total: 3, counts: { real: 0, proxy: 0, in_use: 1, tradable: 0, missing: 1, basic: 0 },
      cards: [card('Rest in Peace', 'missing', { quantity: 2, kept_off_list: 'wishlist' }), card('Shadowspear', 'in_use', { real_in_decks: ['Muldrotha'] })],
    },
    { board: 'maybeboard', excluded: true, total: 0, counts: { real: 0, proxy: 0, in_use: 0, tradable: 0, missing: 0, basic: 0 }, cards: [] },
  ],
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
    const { cards, ...summary } = DECK; // the list endpoint leaves out cards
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

  test('shows the sideboard and lets you include it', async ({ page }) => {
    const side = page.getByRole('region', { name: 'Sideboard', exact: true });
    await expect(side).toContainText('2 tagged cards stay off your wishlist and tradelist');
    await expect(side.getByRole('listitem').filter({ hasText: 'Rest in Peace' })).toContainText('Tagged for your wishlist, not added');
    await expect(side.getByRole('listitem').filter({ hasText: 'Shadowspear' })).toContainText('Your real one is in Muldrotha');
    await expect(page.getByRole('region', { name: 'Maybeboard and cuts' })).toHaveCount(0);

    let sent;
    await page.route(/\/api\/archidekt\/decks\/demo$/, (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({ json: { resynced: true } });
    });
    const boards = DECK.boards.map((b) => (b.board === 'sideboard' ? { ...b, excluded: false } : b));
    await page.route(/\/api\/decks\/demo$/, (route) => route.fulfill({ json: { ...DECK, boards } }));
    await side.getByRole('button', { name: 'Include sideboard' }).click();
    await expect(side.getByRole('button', { name: 'Leave out sideboard' })).toBeVisible();
    expect(sent).toEqual({ exclude_sideboard: false });
  });

  test('syncs the deck and opens its settings from the menu', async ({ page }) => {
    await page.route(/\/api\/archidekt\/sync\/demo$/, (route) => route.fulfill({ json: { stats: { added: 1, removed: 2, ignored: 0, excluded: 2 } } }));
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByText('Synced Clone Party. 1 added, 2 removed, 2 kept off your lists.')).toBeVisible();

    const trigger = page.getByRole('button', { name: 'Deck options' });
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.route(/\/api\/archidekt\/deck\/demo$/, (route) => route.fulfill({ json: { id: 'demo', name: 'Clone Party', cards: [], categories: [] } }));
    await page.getByRole('button', { name: 'Tag mappings and settings' }).click();
    await expect(page.getByRole('heading', { name: 'Deck settings' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to deck' }).click();
    await expect(page.getByRole('heading', { name: 'Clone Party' })).toBeVisible();
  });

  test('switches decks and fits a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.getByLabel('Deck', { exact: true }).selectOption('other');
    await expect(page).toHaveURL(/\/decks\/other$/);
    await expect(page.getByRole('heading', { name: 'Other Deck', exact: true })).toBeVisible();
  });
});

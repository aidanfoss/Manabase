import { test, expect } from '@playwright/test';

const CARD = 'Liliana, the Repentant';
const from = (deck_id, deck_name, list_type) => ({ deck_id, deck_name, list_type, quantity: 1 });

// Synced decks come from Archidekt or Moxfield, so the trace answer is faked here.
// How it is worked out is covered by backend/tests/cardOrigins.test.js.
const ORIGINS = {
  [CARD]: {
    real_qty: 2,
    lists: { tradelist: 1 },
    decks: [from('1', 'Zombie Party', 'owned'), from('2', 'Planeswalker Pile', 'owned')],
  },
  'Sol Ring': {
    real_qty: 1,
    lists: { tradelist: 1, wishlist: 3 },
    decks: [from('1', 'Zombie Party', 'tradelist'), from('1', 'Zombie Party', 'wishlist'), from('2', 'Planeswalker Pile', 'wishlist')],
  },
};
const row = (id, card_name, list_type, quantity = 1) => ({
  id, card_name, list_type, quantity, set_code: '', collector_number: '', is_foil: 0, card_condition: 'NM', card_language: 'EN',
});

test.describe('Card trace', () => {
  test.beforeEach(async ({ page, request }) => {
    const { token, user } = await (await request.post('/api/auth/dev-login')).json();
    await page.addInitScript(([t, id]) => {
      localStorage.setItem('token', t);
      localStorage.setItem('cookie_consent', 'accepted');
      localStorage.setItem(`onboarding_seen_${id}`, 'true');
    }, [token, user.id]);
    await page.route(/\/api\/lists\/origins$/, (route) => route.fulfill({ json: ORIGINS }));
  });

  test('tradelist shows where a card comes from and edits the same row', async ({ page }) => {
    const posts = [];
    await page.route(/\/api\/lists\/tradelist$/, (route) =>
      route.fulfill({ json: [row('a', CARD, 'tradelist'), row('b', 'Sol Ring', 'tradelist')] }));
    await page.route(/\/api\/lists$/, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: {} });
    });
    // The tradelist lives with the other want lists; the old trade-page tab redirects there.
    await page.goto('/trade?tab=manage');
    await expect(page).toHaveURL(/\/wishlist\?list=tradelist/);

    const liliana = page.getByTestId('trade-row').filter({ hasText: CARD });
    await liliana.getByText('Not from a synced deck, and you own 2').click();
    await expect(liliana.locator('.card-trace li.here')).toHaveText(/Added by hand or left over\s*1\s*Tradelist/);
    await expect(liliana.locator('.card-trace li:not(.here)')).toHaveText([/Zombie Party1Collection/, /Planeswalker Pile1Collection/]);
    await expect(page.getByTestId('trade-row').filter({ hasText: 'Sol Ring' }).getByText('From Zombie Party', { exact: true })).toBeVisible();

    await liliana.getByRole('button', { name: `Want one more ${CARD}` }).click();
    await expect.poll(() => posts).toEqual([expect.objectContaining({ card_name: CARD, list_kind: 'tradelist', quantity: 2 })]);

    // The minus button can take off the last copy, which removes the card.
    await liliana.getByRole('button', { name: `Remove ${CARD} from tradelist` }).click();
    await expect.poll(() => posts.at(-1)).toEqual(expect.objectContaining({ card_name: CARD, list_kind: 'tradelist', quantity: 0 }));
  });

  test('tradelist shows a card once when two decks asked for different printings', async ({ page }) => {
    const KNIGHT = 'Knight of the White Orchid';
    const posts = [];
    await page.route(/\/api\/lists\/tradelist$/, (route) => route.fulfill({ json: [
      { ...row('k1', KNIGHT, 'tradelist'), set_code: 'ZEN' },
      { ...row('k2', KNIGHT, 'tradelist'), set_code: 'C21' },
    ] }));
    await page.route(/\/api\/collection\/wishlist\/sources$/, (route) => route.fulfill({ json: {
      [KNIGHT]: { real_qty: 0, free_qty: 0, in_decks: [], friends: [], decks: ['Shtola Clones', 'You did this to each other'] },
    } }));
    await page.route(/\/api\/lists$/, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ json: {} });
    });
    await page.goto('/wishlist?list=tradelist');

    const knights = page.getByTestId('trade-row').filter({ hasText: KNIGHT });
    await expect(knights).toHaveCount(1);
    await expect(knights.locator('.dg-stepper output')).toHaveText('2');
    await expect(knights.getByText('Printings: ZEN, C21')).toBeVisible();
    await expect(knights.locator('.dg-copies')).toContainText('Shtola Clones');
    await expect(knights.locator('.dg-copies')).toContainText('You did this to each other');

    // Edits go to one exact row, not whichever row has the card's name.
    await knights.getByRole('button', { name: `Want one fewer ${KNIGHT}` }).click();
    await expect.poll(() => posts).toEqual([expect.objectContaining({ id: 'k2', list_kind: 'tradelist', quantity: 0 })]);
  });

  test('proxy list names the decks and the copies added by hand', async ({ page }) => {
    await page.route(/\/api\/lists\/proxy_wishlist$/, (route) => route.fulfill({ json: [row('c', 'Sol Ring', 'wishlist', 3)] }));
    await page.route(/\/api\/collection\/wishlist$/, (route) => route.fulfill({ json: [row('c', 'Sol Ring', 'wishlist', 3)] }));
    await page.goto('/wishlist');

    const solRing = page.getByTestId('proxy-row').filter({ hasText: 'Sol Ring' });
    await solRing.getByText('From 2 decks, plus 1 not from a deck').click();
    await expect(solRing.locator('.card-trace li.here')).toHaveCount(3);
  });
});

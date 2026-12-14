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
  return res.json();
}

async function befriend(request, a, b) {
  const auth = (s) => ({ Authorization: `Bearer ${s.token}` });
  await request.post('/api/friends/request', { headers: auth(a), data: { target: b.user.id } });
  const { incoming } = await (await request.get('/api/friends/requests', { headers: auth(b) })).json();
  const pending = incoming.find((r) => JSON.stringify(r).includes(a.user.id));
  if (pending) {
    await request.post(`/api/friends/requests/${pending.request_id}/accept`, { headers: auth(b), data: {} });
  }
  for (const [me, friend] of [[a, b], [b, a]]) {
    await request.put(`/api/friends/${friend.user.id}/settings`, { headers: auth(me), data: { allow_trading: true } });
  }
}

async function openChat(browser, session, friendName) {
  const context = await browser.newContext();
  await context.addInitScript(({ token, user }) => {
    localStorage.setItem('token', token);
    localStorage.setItem('cookie_consent', 'accepted');
    localStorage.setItem(`onboarding_seen_${user.id}`, 'true');
  }, session);
  const page = await context.newPage();
  await page.goto('/friends');
  await expect(page.getByText(friendName, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Trade DM' }).click();
  await expect(page.getByPlaceholder(`Message ${friendName}...`)).toBeVisible();
  return page;
}

test.describe('Chat IOUs and trades', () => {
  let giver;
  let receiver;

  test.beforeEach(async ({ request }) => {
    giver = await getSession(request, 'E2EIouGiver');
    receiver = await getSession(request, 'E2EIouReceiver');
    await befriend(request, giver, receiver);
  });

  test('logs an IOU that the friend confirms live, then settles it', async ({ browser }) => {
    const giverPage = await openChat(browser, giver, 'E2EIouReceiver');
    const receiverPage = await openChat(browser, receiver, 'E2EIouGiver');
    const note = `Pack pull ${Date.now()}`;

    await giverPage.getByRole('button', { name: 'Log IOU' }).click();
    await giverPage.getByLabel('Value ($)').fill('2.50');
    await giverPage.getByLabel('Card (optional)').fill('Sol Ring');
    await giverPage.getByLabel('Note (optional)').fill(note);
    await giverPage.screenshot({ path: 'test-results/iou-form.png' });
    await giverPage.getByRole('form').getByRole('button', { name: 'Log IOU', exact: true }).click();

    const sent = giverPage.getByTestId('iou-card').filter({ hasText: note });
    const received = receiverPage.getByTestId('iou-card').filter({ hasText: note });
    await expect(sent).toHaveCount(1);
    await expect(sent).toContainText('E2EIouReceiver owes you');
    await expect(received).toContainText('You owe E2EIouGiver');
    await expect(received).toContainText('$2.50');
    await receiverPage.screenshot({ path: 'test-results/iou-received.png' });

    await received.getByRole('button', { name: 'Confirm' }).click();
    await expect(received).toContainText('Confirmed');
    await expect(sent).toContainText('Confirmed');
    await expect(received.getByRole('button')).toHaveCount(0);

    // The debtor sees it in the ledger, and it disappears live once settled in chat.
    await receiverPage.goto('/trade?tab=history');
    const row = receiverPage.locator('.ledger-iou-row').filter({ hasText: note });
    await expect(row).toContainText('You owe E2EIouGiver $2.50 for Sol Ring');
    await row.scrollIntoViewIfNeeded();
    await receiverPage.screenshot({ path: 'test-results/iou-ledger.png' });

    await sent.getByRole('button', { name: 'Mark settled' }).click();
    await giverPage.screenshot({ path: 'test-results/iou-settle.png' });
    await sent.getByRole('button', { name: 'Yes, settle it' }).click();
    await expect(sent).toContainText('Settled');
    await expect(row).toHaveCount(0);
  });

  test('starts a trade with the friend from chat', async ({ browser }) => {
    const page = await openChat(browser, giver, 'E2EIouReceiver');
    await page.getByRole('button', { name: 'Start trade' }).click();
    const heading = page.getByRole('heading', { name: 'Trading with E2EIouReceiver' });
    await expect(heading).toBeVisible();
    await page.screenshot({ path: 'test-results/iou-trade.png' });

    // Going back must stick, and the button must work again from the trade page.
    await page.getByRole('button', { name: /Back to Matchmaker/ }).click();
    await expect(page.getByRole('heading', { name: /Playgroup Wishlist Matches/ })).toBeVisible();
    await expect(heading).toHaveCount(0);
    await page.getByRole('button', { name: 'Start trade' }).click();
    await expect(heading).toBeVisible();
  });
});

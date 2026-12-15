import { test, expect } from '@playwright/test';

const PASSWORD = 'password123';
const auth = (s) => ({ Authorization: `Bearer ${s.token}` });

// Reuses the same accounts between runs so local databases do not fill up.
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

async function signedInPage(browser, session) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(({ token, user }) => {
    localStorage.setItem('token', token);
    localStorage.setItem('cookie_consent', 'accepted');
    localStorage.setItem(`onboarding_seen_${user.id}`, 'true');
  }, session);
  const page = await context.newPage();
  await page.goto('/friends');
  return page;
}

test.describe('Messages dock', () => {
  let owner, traderName, trader, other;
  const otherName = 'E2EDockOther';

  test.beforeAll(async ({ request }) => {
    traderName = 'E2EDockTrader';
    owner = await getSession(request, 'E2EDockOwner');
    trader = await getSession(request, traderName);
    other = await getSession(request, otherName);
    await befriend(request, owner, trader);
    await befriend(request, owner, other);
  });

  test('opens several DMs from the Messages button and shows trade logs', async ({ browser, request }) => {
    const note = `Dock check ${Date.now()}`;
    const proposal = await request.post('/api/trade/propose', {
      headers: auth(owner),
      data: { partnerId: trader.user.id, offer: [{ card_name: 'Sol Ring', quantity: 2 }], demand: [] },
    });
    expect(proposal.ok()).toBeTruthy();
    await request.post(`/api/messages/${other.user.id}`, { headers: auth(owner), data: { content: note } });

    const page = await signedInPage(browser, owner);
    const fab = page.locator('button.chat-fab');
    await expect(fab).toBeVisible();

    // Menu lists conversations; open the trader first
    await fab.click();
    const menu = page.getByRole('dialog', { name: 'Messages' });
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: new RegExp(traderName) }).click();
    await expect(menu).toBeHidden();

    const traderChat = page.getByRole('region', { name: `Chat with ${traderName}` });
    const log = traderChat.getByTestId('trade-log-card').last();
    await expect(log).toContainText('You proposed a trade');
    await expect(log).toContainText('Sol Ring');

    // A second DM opens next to the first one
    await fab.click();
    await menu.getByRole('button', { name: new RegExp(otherName) }).click();
    const otherChat = page.getByRole('region', { name: `Chat with ${otherName}` });
    await expect(otherChat).toContainText(note);
    await expect(traderChat).toBeVisible();

    // Minimize keeps the window docked with only its header
    await traderChat.getByRole('button', { name: 'Minimize chat' }).click();
    await expect(traderChat.getByRole('log')).toHaveCount(0);
    await traderChat.getByRole('button', { name: 'Expand chat' }).first().click();
    await expect(traderChat.getByRole('log')).toBeVisible();

    await page.screenshot({ path: 'test-results/chat-dock-owner.png' });

    // Close one window, the other stays
    await otherChat.getByRole('button', { name: 'Close chat' }).click();
    await expect(otherChat).toHaveCount(0);
    await expect(traderChat).toBeVisible();

    // The partner sees the same log entry from their side
    const traderPage = await signedInPage(browser, trader);
    await traderPage.locator('button.chat-fab').click();
    await traderPage.getByRole('dialog', { name: 'Messages' }).getByRole('button', { name: /E2EDockOwner/ }).click();
    const theirLog = traderPage.getByRole('region', { name: 'Chat with E2EDockOwner' }).getByTestId('trade-log-card').last();
    await expect(theirLog).toContainText('E2EDockOwner proposed a trade');
    await expect(theirLog).toContainText('You get');
    await traderPage.screenshot({ path: 'test-results/chat-dock-trader.png' });
  });
});

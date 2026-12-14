import { test, expect } from '@playwright/test';

const PASSWORD = 'password123';
const OWNER = 'E2EProxyOwner';
const VIEWER = 'E2EProxyViewer';

// Reuses the same two accounts between runs so local databases do not fill up.
async function getSession(request, name) {
  const email = `${name.toLowerCase()}@example.com`;
  let res = await request.post('/api/auth/login', { data: { email, password: PASSWORD } });
  if (!res.ok()) res = await request.post('/api/auth/register', { data: { email, username: name, password: PASSWORD } });
  expect(res.ok()).toBeTruthy();
  return res.json();
}

const auth = (session) => ({ Authorization: `Bearer ${session.token}` });

async function openAs(browser, session, path) {
  const context = await browser.newContext();
  await context.addInitScript(({ token, user }) => {
    localStorage.setItem('token', token);
    localStorage.setItem('cookie_consent', 'accepted');
    localStorage.setItem(`onboarding_seen_${user.id}`, 'true');
  }, session);
  const page = await context.newPage();
  await page.goto(path);
  return page;
}

test('an admin forces a proxy list to be shared and the owner is told', async ({ browser, request }) => {
  const admin = await (await request.post('/api/auth/dev-login')).json();
  const owner = await getSession(request, OWNER);
  const viewer = await getSession(request, VIEWER);
  await request.post('/api/friends/request', { headers: auth(owner), data: { target: viewer.user.id } });
  const { incoming } = await (await request.get('/api/friends/requests', { headers: auth(viewer) })).json();
  const pending = incoming.find((r) => r.sender_id === owner.user.id);
  if (pending) await request.post(`/api/friends/requests/${pending.request_id}/accept`, { headers: auth(viewer), data: {} });
  await request.put('/api/admin/proxy-access', {
    headers: auth(admin), data: { owner_id: owner.user.id, viewer_id: viewer.user.id, forced: false },
  });

  const seesOwner = async () => {
    const res = await request.get('/api/proxy-orders/friends-queue', { headers: auth(viewer) });
    return (await res.json()).friends.some((f) => f.id === owner.user.id);
  };
  expect(await seesOwner()).toBe(false);

  const adminPage = await openAs(browser, admin, '/admin');
  await adminPage.getByLabel('Find a user').fill(OWNER);
  const change = (action) => adminPage.getByRole('button', { name: `${action}: ${VIEWER} sees ${OWNER}'s proxies` });
  await change('Force on').click();
  await expect(change('Stop forcing')).toBeVisible();
  expect(await seesOwner()).toBe(true);

  const ownerPage = await openAs(browser, owner, '/friends');
  await expect(ownerPage.getByText('Turned on by an admin')).toBeVisible();
  await ownerPage.getByRole('button', { name: 'Permissions', exact: true }).click();
  await expect(ownerPage.getByRole('checkbox', { name: 'Allow proxy orders' })).toBeChecked();
  await expect(ownerPage.getByRole('checkbox', { name: 'Allow proxy orders' })).toBeDisabled();

  await change('Stop forcing').click();
  await expect(change('Force on')).toBeVisible();
  expect(await seesOwner()).toBe(false);
});

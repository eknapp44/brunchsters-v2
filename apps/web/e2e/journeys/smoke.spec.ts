import { LANDING_HEADING } from '../support/pages';
import { expect, test } from '@playwright/test';

test('the e2e server boots and serves the public landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: LANDING_HEADING })).toBeVisible();
});

// Spec 0016: what the uptime monitor calls, with no session.
test('the health route answers a signed-out caller', async ({ request }) => {
  const response = await request.get('/api/health');

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
  expect(response.headers()['set-cookie']).toBeUndefined();
});

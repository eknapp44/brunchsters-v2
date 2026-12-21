import { createBrunch, uniqueSuffix } from '../support/factories';
import { expect, test } from '../support/fixtures';
import {
  expectInvitePreview,
  expectLandingPage,
  expectSignInPage,
  GONE_COLD,
  GONE_COLD_HELP,
  NOT_FOUND,
  SIGN_IN_INVITE_ONLY,
  SIGN_IN_FAILED,
} from '../support/pages';
import { fixturePlaces } from '../support/places';
import { inviteNewcomer } from '../support/showcase';
import { addAttendee } from '../support/voting';

// Spec 0011 (design fidelity), the front door and its edges (M5): the landing page and what it
// does and does not say (P9), the 404 that every unreachable address shares (P9), and the invite
// preview a friend sees from a link (P10).

const MISSING_BRUNCH = '00000000-0000-4000-8000-000000000000';

test.describe('P9 — the landing page', () => {
  test('welcomes a visitor, leads to sign-in three ways, and promises only what the app does', async ({
    page,
  }) => {
    await page.goto('/');
    await expectLandingPage(page);

    // "See how" jumps to the three steps on the same page.
    await page.getByRole('link', { name: 'See how' }).click();
    await expect(page).toHaveURL(/#how$/);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Three taps. Brunch on.' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(3);

    // Nothing the app cannot do yet: the prototype's copy says all of these.
    const words = (await page.locator('body').innerText()).toLowerCase();
    for (const unbuilt of [
      'apple',
      'plus-one',
      'dietary',
      'reminder',
      'privacy',
      'terms',
      'free',
    ]) {
      expect(words, `the landing page must not mention "${unbuilt}"`).not.toContain(unbuilt);
    }

    // The primary button, and the small "Already in? Sign in" link, both go to sign-in.
    await page.getByRole('link', { name: 'Round up the crew' }).click();
    await expect(page).toHaveURL('/sign-in');
    await expectSignInPage(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/sign-in');
  });

  test('a signed-in visitor is offered the dashboard, and signing out lands back here', async ({
    makeActor,
  }) => {
    const host = await makeActor('host');
    await host.page.goto('/');
    await expect(host.page.getByRole('link', { name: 'Go to dashboard' })).toBeVisible();
    await expect(host.page.getByRole('link', { name: 'Round up the crew' })).toHaveCount(0);
    await expect(host.page.getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0);

    await host.page.goto('/dashboard');
    await host.page.getByRole('button', { name: 'Sign out' }).click();
    await expect(host.page).toHaveURL('/');
    await expectLandingPage(host.page);
  });
});

test.describe('S1 — security headers', () => {
  test('every page carries the basic protections, and an invite link never leaks its token in a Referer', async ({
    request,
  }) => {
    const home = await request.get('/');
    expect(home.headers()['x-content-type-options']).toBe('nosniff');
    expect(home.headers()['x-frame-options']).toBe('DENY');
    expect(home.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(home.headers()['permissions-policy']).toContain('camera=()');
    expect(home.headers()['x-powered-by']).toBeUndefined();

    const invite = await request.get('/invite/not-a-real-token');
    expect(invite.headers()['referrer-policy']).toBe('no-referrer');
    expect(invite.headers()['x-content-type-options']).toBe('nosniff');
  });

  // Spec 0012, ADR 0014: the Content-Security-Policy, enforcing.
  test('every answer carries a Content-Security-Policy with a new nonce, and the page uses that nonce', async ({
    request,
  }) => {
    const header = 'content-security-policy';
    const nonceOf = (policy: string | undefined): string => {
      const match = /script-src [^;]*'nonce-([A-Za-z0-9+/=]+)'/.exec(policy ?? '');
      if (match?.[1] === undefined) throw new Error(`No script nonce in: ${policy}`);
      return match[1];
    };

    const first = await request.get('/');
    const policy = first.headers()[header];
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");

    // The scripts Next writes into the page carry this request's nonce: that is what lets them run.
    const nonce = nonceOf(policy);
    expect(await first.text()).toContain(`nonce="${nonce}"`);

    // A new one every time: a nonce that repeats could be copied into an injected script.
    const second = await request.get('/');
    expect(nonceOf(second.headers()[header])).not.toBe(nonce);

    // The early answers carry it too: the 401 an API client gets and the redirect to sign-in.
    const unauthorized = await request.get('/api/v1/brunches', { maxRedirects: 0 });
    expect(unauthorized.status()).toBe(401);
    expect(unauthorized.headers()[header]).toContain("frame-ancestors 'none'");
    const redirect = await request.get('/dashboard', { maxRedirects: 0 });
    expect(redirect.status()).toBe(307);
    expect(redirect.headers()[header]).toContain("frame-ancestors 'none'");
  });
});

test.describe('P9 — sign-in only goes back to this site', () => {
  test('carries a path on this site through sign-in and drops anything that would leave it', async ({
    page,
  }) => {
    const target = page.locator('input[name="callbackUrl"]');

    await page.goto('/sign-in?callbackUrl=/invite/abc123');
    await expect(target).toHaveValue('/invite/abc123');

    for (const hostile of ['https://evil.test/steal', '//evil.test', '/\\evil.test']) {
      await page.goto(`/sign-in?callbackUrl=${encodeURIComponent(hostile)}`);
      await expect(target, hostile).toHaveValue('/dashboard');
    }
  });
});

test.describe('P9 — the 404', () => {
  test('every address nobody can open says exactly the same thing, and never says why', async ({
    makeActor,
  }) => {
    const host = await makeActor('host');
    const outsider = await makeActor('outsider');
    const brunchId = await createBrunch({ host: host.user, title: `Secret ${uniqueSuffix()}` });

    const addresses = [
      `/brunch/${brunchId}`, // real, and the outsider is not in it
      `/brunch/${MISSING_BRUNCH}`, // a made-up id
      '/brunch/not-an-id', // malformed
      '/no-such-page', // not a brunch address at all
    ];
    const texts: string[] = [];
    for (const address of addresses) {
      const response = await outsider.page.goto(address);
      expect(response?.status(), `${address} is a 404`).toBe(404);
      await expect(outsider.page.getByRole('heading', { level: 1, name: NOT_FOUND })).toBeVisible();
      // the page's own words never mention what was looked for
      const main = (await outsider.page.getByRole('main').innerText()).toLowerCase();
      for (const giveaway of ['brunch', 'private', 'permission', 'allowed', 'exist']) {
        expect(main, `${address}: the 404 must not say "${giveaway}"`).not.toContain(giveaway);
      }
      texts.push(await outsider.page.getByRole('main').innerText());
    }
    expect(new Set(texts).size, 'all four 404s read identically').toBe(1);

    await outsider.page.getByRole('link', { name: 'Back home' }).click();
    await expect(outsider.page).toHaveURL('/');
  });
});

test.describe('P10 — the invite preview', () => {
  test('shows who asked, the title and the description, and nothing else about the brunch', async ({
    makeActor,
    page,
  }) => {
    const host = await makeActor('host');
    const friend = await makeActor('friend');
    const title = `Preview ${uniqueSuffix()}`;
    const brunchId = await createBrunch({
      host: host.user,
      title,
      description: 'Sunday vibes, low-key, bring whoever',
      locations: [fixturePlaces.sunnySide, fixturePlaces.harborBistro],
    });
    await addAttendee({ brunchId, host: host.user, user: friend.user, response: 'yes' });
    const link = await inviteNewcomer({ host, brunchId });

    await page.goto(link);
    await expectInvitePreview(page, { title, hostName: host.user.name });
    await expect(page.getByText('“Sunday vibes, low-key, bring whoever”')).toBeVisible();
    await expect(page.getByText('Sign in to RSVP and vote.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();

    // Constitution 29: the preview is minimal. No place, no other person, no status.
    const body = await page.locator('body').innerText();
    for (const secret of [
      fixturePlaces.sunnySide.name,
      fixturePlaces.harborBistro.name,
      friend.user.name,
      friend.user.email,
      'Active',
    ]) {
      expect(body, `the preview must not show "${secret}"`).not.toContain(secret);
    }
  });

  test('leaves the quote out when the brunch has no description', async ({ makeActor, page }) => {
    const host = await makeActor('host');
    const title = `No description ${uniqueSuffix()}`;
    const brunchId = await createBrunch({ host: host.user, title });
    const link = await inviteNewcomer({ host, brunchId });

    await page.goto(link);
    await expectInvitePreview(page, { title, hostName: host.user.name });
    await expect(page.getByText(/^[“"]/)).toHaveCount(0);
  });

  test('an unknown invite token says it has gone cold, with no way to sign in (revoked and expired links: journey I4)', async ({
    page,
  }) => {
    await page.goto('/invite/not-a-real-token');
    await expect(page.getByRole('heading', { level: 1, name: GONE_COLD })).toBeVisible();
    await expect(page.getByText(GONE_COLD_HELP)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in with Google' })).toHaveCount(0);
  });
});

test.describe('G1 — the private beta’s refusal (spec 0016)', () => {
  test('lands on sign-in in plain words, and other failures keep a generic line', async ({
    page,
  }) => {
    const alert = (text: RegExp) => page.getByRole('alert').filter({ hasText: text });
    const button = page.getByRole('button', { name: 'Sign in with Google' });

    // Where Auth.js sends its errors; `pages.error` is what brings them to our page.
    await page.goto('/api/auth/error?error=AccessDenied');
    await expect(page).toHaveURL('/sign-in?error=AccessDenied');
    await expect(alert(SIGN_IN_INVITE_ONLY)).toBeVisible();
    await expect(button).toBeVisible();

    await page.goto('/api/auth/error?error=Configuration');
    await expect(alert(SIGN_IN_FAILED)).toBeVisible();
    await expect(page.getByText('Configuration')).toHaveCount(0);
    await expect(alert(SIGN_IN_INVITE_ONLY)).toHaveCount(0);

    await page.goto('/sign-in');
    await expect(button).toBeVisible();
    await expect(alert(SIGN_IN_FAILED)).toHaveCount(0);
  });
});

// Photo estimates: hidden and off until a key is saved on the device.
// Anthropic is always stood in for here; these tests never call it.
const { default: AxeBuilder } = require('@axe-core/playwright');
const { test, expect, TODAY, day } = require('./fixtures');

// In WebKit, requests from a page with a service worker skip page.route and
// would reach the real Anthropic, so these tests run without the worker.
test.use({ serviceWorkers: 'block' });

const KEY = `sk-ant-${'x'.repeat(30)}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const MEAL = {
  foods: [
    { name: 'Chicken curry', portion: 'about 1.5 cups', why: 'Covers half the plate in a creamy sauce.', calories: 450 },
    { name: 'White rice', portion: 'about 1 cup', why: 'Plain rice is about 200 calories a cup.', calories: 200 },
  ],
  total_low: 500,
  total_high: 850,
  note: 'Depends most on how much oil the sauce has.',
};
const message = (data) => ({ type: 'message', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(data) }] });

// Stands in for Anthropic; returns the requests made.
async function mockAnthropic(page, reply = () => ({ status: 200, json: message(MEAL) })) {
  const requests = [];
  await page.route('https://api.anthropic.com/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: CORS });
    requests.push(request);
    const { status, json } = reply(request);
    return route.fulfill({ status, json, headers: CORS });
  });
  return requests;
}

async function saveKey(page, appURL, agreed = true) {
  await page.goto(appURL);
  await page.evaluate(
    ([key, yes]) => {
      localStorage.setItem('fcc:estimateKey', key);
      if (yes) localStorage.setItem('fcc:estimateAgreed', 'yes');
    },
    [KEY, agreed]
  );
}

const unlock = async (page, taps = 7) => {
  const title = page.locator('.settings-title');
  for (let i = 0; i < taps; i += 1) await title.tap();
};

test('tapping the Settings button at the top shows the key box, from any screen and at an unhurried pace', async ({ page, appURL }) => {
  await page.goto(appURL);
  const button = page.locator('.settings-link');
  for (let i = 0; i < 6; i += 1) await button.tap();
  await expect(page.locator('.settings-title')).toBeVisible();
  await expect(page.locator('[data-estimate-settings]')).toHaveCount(0);
  await page.waitForTimeout(2000);
  await button.tap();
  await expect(page.getByLabel('Anthropic API key')).toBeFocused();
  await button.click();
  await expect(page.locator('[data-estimate-settings]')).toHaveCount(1);
});

test('by default nothing shows it and nothing is sent', async ({ page, appURL }) => {
  const requests = await mockAnthropic(page);
  await page.goto(`${appURL}/#/log/lunch`);
  await expect(page.getByLabel('Lunch calories')).toBeVisible();
  await expect(page.locator('[data-estimate]')).toHaveCount(0);
  await page.goto(`${appURL}/#/settings`);
  await unlock(page, 6);
  await expect(page.locator('[data-estimate-settings]')).toHaveCount(0);
  expect(requests).toHaveLength(0);
});

test('tapping the Settings title seven times shows the key box, and a working key turns it on until it’s removed', async ({ page, appURL }) => {
  const requests = await mockAnthropic(page, () => ({ status: 200, json: { id: 'model' } }));
  await page.goto(`${appURL}/#/settings`);
  await unlock(page);
  const card = page.locator('[data-estimate-settings]');
  await expect(card.getByLabel('Anthropic API key')).toBeFocused();
  await card.getByLabel('Anthropic API key').fill('not a key');
  await card.getByRole('button', { name: 'Check and save key' }).tap();
  await expect(card.getByText('That doesn’t look like an Anthropic API key')).toBeVisible();
  expect(requests).toHaveLength(0);
  await card.getByLabel('Anthropic API key').fill(`${KEY} `);
  await card.getByRole('button', { name: 'Check and save key' }).tap();
  await expect(card.getByText('The key works.')).toBeVisible();
  expect(requests[0].headers()['x-api-key']).toBe(KEY);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.reload();
  await expect(card.getByText('A key ending in xxxx is saved')).toBeVisible();
  await expect(page.locator('main [data-your-data]')).toContainText('Only photo estimates send anything');
  await card.getByRole('button', { name: 'Remove key…' }).tap();
  await page.getByRole('button', { name: 'Remove', exact: true }).tap();
  await expect(card.getByText('Key removed.')).toBeVisible();
  await page.goto(`${appURL}/#/log/lunch`);
  await expect(page.getByLabel('Lunch calories')).toBeVisible();
  await expect(page.locator('[data-estimate]')).toHaveCount(0);
});

test('a key Anthropic refuses isn’t saved; one that can’t be checked is, and says so', async ({ page, appURL }) => {
  let status = 401;
  await mockAnthropic(page, () => ({ status, json: {} }));
  await page.goto(`${appURL}/#/settings`);
  await unlock(page);
  const card = page.locator('[data-estimate-settings]');
  await card.getByLabel('Anthropic API key').fill(KEY);
  await card.getByRole('button', { name: 'Check and save key' }).tap();
  await expect(card.getByText('so it wasn’t saved')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('fcc:estimateKey'))).toBe(null);
  status = 529;
  await card.getByRole('button', { name: 'Check and save key' }).tap();
  await expect(card.getByText('it couldn’t be checked just now')).toBeVisible();
});

test('a photo and details become an estimate, after a first-time notice, that logs as foods and can be undone', async ({ page, appURL, data }) => {
  const requests = await mockAnthropic(page);
  await saveKey(page, appURL, false);
  await page.goto(`${appURL}/#/log/lunch`);
  await page.getByRole('button', { name: 'Estimate from a photo' }).tap();
  await page.getByRole('button', { name: 'Get estimate' }).tap();
  await expect(page.getByText('Add a photo, or type the foods on the plate.')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'plate.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.locator('.estimate-photo')).toBeVisible();
  await page.getByLabel('Restaurant (optional)').fill('Corner Cafe');

  // Saying no sends nothing.
  await page.getByRole('button', { name: 'Get estimate' }).tap();
  await expect(page.getByRole('dialog')).toContainText('go to Anthropic');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).tap();
  expect(requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Get estimate' }).tap();
  await page.getByRole('button', { name: 'Agree and send' }).tap();

  await expect(page.getByRole('heading', { name: 'Estimate: about 650 cal' })).toBeVisible();
  await expect(page.locator('[data-estimate-range]')).toHaveText('Likely between 500 and 850 cal. This is an AI’s guess, not a measured number.');
  // Each food is beside its own calories, with why it counted that many.
  const rows = page.getByRole('list', { name: 'Estimated foods' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(/Chicken curry.*Covers half the plate in a creamy sauce\..*450 cal/);
  await expect(rows.nth(1)).toContainText(/White rice.*Plain rice is about 200 calories a cup\..*200 cal/);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'best-practice']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  const sent = requests[0].postDataJSON();
  const [image, text] = sent.messages[0].content;
  expect(image.source.media_type).toBe('image/jpeg');
  expect(Buffer.from(image.source.data, 'base64').subarray(0, 3).toString('hex')).toBe('ffd8ff');
  expect(text.text).toContain('Restaurant: Corner Cafe');
  expect(await data.entry(TODAY)).toBe(null);

  await page.getByRole('button', { name: 'Add foods to Lunch' }).tap();
  await expect(page.getByText('Lunch total: 650 cal from 2 foods')).toBeVisible();
  expect((await data.entry(TODAY)).foods).toEqual({ lunch: [{ name: 'Chicken curry', calories: 450 }, { name: 'White rice', calories: 200 }] });
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(page.getByText('No meals logged yet')).toBeVisible();
  expect(await data.entry(TODAY)).toBe(null);
});

test('typed foods alone work, and the total can replace what a meal had, with Undo putting it back', async ({ page, appURL, data }) => {
  const requests = await mockAnthropic(page);
  await data.seed({ [TODAY]: day(TODAY, { dinner: 300 }) });
  await saveKey(page, appURL);
  await page.goto(`${appURL}/#/log/lunch`);
  await page.getByRole('button', { name: 'Estimate from a photo' }).tap();
  await page.getByLabel('Foods on the plate (optional)').fill('Curry and rice');
  await page.getByRole('button', { name: 'Get estimate' }).tap();
  await expect(page.getByRole('button', { name: 'Add foods to Lunch' })).toBeVisible();
  expect(requests[0].postDataJSON().messages[0].content).toHaveLength(1);
  await page.locator('[data-meal="dinner"]').tap();
  await expect(page.getByText('Dinner already has 300 cal logged. Either button replaces it.')).toBeVisible();
  await page.getByRole('button', { name: 'Log 650 as the total' }).tap();
  await expect(page.getByLabel('Dinner calories')).toHaveValue('650');
  await page.getByRole('button', { name: 'Undo' }).tap();
  await expect(page.getByLabel('Dinner calories')).toHaveValue('300');
  expect((await data.entry(TODAY)).meals.dinner).toBe(300);
});

test('a failed estimate says why, keeps what was typed and logs nothing', async ({ page, appURL, data }) => {
  let reply = { status: 429, json: {} };
  await mockAnthropic(page, () => reply);
  await saveKey(page, appURL);
  await page.goto(`${appURL}/#/log/lunch`);
  await page.getByRole('button', { name: 'Estimate from a photo' }).tap();
  await page.getByLabel('Foods on the plate (optional)').fill('Curry');
  const go = page.getByRole('button', { name: 'Get estimate' });
  await go.tap();
  await expect(page.getByText('Too many estimates for now')).toBeVisible();
  reply = { status: 401, json: {} };
  await go.tap();
  await expect(page.getByText('Anthropic didn’t accept the key')).toBeVisible();
  reply = { status: 200, json: { ...message(MEAL), stop_reason: 'max_tokens' } };
  await go.tap();
  await expect(page.getByText('The answer couldn’t be read')).toBeVisible();
  await page.unroute('https://api.anthropic.com/**');
  await page.route('https://api.anthropic.com/**', (route) => route.abort());
  await go.tap();
  await expect(page.getByText('Couldn’t reach Anthropic')).toBeVisible();
  await expect(page.getByLabel('Foods on the plate (optional)')).toHaveValue('Curry');
  expect(await data.entry(TODAY)).toBe(null);
});

test('Cancel stops an estimate under way', async ({ page, appURL }) => {
  await page.route('https://api.anthropic.com/**', () => {});
  await saveKey(page, appURL);
  await page.goto(`${appURL}/#/log/lunch`);
  await page.getByRole('button', { name: 'Estimate from a photo' }).tap();
  await page.getByLabel('Foods on the plate (optional)').fill('Curry');
  await page.getByRole('button', { name: 'Get estimate' }).tap();
  await expect(page.getByText('Estimating…')).toBeVisible();
  await page.locator('[data-estimate]').getByRole('button', { name: 'Cancel' }).tap();
  await expect(page.getByText('Estimating…')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Get estimate' })).toBeVisible();
});

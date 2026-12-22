import type { DocumentSummary } from '@assay/shared';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const file = (name: string, text: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
});

async function expectAccessible(page: Page) {
  // Colours are measured mid-fade otherwise.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished)),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, at: nodes.map((node) => node.html) }))).toEqual(
    [],
  );
}

const report = (page: Page) => page.getByRole('article');

async function analyse(page: Page) {
  await page.getByRole('button', { name: /^Analyse \d/ }).click();
  await expect(report(page)).toBeVisible();
}

async function openSample(page: Page, title: string) {
  await page.getByRole('button', { name: title }).click();
  // One of them is a scan, and reading it takes a while on a busy machine.
  await expect(page.getByRole('button', { name: /^Analyse \d/ })).toBeEnabled({ timeout: 20_000 });
}

test.beforeEach(async ({ page, request }) => {
  const documents = (await (await request.get('/api/documents')).json()) as DocumentSummary[];
  for (const { id } of documents) await request.delete(`/api/documents/${id}`);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('from sample documents to the exact words behind a conflict', async ({ page }) => {
  await expectAccessible(page);
  await openSample(page, 'One applicant, four documents');
  await analyse(page);
  await expect(report(page).getByRole('heading', { level: 2 })).toHaveText(
    '5 conflicts across 4 documents',
  );
  await expectAccessible(page);

  const revenue = page.getByRole('row', { name: /^Revenue/ });
  await expect(revenue).toContainText('EUR 4,850,000');
  await expect(revenue).toContainText('EUR 4,580,000');
  await expect(revenue).toContainText('Conflict');

  const value = revenue.getByRole('button', { name: 'EUR 4.6 million' });
  const before = await value.boundingBox();
  await value.click();
  const source = page.getByRole('complementary');
  await expect(source.getByRole('heading')).toHaveText('bank-reference.txt');
  await expect(source.locator('mark')).toHaveText([
    'Annual revenue (FY2025)',
    'passing through the account was approximately EUR 4.6 million',
  ]);
  // What was clicked is marked and has not moved away.
  await expect(value).toHaveAttribute('aria-current', 'true');
  expect(Math.abs(((await value.boundingBox())?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(4);
  await expect(source.locator('mark').first()).toBeInViewport();
  await expectAccessible(page);

  await page.keyboard.press('Escape');
  await expect(source).toBeHidden();
  await expect(value).toBeFocused();
});

test('interpretation is labelled as such and each finding links to its evidence', async ({
  page,
}) => {
  await openSample(page, 'One applicant, four documents');
  await analyse(page);
  const interpretation = page.getByRole('region', { name: 'Interpretation' });
  await expect(interpretation).toContainText('standing in for an AI model');
  const finding = interpretation
    .getByRole('listitem')
    .filter({ hasText: 'Licence number' })
    .first();
  await finding.getByRole('button').last().click();
  await expect(page.getByRole('complementary').locator('mark')).toContainText('TL-2024-08817');
});

test('planted false claims are caught and shown with the check that caught them', async ({
  page,
}) => {
  await openSample(page, 'One applicant, four documents');
  await page.getByRole('checkbox', { name: /Stress test/ }).check();
  await analyse(page);
  await expect(page.getByRole('heading', { name: '8 claims rejected' })).toBeVisible();
  await expect(page.getByText('Line 99999 is not in this document.').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Interpretation' })).toContainText(
    '1 statement with no valid source was removed',
  );
  await expect(report(page).getByRole('heading', { level: 2 })).toHaveText(
    '5 conflicts across 4 documents',
  );
  await expectAccessible(page);
});

test('uploads what it can, says why it refused the rest, and copies safely', async ({ page }) => {
  await page
    .locator('input[type=file]')
    .setInputFiles([
      file('one.txt', 'Company name: Alpha Ltd\nContact name: =HYPERLINK("http://x.test")'),
      file(
        'two.txt',
        'Company name: Alpha Ltd\nRevenue: EUR 20\nEmail: <img src=x> [click](http://x.test)',
      ),
      file('fake.pdf', 'not a pdf'),
    ]);
  const refusals = page.getByRole('heading', { name: '1 file not added' }).locator('../..');
  await expect(refusals).toContainText('fake.pdf');
  await expect(refusals).toContainText('the contents are something else');
  await expectAccessible(page);

  await page.getByLabel('What do you want to know?').fill('Compare everything');
  await analyse(page);
  await page.getByRole('button', { name: 'Copy table as CSV' }).click();
  await expect(page.getByText('Table copied')).toBeVisible();
  const csv = await page.evaluate(() => navigator.clipboard.readText());
  expect(csv).toContain(`"'=HYPERLINK(""http://x.test"")"`);
  expect(csv).toContain('line 2');

  await page.getByRole('button', { name: 'Copy report' }).click();
  await expect(page.getByText('Report copied')).toBeVisible();
  const markdown = await page.evaluate(() => navigator.clipboard.readText());
  expect(markdown).toContain('| Revenue |  | EUR 20 (line 2) | One source |');
  expect(markdown).toContain('\\<img src=x\\> \\[click\\](http://x.test)');
});

test('a question documents cannot answer is declined, with ones they can', async ({ page }) => {
  await openSample(page, 'One applicant, four documents');
  await page.getByLabel('What do you want to know?').fill('Should we approve this applicant?');
  await analyse(page);
  await expect(
    page.getByRole('heading', { name: 'The documents cannot answer this' }),
  ).toBeVisible();
  await expectAccessible(page);
  await report(page).getByRole('button').first().click();
  await expect(page.getByRole('region', { name: 'Comparison', exact: true })).toBeVisible();
});

test('an analysis can be reopened, and goes when a document it used is deleted', async ({
  page,
}) => {
  await openSample(page, 'Three companies');
  await analyse(page);
  await expect(page.getByRole('heading', { name: '3 companies side by side' })).toBeVisible();

  await page.reload();
  await expect(report(page)).toBeHidden();
  await page.getByRole('button', { name: 'Past analyses' }).click();
  await expectAccessible(page);
  await page.getByRole('dialog').getByRole('listitem').getByRole('button').first().click();
  await expect(page.getByRole('heading', { name: '3 companies side by side' })).toBeVisible();

  await page.getByRole('button', { name: 'Delete brindle-foods.csv' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(report(page)).toBeHidden();
  await page.getByRole('button', { name: 'Past analyses' }).click();
  await expect(page.getByText('Nothing yet.')).toBeVisible();
});

test('only the latest thing asked for is shown', async ({ page }) => {
  await openSample(page, 'One applicant, four documents');
  await analyse(page);

  // Hold the next run open until something else has been asked for.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/analyses', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue().catch(() => {});
  });
  await page.getByRole('button', { name: /^Analyse \d/ }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();

  const cancelled = page.waitForEvent('requestfailed', (request) => request.method() === 'POST');
  await page.getByRole('button', { name: 'Past analyses' }).click();
  await expect(page.getByRole('dialog')).toContainText('application-form.pdf and 3 others');
  await page.getByRole('dialog').getByRole('listitem').first().getByRole('button').click();
  await expect(report(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeHidden();
  const shown = await report(page).innerText();

  await cancelled;
  release();
  expect(await report(page).innerText()).toBe(shown);
  await expect(page.getByRole('button', { name: /^Analyse 4/ })).toBeEnabled();
});

test('works on a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openSample(page, 'One applicant, four documents');
  await analyse(page);
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  expect(await overflow()).toBe(0);
  await page.getByRole('button', { name: 'EUR 4,850,000' }).click();
  await expect(page.getByRole('complementary').locator('mark')).toBeInViewport();
  expect(await overflow()).toBe(0);
  await expectAccessible(page);
});

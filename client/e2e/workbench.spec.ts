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
const headline = (page: Page) => page.getByRole('heading', { level: 1 });
const place = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
const part = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Parts of the report' }).getByRole('link', { name }).click();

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
  await expect(headline(page)).toBeVisible();
});

test('from sample documents to the exact words behind a conflict', async ({ page }) => {
  await expectAccessible(page);
  await openSample(page, 'One applicant, four documents');
  await expectAccessible(page);
  await analyse(page);
  await expect(headline(page)).toHaveText('5 conflicts across 4 documents');
  await expect(headline(page)).toBeFocused();
  await expectAccessible(page);

  await part(page, 'Comparison');
  const revenue = page.getByRole('row', { name: /^Revenue/ });
  await expect(revenue).toContainText('EUR 4,850,000');
  await expect(revenue).toContainText('EUR 4,580,000');
  await expect(revenue).toContainText('Conflict');
  await expectAccessible(page);

  const value = revenue.getByRole('button', { name: 'EUR 4.6 million' });
  await value.scrollIntoViewIfNeeded();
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

test('a conflict opens lined up, with only what differs ringed', async ({ page }) => {
  await openSample(page, 'One applicant, four documents');
  await analyse(page);
  await report(page).getByRole('link', { name: 'Licence number' }).click();
  await expect(page).toHaveURL(/\/conflicts#/);
  const licence = page.locator('.conflicts > li').filter({ hasText: 'Licence number' });
  await expect(licence.getByRole('heading')).toBeInViewport();
  await expect(licence.locator('.ringed')).toHaveText(['71', '17']);
  await expect(licence).toContainText('Same characters in a different order.');
  await expectAccessible(page);

  await licence.getByRole('button', { name: 'TL-2024-08817' }).click();
  await expect(page.getByRole('complementary').locator('mark')).toContainText('TL-2024-08817');
});

test('interpretation is labelled as such and each finding links to its evidence', async ({
  page,
}) => {
  await openSample(page, 'One applicant, four documents');
  await analyse(page);
  await part(page, 'Interpretation');
  const interpretation = page.getByRole('region', { name: 'Interpretation' });
  await expect(interpretation).toContainText('standing in for an AI model');
  await expectAccessible(page);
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
  await expect(headline(page)).toHaveText('5 conflicts across 4 documents');
  await report(page).getByRole('link', { name: '8 claims rejected' }).click();
  await expect(page.getByRole('heading', { name: '8 claims rejected' })).toBeVisible();
  await expect(page.getByText('Line 99999 is not in this document.').first()).toBeVisible();
  await expectAccessible(page);
  await part(page, 'Interpretation');
  await expect(page.getByRole('region', { name: 'Interpretation' })).toContainText(
    '1 statement with no valid source was removed',
  );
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
  await expect(headline(page)).toHaveText('The documents cannot answer this');
  await expectAccessible(page);
  await report(page).getByRole('button').first().click();
  await expect(headline(page)).toHaveText('5 conflicts across 4 documents');
});

test('every page has an address, and an analysis goes with a document it used', async ({
  page,
}) => {
  await openSample(page, 'Three companies');
  await analyse(page);
  await expect(headline(page)).toHaveText('3 companies side by side');
  await expectAccessible(page);
  await part(page, 'Terms and gaps');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Missing information' })).toBeVisible();
  await expectAccessible(page);
  const address = page.url();

  await place(page, 'How it checks');
  await expect(headline(page)).toHaveText('How it checks');
  await expectAccessible(page);
  await page.goBack();
  await expect(headline(page)).toHaveText('3 companies side by side');

  await place(page, 'Past analyses');
  await expect(page.getByText('No conflicts')).toBeVisible();
  await expectAccessible(page);

  await place(page, 'Documents');
  await expect(page.getByRole('row', { name: /brindle-foods/ })).toContainText('1 analysis');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'brindle-foods.csv' }).click();
  await expect(page.getByRole('region', { name: 'Document text' })).toContainText('9,750,000');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Delete document' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(headline(page)).toHaveText('Documents');
  await expect(page.getByRole('row', { name: /brindle-foods/ })).toBeHidden();

  await page.goto(address);
  await expect(report(page)).toBeHidden();
  await expect(page.getByRole('link', { name: 'Start an analysis' })).toBeVisible();
  await place(page, 'Past analyses');
  await expect(page.getByText('Nothing yet.')).toBeVisible();
});

test('a run goes on while other pages are read, and never replaces them', async ({ page }) => {
  await openSample(page, 'One applicant, four documents');
  await analyse(page);

  // Hold the next run open until something else is on show.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/analyses', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue().catch(() => {});
  });
  await page.getByRole('button', { name: 'Ask something else' }).click();
  await page.getByRole('button', { name: 'Compare everything' }).click();
  await page.getByRole('button', { name: /^Analyse 4/ }).click();
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();

  await place(page, 'Past analyses');
  await expect(page.getByRole('link', { name: 'Analysis running' })).toBeVisible();
  await page.getByRole('link', { name: /^Identify inconsistencies/ }).click();
  await expect(report(page)).toBeVisible();
  const [shown, address] = [await report(page).innerText(), page.url()];

  release();
  const ready = page.getByRole('link', { name: 'Your report is ready' });
  await expect(ready).toBeVisible();
  expect(page.url()).toBe(address);
  expect(await report(page).innerText()).toBe(shown);
  await ready.click();
  await expect(report(page)).toContainText('Compare the information across all documents.');
  await expect(ready).toBeHidden();
});

test('a run that is stopped shows nothing later', async ({ page }) => {
  await openSample(page, 'One applicant, four documents');
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/analyses', async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  await page.getByRole('button', { name: /^Analyse 4/ }).click();
  const cancelled = page.waitForEvent('requestfailed', (request) => request.method() === 'POST');
  await page.getByRole('button', { name: 'Stop' }).click();
  await cancelled;
  release();
  await expect(page.getByRole('button', { name: /^Analyse 4/ })).toBeEnabled();
  await expect(report(page)).toBeHidden();
  await expect(page.getByRole('alert')).toBeHidden();
});

test('works on a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const expectToFit = async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, page.url()).toBe(0);
  };
  await expectToFit();
  await openSample(page, 'One applicant, four documents');
  await expectToFit();
  await analyse(page);
  await expectToFit();
  for (const name of ['Conflicts', 'Terms and gaps', 'Interpretation', 'Checks', 'Comparison']) {
    await part(page, name);
    // The open tab is always in sight.
    await expect(page.locator('.folder-tabs [aria-current]')).toBeInViewport({ ratio: 0.9 });
    await expectToFit();
  }
  await page.getByRole('button', { name: 'EUR 4,850,000' }).click();
  await expect(page.getByRole('complementary').locator('mark')).toBeInViewport();
  await expectToFit();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  for (const name of ['Documents', 'Past analyses', 'How it checks']) {
    await place(page, name);
    await expect(headline(page)).toHaveText(name);
    await expectToFit();
  }
});

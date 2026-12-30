import { existsSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const FILE = 'references/Project 1/Project 1 sample data.xlsx';
const stat = (page: Page, name: string) => page.getByTestId(`stat-${name}`);
const nav = async (page: Page, name: string) => {
  const menu = page.getByRole('button', { name: 'Menu' }); // phones keep the places behind a menu
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation').getByRole('button', { name: new RegExp(`^${name}`) }).click();
};
/** Surfaces that read as tan, cream or parchment: light, with red at least green and both well above blue. */
const warmSurfaces = (page: Page) => page.evaluate(() => [...document.querySelectorAll('body, body *')].flatMap((el) => {
  const [r, g, b, a = 1] = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
  return a > 0 && (r + b) / 2 > 190 && r >= g && g - b > 4 ? [`${el.tagName} rgb(${r}, ${g}, ${b})`] : [];
}));
const shot = async (page: Page, name: string) => {
  expect(await warmSurfaces(page), `warm surface on ${name}`).toEqual([]);
  await page.screenshot({ path: `test-results/shots/${name}.png`, fullPage: true });
};

async function importFile(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await shot(page, '00-import');
  await page.locator('input[type=file]').setInputFiles(FILE);
  await expect(stat(page, 'Overdue')).toHaveText('24');
}

test.skip(!existsSync(FILE), 'the supplied workbook is kept outside the repository');

test('full demonstration path', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));

  await importFile(page);
  const other = page.url();
  await importFile(page);
  const mine = page.url();
  await expect(page.getByRole('region', { name: 'Priority' })).toContainText('Site plan resubmission');
  await shot(page, '01-overview');
  await page.getByRole('button', { name: 'By person' }).click();
  await expect(page.getByRole('row', { name: /^Avery Stone/ })).toContainText('4');

  await nav(page, 'Projects');
  await expect(page.getByText('Site plan resubmission')).toBeVisible();
  await shot(page, '02-projects');

  await nav(page, 'Follow-ups');
  page.once('dialog', (d) => d.accept()); // every draft is an AI call, so it asks first
  await page.getByRole('button', { name: /Draft all \(13\)/ }).click();
  await expect(page.getByRole('button', { name: /Draft all/ })).toBeHidden();
  await page.getByRole('button', { name: 'Compare friendly and firm' }).click();
  await expect(page.getByText('Why friendly:')).toBeVisible();
  await expect(page.getByText('Why firm:')).toBeVisible();
  await shot(page, '03-compare');
  await page.getByRole('button', { name: 'Back to review' }).click();
  await page.getByRole('button', { name: /^Avery Stone/ }).click();
  await page.keyboard.press('j');
  await expect(page.getByLabel('Email body')).toHaveValue(/^Hi Omar/);
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('dialog')).toContainText('Rules decide who');
  await page.keyboard.press('Escape');
  await page.getByLabel('Search recipients').fill('Daniel');
  await expect(page.getByLabel('Email body')).toHaveValue(/^Hi Daniel/);
  await page.getByLabel('Search recipients').fill('nobody at all');
  await expect(page.getByText('Nobody matches')).toBeVisible();
  await page.getByLabel('Search recipients').fill('');

  await page.getByRole('button', { name: /^Avery Stone/ }).click();
  await expect(page.getByRole('button', { name: 'Approve draft' })).toBeDisabled();
  await page.getByRole('button', { name: 'Confirm sender' }).click();
  await page.getByRole('button', { name: 'Approve draft' }).click();
  await expect(page.getByText('Approved, not sent', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy email' })).toBeFocused(); // focus moves to the next thing to do
  await expect(page.getByRole('link', { name: 'Open in mail app' })).toHaveAttribute('href', /^mailto:avery\.stone@corvane\.example\?cc=renee/);
  await expect(page.getByText('1 of 13 reviewed')).toBeVisible();
  await nav(page, 'Overview');
  await expect(stat(page, 'To review')).toHaveText('12');
  await nav(page, 'Follow-ups');
  await page.getByRole('button', { name: /^Avery Stone/ }).click();
  const body = page.getByLabel('Email body');
  const original = await body.inputValue();
  await body.fill(`${original} `);
  await expect(page.getByText('Approved, not sent', { exact: true })).toBeHidden(); // an unsaved edit is not an approved email
  await body.fill(original);
  await shot(page, '04-avery-approved');

  await page.getByRole('button', { name: 'Mark received: OI-001' }).click();
  await expect(page.getByRole('dialog')).toContainText('renee.okafor');
  await shot(page, '05-receive-preview');
  await page.getByRole('checkbox').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark received' }).click();
  const changed = page.getByRole('complementary', { name: 'What changed' });
  await expect(changed).toContainText('Escalation no longer required');
  await expect(changed).toContainText('Removed');
  await expect(changed.getByRole('listitem').filter({ hasText: /^Overdue/ })).toContainText('23');
  await expect(changed.getByRole('listitem').filter({ hasText: /^Avery’s items/ })).toContainText('3');
  await expect(changed.getByRole('listitem').filter({ hasText: /^Site plan resubmission/ })).toContainText('3');
  await expect(changed.getByRole('listitem').filter({ hasText: /^Approval/ })).toContainText('Review required');
  await expect(page.getByRole('button', { name: 'Approve draft' })).toBeVisible(); // needs approving again
  await shot(page, '06-after-receipt');

  await nav(page, 'Replies');
  await page.getByLabel('From').selectOption('Omar Haddad');
  await page.getByLabel('Reply text').fill('Cedar comments attached. The traffic study you got was preliminary. Final to follow.');
  await page.getByRole('button', { name: 'Read reply' }).click();
  await expect(page.getByText('Says it was delivered')).toBeVisible();
  await page.getByRole('checkbox', { name: /mark received/ }).check();
  await expect(page.getByRole('row', { name: /OI-012: status/ })).toContainText('Received');
  await shot(page, '07-reply');
  await page.getByRole('button', { name: 'Question to send back' }).click();
  await expect(page.getByRole('dialog').getByRole('textbox')).toHaveValue(/Traffic impact study, final \(Project Birch\): what date/);
  await shot(page, '07b-question');
  await page.keyboard.press('Escape');

  await nav(page, 'Follow-ups');
  await page.getByRole('button', { name: /^Omar Haddad/ }).click();
  await expect(page.getByText(/No escalation contact for Omar/)).toBeVisible();
  await page.getByPlaceholder(/For example/).fill('Zoning submission is waiting on this');
  await shot(page, '08-omar');
  await page.getByRole('button', { name: 'Approve without CC' }).click();
  await expect(page.getByText(/Escalation still pending/)).toBeVisible();
  await page.getByRole('button', { name: 'I sent it' }).click();
  await expect(page.getByText(/not asked again until the waiting period ends/)).toBeVisible();

  await page.reload();
  await nav(page, 'Overview');
  await expect(stat(page, 'Overdue')).toHaveText('23');

  await nav(page, 'Exceptions');
  await shot(page, '09-exceptions');
  await nav(page, 'AI checks');
  await expect(page.getByRole('heading', { name: 'Invented deadlines blocked' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Replies new to the local model' })).toBeVisible();
  await page.getByRole('button', { name: 'Run wrong-date test' }).click();
  await expect(page.getByText('Caught: approval blocked')).toBeVisible();
  await shot(page, '10-reliability');

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Exceptions' })).toBeVisible();
  await nav(page, 'Settings');
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Excel' }).click();
  expect((await download).suggestedFilename()).toBe('unblock-updated-list.xlsx');
  await page.getByLabel('Days between reminders').fill('10');
  await page.getByRole('button', { name: 'Preview change' }).click();
  await shot(page, '11-settings');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await nav(page, 'Overview');
  await expect(stat(page, 'To review')).not.toHaveText('13');
  await nav(page, 'Settings');
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(stat(page, 'Overdue')).toHaveText('24');
  await expect(stat(page, 'To review')).toHaveText('13');

  await page.goto(other);
  await expect(stat(page, 'Overdue')).toHaveText('24');
  expect(mine).not.toBe(other);

  for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const name of ['Overview', 'Projects', 'Follow-ups', 'Replies', 'Exceptions', 'Settings', 'AI checks']) {
      await nav(page, name);
      await shot(page, `size-${w}-${name}`);
      // One row of navigation wherever it sits beside the name: a wrapped second row looks broken in a recording.
      if (w >= 1024) expect(new Set(await page.getByRole('navigation').getByRole('button').evaluateAll((b) => b.map((x) => x.getBoundingClientRect().top))).size, `navigation wraps at ${w}`).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} overflows at ${w}`).toBeLessThanOrEqual(0);
    }
  }
  expect(problems).toEqual([]);
});

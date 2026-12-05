import { expect, test } from '@playwright/test';

const DISCLAIMER = 'зөвхөн мэдээллийн зорилготой бөгөөд хөрөнгө оруулалтын зөвлөгөө биш';

test.describe('нийтлэг', () => {
  for (const path of [
    '/',
    '/stocks',
    '/stocks/APU',
    '/compare',
    '/dividends',
    '/portfolio',
    '/methodology',
    '/status',
    '/about',
  ]) {
    test(`${path} ачаалагдаж, footer-т анхааруулгатай`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('body > footer')).toContainText(DISCLAIMER);
      expect(errors).toEqual([]);
    });
  }

  test('theme toggle localStorage-д хадгалагдана', async ({ page }) => {
    await page.goto('/');
    const html = page.locator('html');
    const before = await html.getAttribute('data-theme');
    await page.getByRole('button', { name: /горим руу шилжих/ }).click();
    const after = before === 'dark' ? 'light' : 'dark';
    await expect(html).toHaveAttribute('data-theme', after);
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', after);
  });
});

test('нүүр: бодит макро болон жишээ өгөгдлийн баннер', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Бодит өгөгдөл')).toBeVisible();
  await expect(page.getByRole('note').filter({ hasText: 'Жишээ өгөгдөл' })).toBeVisible();
  await expect(page.getByText('Бодлогын хүү').first()).toBeVisible();
  await expect(page.getByText(/Сүүлд шинэчлэгдсэн/)).toBeVisible();
});

test('screener: салбараар шүүхэд URL шинэчлэгдэж, линкээр сэргээгдэнэ', async ({ page }) => {
  await page.goto('/stocks');
  const rows = page.locator('table tbody tr');
  await expect(rows.first()).toBeVisible(); // client:only island render хийгдтэл
  const total = await rows.count();
  expect(total).toBeGreaterThan(10);
  await page.getByRole('group', { name: 'Салбар' }).getByRole('button', { name: 'Банк' }).click();
  await expect(page).toHaveURL(/sector=/);
  const filtered = await rows.count();
  expect(filtered).toBeLessThan(total);
  const url = page.url();
  await page.goto(url);
  await expect(rows.first()).toBeVisible();
  await expect(rows).toHaveCount(filtered);
  await expect(
    page.getByRole('group', { name: 'Салбар' }).getByRole('button', { name: 'Банк' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('screener: багана дарж эрэмбэлнэ', async ({ page }) => {
  await page.goto('/stocks');
  await expect(page.locator('table tbody tr').first()).toBeVisible();
  await page.getByRole('button', { name: /^P\/E/ }).click();
  await expect(page).toHaveURL(/sort=pe/);
  await expect(page.locator('th[aria-sort]')).toHaveCount(1);
});

test('хувьцааны хуудас: chart, tooltip-д томьёо', async ({ page }) => {
  await page.goto('/stocks/APU');
  await page.locator('#chart').scrollIntoViewIfNeeded();
  await expect(page.locator('#chart canvas').first()).toBeVisible();
  const tip = page.getByRole('button', { name: /Үнэ\/Ашиг \(P\/E\): тайлбар/ });
  await tip.focus();
  await expect(page.getByRole('tooltip').filter({ hasText: 'Ханш ÷ EPS' })).toBeVisible();
  await expect(page.locator('#factors')).toBeVisible();
});

test('харьцуулалт: URL-ийн тикерүүд, хамгийн сайн утга тодорсон', async ({ page }) => {
  await page.goto('/compare?t=APU,TDB,KHAN');
  const head = page.locator('table thead');
  await expect(head).toContainText('APU');
  await expect(head).toContainText('KHAN');
  await expect(page.getByText('Хамгийн сайн:').first()).toBeAttached();
  await expect(page.locator('#cmp-chart')).toBeVisible();
});

test('ногдол ашиг: хүснэгт, жишээ ханшаар өгөөж нуугдсан', async ({ page }) => {
  await page.goto('/dividends');
  await expect(page.locator('#companies table tbody tr').first()).toBeVisible();
  await expect(page.getByText('Өгөөж: бодит ханш холбогдсоны дараа')).toBeVisible();
  await page.locator('#rates').scrollIntoViewIfNeeded();
  await expect(page.locator('#rates canvas').first()).toBeAttached();
});

test('багц: профайл, дүн өөрчлөхөд хязгаарлалт хангагдана', async ({ page }) => {
  await page.goto('/portfolio');
  await expect(page.getByText('энэ бол хөрөнгө оруулалтын зөвлөгөө биш')).toBeVisible();
  await page.getByRole('radio', { name: 'Эрсдэл даах' }).click();
  await page.getByLabel('Хөрөнгө оруулах дүн (₮)').fill('50000000');
  const rows = page.locator('#alloc-title').locator('xpath=ancestor::section').locator('tbody tr');
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  expect(n).toBeGreaterThanOrEqual(5);
  const weights = await rows.locator('td:nth-child(3)').allInnerTexts();
  for (const w of weights) expect(Number(w.replace('%', ''))).toBeLessThanOrEqual(20.05);
});

test('status: job-уудын төлөв', async ({ page }) => {
  await page.goto('/status');
  await expect(page.getByText(/Хэвийн|Алдаатай/).first()).toBeVisible();
  await expect(page.locator('#datasets table tbody tr')).not.toHaveCount(0);
});

test('mobile: доод цэс, screener карт @mobile', async ({ page }) => {
  await page.goto('/stocks');
  await expect(page.getByRole('navigation', { name: 'Доод цэс' })).toBeVisible();
  await expect(page.locator('ul.md\\:hidden li').first()).toBeVisible();
});

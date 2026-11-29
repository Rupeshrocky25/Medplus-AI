import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createServer, type AddressInfo } from 'node:net';

async function navigateTo(page: import('@playwright/test').Page, label: string) {
  const openNavigation = page.getByRole('button', { name: 'Open navigation' });
  if (await openNavigation.isVisible()) await openNavigation.click();
  await page.getByRole('button', { name: label, exact: true }).click();
}

test('dataset API starts with the required synthetic dataset', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.ok()).toBeTruthy();
  const health = await response.json();
  expect(health).toMatchObject({
    status: 'ok',
    datasetLoaded: true,
    countries: 32,
    regions: 212,
    performanceRows: 5936,
    workforceRows: 1484,
  });

  const bootstrap = await (await request.get('/api/bootstrap')).json();
  expect(bootstrap.dates).toHaveLength(28);
  expect(bootstrap.disclosure).toContain('synthetic');
});

test('analytical filters update and can be reset', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();
  const country = page.getByRole('combobox', { name: 'Filter by country' });
  await expect(country).toBeVisible();
  const ukOption = country.locator('option').filter({ hasText: 'United Kingdom' }).first();
  const ukValue = await ukOption.getAttribute('value');
  expect(ukValue).toBeTruthy();
  await country.selectOption(ukValue!);
  await expect(page.getByRole('button', { name: 'Reset scope' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset scope' }).click();
  await expect(country).toHaveValue('');
});

test('all primary modules are reachable from navigation', async ({ page }) => {
  test.skip((test.info().project.use.viewport as { width?: number } | undefined)?.width! < 768,
    'The full sidebar navigation audit is covered by the dedicated mobile drawer test on narrow viewports.');
  await page.goto('/');
  const pages = [
    'Overview', 'Global Intelligence', 'Pandemic Impact', 'Capacity & Backlog',
    'Workforce', 'Outcomes & Spending', 'Predictive Models', 'Resource Optimizer',
    'FutureSim', 'SupplyGuard', 'GreenCare', 'AI Advisor', 'Decision Briefs',
    'Data & Validation', 'Settings',
  ];

  for (const label of pages) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
  }
});

test('mobile navigation opens and closes after selecting a page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(nav).toBeVisible();
  await nav.getByRole('button', { name: 'SupplyGuard' }).click();
  await expect(page.getByRole('heading', { name: 'SupplyGuard', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
});

test('CSV staging validates without activating an incomplete dataset', async ({ page }) => {
  await page.goto('/');
  if ((test.info().project.use.viewport as { width: number }).width < 768) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
  }
  await page.getByRole('button', { name: 'Data & Validation', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Data Management, Validation & Data Dictionary' })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'country.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([
      'country_id,iso3,country_name,who_region,income_group,is_oecd_member,is_eu_member,healthcare_model,population_millions',
      '1,GBR,United Kingdom,Europe,High income,true,false,Beveridge,67.5',
    ].join('\n')),
  });
  await expect(page.getByText(/Staging Validation Report \(1\/5 tables staged\)/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Activate Staged Dataset' })).toBeDisabled();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText(/Staging Validation Report \(0\/5 tables staged\)/)).toBeVisible();
});

test('report JSON and CSV exports respond with data', async ({ request }) => {
  const report = await request.get('/api/report');
  expect(report.ok()).toBeTruthy();
  const reportBody = await report.json();
  expect(JSON.stringify(reportBody)).toContain('synthetic');

  const csv = await request.get('/api/export/countries.csv');
  expect(csv.ok()).toBeTruthy();
  expect(csv.headers()['content-type']).toContain('text/csv');
  expect(await csv.text()).toContain('iso3');
});

test('Gemini advisor reports missing credentials without fabricating a result', async ({ request }) => {
  const response = await request.post('/api/advisor/query', {
    data: { question: 'Summarize the healthcare system pressure.' },
  });
  expect(response.status()).toBe(503);
  expect(await response.json()).toMatchObject({ error: expect.stringContaining('GEMINI_API_KEY is not configured') });
});

test('forecasting, FutureSim alternatives, and operational planners return calculated outputs', async ({ page }) => {
  test.skip((test.info().project.use.viewport as { width: number }).width < 768,
    'The complete multi-module workflow is exercised on desktop; mobile navigation, filters, upload and exports have separate mobile checks.');
  await page.goto('/');
  await navigateTo(page, 'Predictive Models');
  await expect(page.getByText('Held-Out Test MAE').first()).toBeVisible();
  await expect(page.getByText('Persistence F1 Higher — Retained for Risk Ranking')).toBeVisible();

  await navigateTo(page, 'FutureSim');
  await expect(page.getByText(/Observed 2024 Baseline Snapshot/)).toBeVisible();
  await page.getByRole('button', { name: 'Pin Current Run as Alternative A' }).click();
  await page.getByRole('button', { name: 'Elective', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Pinned Alt A' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Current Alt B' })).toBeVisible();

  await navigateTo(page, 'SupplyGuard');
  await expect(page.getByText(/Operational Assumption Disclosure/)).toBeVisible();
  await page.getByRole('button', { name: 'Calculate Plan' }).click();
  await expect(page.getByText('Reorder Point', { exact: true })).toBeVisible();
  await expect(page.getByText('Suggested Order', { exact: true })).toBeVisible();

  await navigateTo(page, 'GreenCare');
  await expect(page.getByRole('heading', { name: /GreenCare — Healthcare Sustainability Planner/ })).toBeVisible();
  await page.getByPlaceholder('Blank = omitted').nth(1).fill('');
  await page.getByRole('button', { name: 'Estimate Scenario' }).click();
  await expect(page.getByText('Missing Conversion Factors:', { exact: false })).toBeVisible();
});

test('executive brief loads and print control invokes the browser print flow', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => window.sessionStorage.setItem('medpulse-print-called', 'true');
  });
  await page.goto('/');
  if ((test.info().project.use.viewport as { width: number }).width < 768) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
  }
  await page.getByRole('button', { name: 'Decision Briefs', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Executive Reporting & Decision Briefs' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Country Benchmarks (CSV)' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Evidence Registry (CSV)' })).toBeVisible();
  await page.getByRole('button', { name: 'Print / PDF' }).click();
  await expect.poll(() => page.evaluate(() => window.sessionStorage.getItem('medpulse-print-called'))).toBe('true');
});

test('production server rejects anonymous dataset mutation before body processing', async () => {
  test.skip(test.info().project.name !== 'chromium-desktop', 'Run the production API policy check once.');
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));

  const server = spawn(process.execPath, ['dist/server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production', PORT: String(port) },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    let healthy = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      try {
        const response = await fetch(`${base}/api/health`);
        healthy = response.ok;
        if (healthy) break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    expect(healthy).toBe(true);
    const response = await fetch(`${base}/api/data/reset`, { method: 'POST', body: '{' });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining('disabled in production') });
  } finally {
    server.kill();
  }
});

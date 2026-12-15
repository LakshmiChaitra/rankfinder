import {readFile} from 'node:fs/promises';
import {test,expect,type Page} from '@playwright/test';

async function login(page: Page, user: number) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`rankfinder-${user}@example.test`);
  await page.getByLabel('Password').fill('fixture-password');
  await page.getByRole('button',{name:'Sign in'}).click();
  await expect(page.getByRole('heading',{name:'Monitor Google rankings for your website keywords.'})).toBeVisible();
}

test('private keys, keyword import, mixed results, history, analytics, and user isolation',async ({page,browser}) => {
  const failingResponses: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror',(error)=>consoleErrors.push(error.message));
  page.on('response',(reply)=>{
    if (reply.url().includes('/api/') && reply.status()>=500) failingResponses.push(reply.url());
  });
  await page.goto('/history');
  await expect(page).toHaveURL(/\/login/);
  expect((await page.request.get('/api/api-keys')).status()).toBe(401);
  await login(page,1);
  await page.getByRole('link',{name:'API Keys'}).click();
  const serpapi = page.locator('section').filter({has:page.getByRole('heading',{name:'SerpApi',exact:true})});
  await serpapi.getByLabel('SerpApi API key').fill('fixture-valid-serpapi');
  await serpapi.getByRole('button',{name:'Validate and save key'}).click();
  await expect(page.getByText('SerpApi key saved.')).toBeVisible();
  expect(JSON.stringify(await (await page.request.get('/api/api-keys')).json())).not.toContain('fixture-valid');
  await page.getByRole('link',{name:'Rank Tracker'}).click();
  const locationsToggle = page.locator('summary').filter({hasText:'Locations'});
  const locations = page.getByRole('radiogroup', {name:'Country or region', exact:true});
  const city = page.getByLabel('City or area (optional)');
  await expect(locationsToggle).toContainText('India');
  await expect(locations).toBeHidden();
  await locationsToggle.click();
  const groups = locations.getByRole('group');
  await expect(groups).toHaveCount(4);
  expect(await groups.evaluateAll((elements) => elements.map((group) => group.getAttribute('aria-label')))).toEqual([
    'USA — states and DC', 'India — states and union territories', 'UAE — emirates', 'Other countries and territories',
  ]);
  await expect(groups.nth(0).getByRole('radio')).toHaveCount(52);
  await expect(groups.nth(1).getByRole('radio')).toHaveCount(37);
  await expect(groups.nth(2).getByRole('radio')).toHaveCount(8);
  await expect(locations.getByRole('radio', {name:'Entire India'})).toBeChecked();
  const search = page.getByRole('searchbox', {name:'Search locations'});
  await search.fill('Telangana');
  await expect(locations.getByRole('radio')).toHaveCount(1);
  await locations.getByRole('radio', {name:'Telangana, India'}).check();
  await expect(locationsToggle).toContainText('Telangana, India');
  await search.fill('Dubai');
  await locations.getByRole('radio', {name:'Dubai, UAE'}).check();
  await expect(locations.getByRole('radio', {name:'Dubai, UAE'})).toBeChecked();
  await city.fill('Al Barsha');
  await search.fill('Qatar');
  await expect(locations.getByRole('radio')).toHaveCount(1);
  await locations.getByRole('radio', {name:'Qatar', exact:true}).check();
  await expect(city).toBeEmpty();
  await expect(locationsToggle).toContainText('Qatar');
  await search.fill('Florida');
  await locations.getByRole('radio', {name:'Florida, USA'}).check();
  await expect(locations.getByRole('radio', {name:'Florida, USA'})).toBeChecked();
  await city.fill('Miami');
  await locationsToggle.click();
  await expect(locationsToggle).toContainText('Miami, Florida, USA');
  await page.getByLabel('Website URL').fill('example.com');
  await page.locator('input[type=file]').setInputFiles({name:'keywords.csv',mimeType:'text/csv',
    buffer:Buffer.from('Category,Keyword\n1,coat rack\n2,coat   rack\n3,failed query\n4,\n')});
  await page.getByLabel('Select Column').selectOption({label:'Keyword'});
  await page.getByRole('button',{name:'Import Keywords'}).click();
  await expect(page.getByLabel('Keywords (one per line)')).toHaveValue('coat rack\nfailed query');
  const request = page.waitForRequest((req) => req.url().endsWith('/api/check-rank') && req.method() === 'POST');
  await page.getByRole('button',{name:'Check Rankings'}).click();
  expect((await request).postDataJSON()).toMatchObject({country:'us', region:'Florida', city:'Miami'});
  const result = page.getByRole('row').filter({hasText:'coat rack'});
  await expect(result).toContainText('11');
  await expect(page.getByRole('row').filter({hasText:'failed query'})).toContainText('Provider request failed');
  await expect(page.getByRole('heading',{name:/Miami, Florida, United States/})).toBeVisible();
  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button',{name:'Export CSV'}).click();
  const csv = await readFile(await (await csvDownload).path(), 'utf8');
  expect(csv).toContain('Search location');
  expect(csv).toContain('Miami, Florida, United States');
  await page.getByRole('link',{name:'View saved scan'}).click();
  await expect(page.getByRole('heading',{name:'example.com'})).toBeVisible();
  await expect(page.getByText(/Miami, Florida, United States/)).toBeVisible();
  const savedUrl = page.url();
  await page.getByRole('link',{name:'View analytics'}).click();
  await expect(page.getByRole('heading',{name:'Ranking Trends'})).toBeVisible();
  await expect(page.getByRole('table').filter({hasText:'Average rank'})).toContainText('11.0');

  const second = await browser.newContext();
  const other = await second.newPage();
  await login(other,2);
  await other.goto('/api-keys');
  await expect(other.getByText('No key saved')).toHaveCount(2);
  const serper = other.locator('section').filter({has:other.getByRole('heading',{name:'Serper',exact:true})});
  await serper.getByLabel('Serper API key').fill('fixture-valid-serper');
  await serper.getByRole('button',{name:'Validate and save key'}).click();
  await expect(other.getByText('Serper key saved.')).toBeVisible();
  await other.goto(savedUrl);
  await expect(other.getByRole('heading',{name:/404/})).toBeVisible();
  await other.goto('/history');
  await expect(other.getByText('No ranking searches yet.')).toBeVisible();
  await second.close();
  expect(consoleErrors).toEqual([]);
  expect(failingResponses).toEqual([]);
});

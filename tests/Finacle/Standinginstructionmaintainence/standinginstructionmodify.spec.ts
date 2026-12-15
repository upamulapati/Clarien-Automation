import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import {
  executeStandingInstructionScenario,
  findStandingInstructionScenario,
} from './standingInstructionFlow';

// Standing instruction Modify (HSSIM) is performed by the maker user.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

let homePage: HomePage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
});

test('HSSIM - modify standing instruction', async ({ page }) => {
  const scenario = findStandingInstructionScenario('Modify');

  const { statusMessage } = await executeStandingInstructionScenario(page, scenario, 'Modify');

  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|modified|authorized|authorised|created|added|deleted|disbursed|linked|generated)/i);

  console.log('SI modification status message:', statusMessage);

  console.log('Logging out...');
  await homePage.logout();
});

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

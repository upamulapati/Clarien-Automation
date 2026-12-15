import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import {
  executeStandingInstructionScenario,
  findStandingInstructionScenario,
} from './standingInstructionFlow';

// Standing instruction Cancel (HSSIM) is performed by the maker user.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

let homePage: HomePage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
});

test('HSSIM - cancel standing instruction', async ({ page }) => {
  const scenario = findStandingInstructionScenario('Cancel');

  const { statusMessage } = await executeStandingInstructionScenario(page, scenario, 'Cancel');

  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|cancelled|canceled|modified|authorized|authorised|deleted|created|added|generated)/i);

  console.log('SI cancellation status message:', statusMessage);

  console.log('Logging out...');
  await homePage.logout();
});

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

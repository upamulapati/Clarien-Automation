import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import {
  executeStandingInstructionScenario,
  findStandingInstructionScenario,
} from './standingInstructionFlow';

// HSIM Delete is performed by the maker user.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

let homePage: HomePage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
});

// HSIM - Delete an existing standing instruction.
test('HSIM - delete standing instruction', async ({ page }) => {
  const scenario = findStandingInstructionScenario('Delete', 'HSIM');

  const { statusMessage } = await executeStandingInstructionScenario(page, scenario, 'Delete');

  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|deleted|authorized|authorised|created|added|modified|cancelled|canceled|disbursed|linked|generated)/i);

  console.log('HSIM delete status message:', statusMessage);

  await homePage.logout();
});

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import {
  executeStandingInstructionScenario,
  findStandingInstructionScenario,
} from './standingInstructionFlow';

// HSIM Verify MUST be performed by a DIFFERENT user than the maker who added the SI.
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;

let homePage: HomePage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
});

// HSIM - Verify an existing standing instruction.
test('HSIM - verify standing instruction', async ({ page }) => {
  const scenario = findStandingInstructionScenario('Verify', 'HSIM');

  const { statusMessage } = await executeStandingInstructionScenario(page, scenario, 'Verify');

  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);

  console.log('HSIM verify status message:', statusMessage);

  await homePage.logout();
});

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

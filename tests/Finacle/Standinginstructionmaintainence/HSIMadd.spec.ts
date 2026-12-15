import { test, expect } from '@playwright/test';
import { writeSharedState, saveInstanceResult } from '../../helpers/sharedState';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import {
  executeStandingInstructionScenario,
  findStandingInstructionScenario,
} from './standingInstructionFlow';

// HSIM Add is performed by the maker user.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

let homePage: HomePage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
});

// HSIM - Add a standing instruction (debit + credit part transactions) and
// capture the generated SI number.
test('HSIM - add standing instruction', async ({ page }) => {
  const scenario = findStandingInstructionScenario('Add', 'HSIM');
  const instanceNumber = String(process.env.INSTANCE || scenario.instance || '1');

  const { statusMessage, siNumber } = await executeStandingInstructionScenario(page, scenario, 'Add');

  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);

  if (siNumber && scenario.sharedKey) {
    writeSharedState({ [scenario.sharedKey]: siNumber });
    saveInstanceResult(
      instanceNumber,
      { status: 'passed', standingInstructionId: siNumber },
      'standinginstructions'
    );
  }

  console.log('HSIM add status message:', statusMessage);
  console.log(`=== GENERATED HSIM STANDING INSTRUCTION NUMBER: ${siNumber} ===`);
  expect(siNumber, 'Expected a generated HSIM SI number (NU...)').toBeTruthy();

  await homePage.logout();
});

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

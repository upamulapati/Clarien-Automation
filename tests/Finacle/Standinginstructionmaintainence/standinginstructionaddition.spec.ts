import { test, expect } from '@playwright/test';
import { writeSharedState, saveInstanceResult } from '../../helpers/sharedState';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import {
  executeStandingInstructionScenario,
  findStandingInstructionScenario,
} from './standingInstructionFlow';

// Standing instruction addition (HSSIM) is performed by the maker user.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

let homePage: HomePage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  // Step 1: Login to finacle (maker user).
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
});

// HSSIM - Add a standing instruction (debit + credit part transactions) and
// capture the generated SI number.
test('HSSIM - add standing instruction', async ({ page }) => {
  const scenario = findStandingInstructionScenario('Add');
  const instanceNumber = String(process.env.INSTANCE || scenario.instance || '1');

  const { statusMessage, siNumber } = await executeStandingInstructionScenario(page, scenario, 'Add');

  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);

  // Persist the generated SI number for downstream verification/modify/cancel/delete.
  if (siNumber && scenario.sharedKey) {
    writeSharedState({ [scenario.sharedKey]: siNumber });
    saveInstanceResult(
      instanceNumber,
      { status: 'passed', standingInstructionId: siNumber },
      'standinginstructions'
    );
  }

  console.log('SI addition status message:', statusMessage);
  console.log(`=== GENERATED STANDING INSTRUCTION NUMBER: ${siNumber} ===`);
  expect(siNumber, 'Expected a generated SI number (NU...)').toBeTruthy();

  // Logout from the session.
  console.log('Logging out...');
  await homePage.logout();
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import COMMON_DATA from '../../../data/common-data.json';
import { CREDENTIALS } from '../../../data/credentials';
import { readCollateralRecordForInstance, readFirstCollateralId, readLatestLoanAccount } from '../../helpers/sharedState';
import { COLLATERAL_LODGEMENT_DATA } from '../../config/excelTestData';
import { getSelectedInstances } from '../../helpers/flowStepData';
import { runCollateralHccsPrevalidation } from './collateralHccsPrevalidation';

// Collateral linking verification (HSCLM) MUST be performed by a DIFFERENT user
// than the maker who linked the collateral in collaterallodgementlinking.spec.ts.
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;

// Load the selected Excel scenario. The runner injects the FlowConfig-chosen
// instance via STEP_DATA; this also works with a direct Excel fallback.
const scenario = COLLATERAL_LODGEMENT_DATA.collateralLodgementTestData[0]?.data ?? {};

// Loan account the collateral was linked to. Prefer Excel, then shared state.
const TD_ACCOUNT_ID = scenario.linkAccountId || readLatestLoanAccount();

// Collateral ID to verify. Prefer the id persisted by the previous specs;
// the Excel sheet can also override with an existing id.
const selectedInstance = getSelectedInstances()?.[0] || String(scenario.instance || '');
const instanceRecord = selectedInstance
  ? readCollateralRecordForInstance(selectedInstance, 'collaterallodgement')
  : undefined;
const COLLATERAL_ID =
  scenario.collateralId || scenario['Collateral ID'] || instanceRecord?.id || readFirstCollateralId();

let homePage: HomePage;
let collateralPage: AccountPage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  // Step 1: Login with a different user (verifier) than the maker.
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  collateralPage = new AccountPage(page);
  await runCollateralHccsPrevalidation(
    collateralPage,
    scenario,
    COMMON_DATA.collateralLodgement.screens.linkage
  );
});

// HSCLM - Verify a collateral linkage following the manual test steps.
test('HSCLM - verify collateral linkage', async ({ page }) => {
  console.log(`Verifying linkage of collateral ${COLLATERAL_ID} to A/c ${TD_ACCOUNT_ID}`);

  // HCCS prevalidation has already loaded HSCLM in beforeEach.
  await page.waitForTimeout(3000);

  // Diagnostic: surface the criteria-screen field ids.
  await collateralPage.logVisibleFields('HSCLM verify criteria screen');

  // Step 3: Function - Verify, Linkage Type - A/c, enter A/c id and Collateral
  // id, then click Accept.
  console.log('Selecting Function (Verify) and Linkage Type (A/c)...');
  await collateralPage.selectCollateralDropdown('Verify');
  await collateralPage.setCollateralLinkageTypeAccount();

  console.log(`Entering A/c id: ${TD_ACCOUNT_ID}...`);
  await collateralPage.setCollateralLinkAccountId(TD_ACCOUNT_ID);

  console.log(`Entering Collateral ID: ${COLLATERAL_ID}...`);
  await collateralPage.setCollateralId(COLLATERAL_ID);

  console.log('Clicking Accept button...');
  await collateralPage.clickAccept();
  await page.waitForTimeout(3000);

  // Step 4: Validate and verify the details entered.
  console.log('Clicking Validate button...');
  await collateralPage.clickButtonByText('Validate');
  await collateralPage.acceptWarningPopup();

  // Step 5: Click Submit exactly once. The generic submitForm() clicks Submit up
  // to four times; on this screen the first click commits and later clicks land
  // on a menu item, raising "Invoking the menu results in loss of all entered
  // data" which wipes the confirmation. So issue a single Submit.
  console.log('Clicking Submit button...');
  await collateralPage.clickButtonByText('Submit');

  // Submit may raise an overridable exception shown inline in the FINW frame.
  console.log('Accepting any exception to override and commit the verification...');
  await collateralPage.acceptWarningPopup();
  await page.waitForTimeout(2000);
  await collateralPage.logScreenMessages();

  const statusMessage = await collateralPage.getStatusMessage();
  console.log('Exact status message:', statusMessage);
  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);
  console.log('Linkage verification status message:', statusMessage);
  expect(statusMessage).toBeTruthy();
  expect(statusMessage).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);

  // Step 6: Assert the linkage was verified successfully. getStatusMessage() can
  // be null on this screen, so fall back to scanning every frame's body text
  // for the Finacle success message before it is dismissed.
  let successText = statusMessage ?? '';
  if (!/verified successfully/i.test(successText)) {
    for (const frame of page.frames()) {
      const body = (await frame.locator('body').innerText().catch(() => ''))
        .replace(/\s+/g, ' ').trim();
      if (/verified successfully/i.test(body)) {
        successText = body;
        break;
      }
    }
  }
  expect(successText, 'Expected collateral linkage verification success message').toMatch(/verified successfully/i);

  // Finalise on the confirmation screen (OK, falling back to Accept).
  await collateralPage.clickOkButton();
  await collateralPage.clickAccept();

  // Logout.
  console.log('Logging out...');
  await homePage.logout();
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

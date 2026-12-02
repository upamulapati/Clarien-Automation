import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { SavingsBankAccountPage } from '../../pages/SavingsBankAccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { readTransactionIds, getSharedValue } from '../../helpers/sharedState';
import { getApplicationDate } from '../../helpers/common';
import { TRANSFER_DATA } from '../../config/excelTestData';

const byInstance = (getSharedValue<any>('transactionByInstance') ?? {}) as Record<string, string>;
const recordedIds = readTransactionIds();
const VERIFICATION_ITEMS = recordedIds.length
  ? recordedIds.map((id, i) => {
      const match = Object.entries(byInstance).find(([_, v]) => v === id);
      const instance = match?.[0] ?? String(i + 1);
      const stepDef = TRANSFER_DATA.find((r: any) => String(r.instance ?? r.data?.instance ?? '') === instance);
      return { id, instance, data: stepDef?.data ?? {} };
    })
  : [];

// Verification must be performed by a DIFFERENT user than the maker who posted
// the transfer (the transaction was posted by the maker in transfermaintainence.spec).
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;


let homePage: HomePage;
let tmPage: SavingsBankAccountPage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(20000);

  // Step 1: Login with a different user (verifier) than the maker.
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  tmPage = new SavingsBankAccountPage(page);
});

// HTM (V - Verify) - Authorise/verify the transfer posted in the latest
// transfermaintainence.spec.ts run. The generated transaction ID is read at
// runtime from the shared store.
test('HTM - transfer maintenance verification', async ({ page }) => {
  if (VERIFICATION_ITEMS.length === 0) {
    throw new Error(
      'No transaction ID to verify. Set TRANSACTION_ID in this spec, or run ' +
      'the posting transfer specs first so the id is recorded in ' +
      'data/shared-state.json.'
    );
  }

  console.log(`Verifying ${VERIFICATION_ITEMS.length} transaction(s): ${VERIFICATION_ITEMS.map((i) => i.id).join(', ')}`);

  for (const item of VERIFICATION_ITEMS) {
    const SOL_ID = item.data.solId;
    const MENU_CODE = item.data.menuCode;
    if (!SOL_ID || !MENU_CODE) {
      throw new Error(`TransferMaintenanceData row for instance ${item.instance} is missing solId or menuCode`);
    }
    await verifyTransaction(page, item.id, MENU_CODE, SOL_ID);
  }

  // Logout once after all transactions are verified.
  console.log('Logging out...');
  await homePage.logout();
});

// Runs the HTM Verify flow for a single transaction ID.
async function verifyTransaction(
  page: import('@playwright/test').Page,
  transactionId: string,
  menuCode: string,
  solId: string,
): Promise<void> {
  console.log(`Verifying transaction: ${transactionId}`);

  // Step 1: Select "core server" from the solution drop down.
  console.log('Selecting Core Server...');
  await tmPage.selectCoreServer();

  // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
  await tmPage.ensureSolContext(solId, menuCode);

  // Step 2: Type menu option in finacle.
  console.log(`Searching for ${menuCode}...`);
  await tmPage.searchTransactionManagement(menuCode);
  await page.waitForTimeout(3000);

  // Step 3: Function - V - Verify.
  console.log('Selecting Verify function...');
  await tmPage.selectHtmFunction('V');

  // Step 4: Enter the transaction ID generated during posting.
  console.log('Entering transaction ID to verify...');
  await tmPage.enterHtmTransactionId(transactionId);

  // Step 5: Transaction date - today's date (usually defaulted).
  console.log('Entering transaction date...');
  await tmPage.enterHtmTransactionDate(await getApplicationDate(page));

  // Load the transaction into the verification screen.
  console.log('Clicking Go button...');
  await tmPage.clickHtmGo();
  await page.waitForTimeout(3000);

  // Step 9: Click Submit - the transaction gets authorised/verified.
  console.log('Clicking Submit button...');
  await tmPage.clickHtmSubmit();

  // Dismiss any Warning & Exception popup raised on submit.
  await tmPage.acceptWarningPopup();

  console.log(`=== VERIFIED TRANSACTION ID: ${transactionId} ===`);
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

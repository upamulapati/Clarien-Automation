import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { recordTransactionId, getSharedValue, updateSharedState } from '../../helpers/sharedState';
import { TRANSFER_DATA } from '../../config/excelTestData';

// Transfer maintenance (HTM) is performed by the maker user.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

// Pre/post HACLINQ checks and HTM posting use the resolved part transactions (debits/credits).

let homePage: HomePage;
let tmPage: AccountPage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(600000);
  page.setDefaultTimeout(20000);

  // Step 1: Login to finacle (maker user).
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  tmPage = new AccountPage(page);
});

let matchedCount = 0;
for (const [index, stepDef] of TRANSFER_DATA.entries()) {
  const STEP: any = stepDef.data ?? {};

  // Only run the current-account funding rows from Excel for this spec.
  if (STEP.testType !== 'accountFundingCurrent') continue;
  matchedCount++;

  // Transfer header inputs.
  const SOL_ID = STEP.solId;
  const MENU_CODE = STEP.menuCode;
  const FUNCTION_OPTION = STEP.functionOption;
  const TRAN_TYPE_SUBTYPE = STEP.tranTypeSubType;

  // HTM - Post a transfer (debit one account, credit another) by part
  // transaction and capture the generated transaction ID for verification.
  test(`HTM - transfer maintenance (post by part transaction) (${index + 1})`, async ({ page }) => {
    // Step 1: Select "core server" from the solution drop down.
    console.log('Selecting Core Server...');
    await tmPage.selectCoreServer();

    // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
    await tmPage.ensureSolContext(SOL_ID, MENU_CODE);

    // Step 2: Type menu option in finacle.
    // Pre-HTM HACLINQ verification: capture both account ledgers before the transfer.
    await tmPage.performHaclinqPreValidationForData(STEP);

    console.log(`Searching for ${MENU_CODE}...`);
    await tmPage.searchTransactionManagement(MENU_CODE);
    await page.waitForTimeout(3000);

    // Step 3: Function (defaulted), Sol id, transaction date today (defaulted),
    // Transaction type/subtype, then Go.
    console.log(`Selecting ${FUNCTION_OPTION} function...`);
    await tmPage.selectHtmFunction(FUNCTION_OPTION);

    console.log('Entering Sol id...');
    await tmPage.enterHtmSolId(SOL_ID);

    console.log('Selecting transaction type/subtype...');
    await tmPage.selectHtmTranTypeSubType(TRAN_TYPE_SUBTYPE);

    console.log('Clicking Go button...');
    await tmPage.clickHtmGo();
    await page.waitForTimeout(5000);

    // Diagnostic: surface the part-transaction field ids on the posting screen.
    await tmPage.logVisibleFields('HTM posting screen');

    // Step 4: Enter all part transactions (one-to-one, one-to-many or many-to-many)
    // and post. The helper clicks Add for all entries except the last one, which
    // Post commits.
    console.log('Entering part transactions and posting...');
    const transactionId = await tmPage.postHtmTransfer(STEP);

    // Step 5: Transaction must have generated an ID.
    expect(transactionId, 'HTM transaction ID was not generated').toBeTruthy();
    console.log(`=== GENERATED TRANSACTION ID: ${transactionId} ===`);

    // Persist the transaction ID so the verification spec can authorise it.
    if (transactionId) {
      recordTransactionId(transactionId);
      updateSharedState((state: any) => {
        state.transactionId = transactionId;
        const instance = String(stepDef.instance ?? stepDef.data?.instance ?? index + 1);
        if (!state.transactionByInstance) state.transactionByInstance = {};
        state.transactionByInstance[instance] = transactionId;
      });
    }

    // Acknowledge the confirmation screen.
    console.log('Clicking OK on confirmation...');
    await tmPage.clickHtmOk();

    // Verification - HACLINQ (Account Ledger Inquiry): confirm each part transaction.
    await tmPage.performHaclinqPostValidationForData(STEP, transactionId ?? undefined);

    // Logout.
    console.log('Logging out...');
    await homePage.logout();
  });
}

if (matchedCount === 0) {
  test.skip('No current-account funding rows configured in TransferMaintenanceData', () => {});
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

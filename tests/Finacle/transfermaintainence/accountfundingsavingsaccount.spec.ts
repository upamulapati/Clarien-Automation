import { test, expect } from '@playwright/test';
import { DEFAULT_CUSTOMER } from '../../config/testData';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { recordTransactionId, updateSharedState } from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';
import COMMON_DATA from '../../../data/common-data.json';
import { TRANSFER_DATA } from '../../config/excelTestData';

const SAVINGS_FUNDING_ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'savingsFunding')?.data ?? {};

const USERNAME = COMMON_DATA.credentials.username;
const PASSWORD = COMMON_DATA.credentials.password;

// Transfer header inputs (fallback to the first resolved row).
const SOL_ID = SAVINGS_FUNDING_ROW.solId ?? DEFAULT_CUSTOMER.solId ?? '100';
const TRAN_TYPE_SUBTYPE = SAVINGS_FUNDING_ROW.tranTypeSubType ?? 'T/CI';

test.describe(SAVINGS_FUNDING_ROW.testLabel ?? 'Transfer Maintenance - Fund Savings Account', () => {
  
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  let homePage: HomePage;
  let tmPage: AccountPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
    tmPage = new AccountPage(page);
  });

  let matchedCount = 0;

  // HTM - Post one-to-one, one-to-many, or many-to-many transfers.
  // Generates one Playwright test per resolved transfer row.
  const SAVINGS_FUNDING_TEST_TYPES = [
    'savingsFunding',
    'oneToManyTransfer',
    'manyToManyTransfer',
  ];
  for (const [index, raw] of TRANSFER_DATA.entries()) {
    const STEP: any = raw.data ?? {};
    if (!SAVINGS_FUNDING_TEST_TYPES.includes(STEP.testType)) continue;
    matchedCount++;
    const label = STEP.testLabel
      ? `${STEP.testLabel} - ${raw.instance ?? index + 1}`
      : `transfer instance ${raw.instance ?? index + 1}`;
    const STEP_SOL_ID = STEP.solId ?? SOL_ID;
    const STEP_TRAN_TYPE = STEP.tranTypeSubType ?? TRAN_TYPE_SUBTYPE;

    test(`HTM - transfer maintenance (${label})`, async ({ page }) => {
      // Step 1: Select "core server" from the solution drop down.
      console.log('Selecting Core Server...');
      await tmPage.selectCoreServer();

      // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
      await tmPage.ensureSolContext(STEP_SOL_ID, 'HTM');

      // Pre-HTM HACLINQ verification: capture every distinct account ledger before the transfer.
      await tmPage.performHaclinqPreValidationForData(STEP);

      console.log('Searching for HTM...');
      await tmPage.searchTransactionManagement('HTM');
      await page.waitForTimeout(3000);

      // Step 3: Function - A - Add, Sol id, transaction date today (defaulted),
      // Transaction type/subtype, then Go.
      console.log('Selecting Add function...');
      await tmPage.selectHtmFunction('A');

      console.log('Entering Sol id...');
      await tmPage.enterHtmSolId(String(STEP_SOL_ID));

      console.log('Selecting transaction type/subtype...');
      await tmPage.selectHtmTranTypeSubType(STEP_TRAN_TYPE);

      console.log('Clicking Go button...');
      await tmPage.clickHtmGo();
      await page.waitForTimeout(5000);

      // Diagnostic: surface the part-transaction field ids on the posting screen.
      await tmPage.logVisibleFields('HTM posting screen');

      // Step 4+: Enter all part transactions and post.
      console.log('Entering part transactions and posting...');
      const transactionId = await tmPage.postHtmTransfer(STEP);

      // Surface any validation/exception message from the post.
      const hasError = await tmPage.checkHtmError();
      if (hasError) {
        await tmPage.logScreenMessages();
      }
      expect(hasError).toBe(false);

      // Capture the generated transaction ID (e.g. "CB5") from the
      // "Posted successfully" confirmation screen for verification.
      expect(transactionId, 'HTM transaction ID was not generated').toBeTruthy();
      console.log(`=== GENERATED TRANSACTION ID: ${transactionId} ===`);

      // Persist the transaction ID so the verification spec can authorise it.
      if (transactionId) {
        recordTransactionId(transactionId);
        updateSharedState((state: any) => {
          state.transactionId = transactionId;
          const instance = String(raw.instance ?? index + 1);
          if (!state.transactionByInstance) state.transactionByInstance = {};
          state.transactionByInstance[instance] = transactionId;
        });
      }

      await captureEvidence(page, 'Step: Transaction posted', { transactionId });

      // Acknowledge the confirmation screen.
      console.log('Clicking OK on confirmation...');
      await tmPage.clickHtmOk();

      // Verification - HACLINQ (Account Ledger Inquiry): confirm every part transaction.
      await tmPage.performHaclinqPostValidationForData(STEP, transactionId ?? undefined);

      await captureEvidence(page, 'Step: HACLINQ verification complete', { transactionId });

      // Logout.
      console.log('Logging out...');
      await homePage.logout();
    });
  }

  if (matchedCount === 0) {
    test.skip('No savings-funding rows configured in TransferMaintenanceData', () => {});
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

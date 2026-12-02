import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { getApplicationDate } from '../../helpers/common';
import { recordTransactionId, updateSharedState } from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';

const USER = CREDENTIALS.credentials;

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('Transfer Maintenance - Cheque Transaction', () => {
  let homePage: HomePage;
  let tmPage: AccountPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    homePage = new HomePage(page);
    tmPage = new AccountPage(page);
  });

  let matchedCount = 0;
  for (const [index, stepDef] of TRANSFER_DATA.entries()) {
    const CHEQUE_ROW: any = stepDef;
    const STEP: any = CHEQUE_ROW.data ?? {};
    if (STEP.testType !== 'chequeTransaction') continue;
    matchedCount++;

    const SOL_ID = STEP.solId;
    const MENU_CODE = STEP.menuCode;
    const FUNCTION_OPTION = STEP.functionOption;
    const TRAN_TYPE_SUB_TYPE = STEP.tranTypeSubType;
    const instance = String(CHEQUE_ROW.instance ?? '');

    test(`HTM - Add and post cheque transaction (${STEP.testType || index + 1})`, async ({ page }) => {
    // Clear any stale per-instance transaction ID before this run so a failure here
    // is never masked by an ID from a previous run.
    if (instance) {
      updateSharedState((state: any) => {
        if (state.transactionByInstance) delete state.transactionByInstance[instance];
      });
    }

    console.log('=== Phase: Add and post cheque transaction ===');
    ({ homePage } = await loginToFinacle(page, USER.username, USER.password));

    const today = await getApplicationDate(page);

    // Clone the Excel row so we can inject a unique instrument number and today's date.
    const chequeData: any = JSON.parse(JSON.stringify(STEP));
    const instrumentNumber = Date.now().toString();
    // Instrument details are valid only on the debit (drawer) leg of a cheque transaction.
    if (chequeData.debits?.[0]) {
      chequeData.debits[0].debitInstrumentNumber = instrumentNumber;
      chequeData.debits[0].debitInstrumentDate = today;
    }

    console.log('Selecting Core Server...');
    await tmPage.selectCoreServer();

    // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
    await tmPage.ensureSolContext(SOL_ID, MENU_CODE);

    // Pre-HTM HACLINQ verification for the cheque debit/credit accounts.
    await tmPage.performHaclinqPreValidationForData(chequeData);

    console.log(`Searching for ${MENU_CODE}...`);
    await tmPage.searchTransactionManagement(MENU_CODE);
    await page.waitForTimeout(3000);

    console.log(`Selecting ${FUNCTION_OPTION} function...`);
    await tmPage.selectHtmFunction(FUNCTION_OPTION);

    console.log('Entering Sol id...');
    await tmPage.enterHtmSolId(String(SOL_ID));

    console.log(`Entering transaction date: ${today}`);
    await tmPage.enterHtmTransactionDate(today);

    console.log('Selecting transaction type/subtype...');
    await tmPage.selectHtmTranTypeSubType(TRAN_TYPE_SUB_TYPE);

    console.log('Clicking Go button...');
    await tmPage.clickHtmGo();
    await page.waitForTimeout(5000);

    console.log('Entering part transactions and posting...');
    const transactionId = await tmPage.postHtmTransfer(chequeData);

    const hasError = await tmPage.checkHtmError();
    if (hasError) {
      await tmPage.logScreenMessages();
    }
    expect(hasError).toBe(false);

    expect(transactionId, 'HTM cheque transaction ID was not generated after Post').toBeTruthy();
    const finalId = transactionId as string;
    console.log(`=== GENERATED CHEQUE TRANSACTION ID: ${finalId} ===`);

    recordTransactionId(finalId);
    updateSharedState((state: any) => {
      state.transactionId = finalId;
      state.htmChequeTransactionId = finalId;
      const instance = String(CHEQUE_ROW.instance ?? '');
      if (instance) {
        if (!state.transactionByInstance) state.transactionByInstance = {};
        state.transactionByInstance[instance] = finalId;
      }
    });

    await captureEvidence(page, 'Phase: Cheque transaction posted', { transactionId: finalId });

    console.log('Clicking OK on confirmation...');
    await tmPage.clickHtmOk();

    // Post-HTM HACLINQ verification for the cheque debit/credit accounts.
    await tmPage.performHaclinqPostValidationForData(chequeData, finalId);

    console.log('Logging out...');
    await homePage.logout();
  });
  }

  if (matchedCount === 0) {
    test.skip('No cheque transaction rows configured in TransferMaintenanceData', () => {});
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

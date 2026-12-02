import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { recordTransactionId, updateSharedState } from '../../helpers/sharedState';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { captureEvidence } from '../../helpers/evidence';

const MAKER = CREDENTIALS.credentials;

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('Transfer Maintenance - Save', () => {
  let homePage: HomePage;
  let tmPage: AccountPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    homePage = new HomePage(page);
    tmPage = new AccountPage(page);
  });

  test('HTM - Add and save transaction', async ({ page }) => {
    const ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'saveTransaction') ?? {};
    const STEP: any = ROW.data ?? {};

    const SOL_ID = STEP.solId;
    const MENU_CODE = STEP.menuCode;
    const FUNCTION_OPTION = STEP.functionOption;
    const TRAN_TYPE_SUBTYPE = STEP.tranTypeSubType;

    const entries = tmPage.getHtmPartTransactions(STEP);
    const debit = entries.find((e) => e.type === 'D');
    const credit = entries.find((e) => e.type === 'C');

    expect(debit, 'Debit part transaction must be configured in transfer data').toBeTruthy();
    expect(credit, 'Credit part transaction must be configured in transfer data').toBeTruthy();

    const fallbackCcy = STEP.ccy ?? STEP.currency;
    const getCcy = (entry: any) => {
      const f = entry?.fields ?? {};
      return (
        f['debitRef.CCY'] ??
        f['creditRef.CCY'] ??
        f['Ref.CCY'] ??
        f['ccy'] ??
        f['currency'] ??
        fallbackCcy
      );
    };
    const debitCcy = String(getCcy(debit)).toUpperCase();
    const creditCcy = String(getCcy(credit)).toUpperCase();
    const usePostByPartTransaction = debitCcy !== creditCcy;

    async function assertHtmSuccess(stage: string, successPattern?: RegExp) {
      const hasError = await tmPage.checkHtmError();
      const statusMsg = await tmPage.getStatusMessage();
      const isError =
        hasError ||
        !!(statusMsg && /error|failed|invalid|cannot|unsuccessful|rejected|not posted/i.test(statusMsg));

      if (isError) {
        await tmPage.logScreenMessages();
        await captureEvidence(page, `HTM ${stage} failed`, { statusMsg, hasError });
        expect(false, `HTM ${stage} failed: ${statusMsg ?? 'validation/exception error'}`).toBe(true);
      }

      if (successPattern && statusMsg) {
        expect(statusMsg, `HTM ${stage} success message not matched. Got: ${statusMsg}`).toMatch(successPattern);
      }
    }

    console.log('=== Phase 1: Add and save transaction ===');

    ({ homePage } = await loginToFinacle(page, MAKER.username, MAKER.password));

    console.log('Selecting Core Server...');
    await tmPage.selectCoreServer();

    // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
    await tmPage.ensureSolContext(SOL_ID, MENU_CODE);

    // Pre-HTM HACLINQ verification: capture every distinct account ledger before saving.
    await tmPage.performHaclinqPreValidationForData(STEP);

    console.log(`Searching for ${MENU_CODE}...`);
    await tmPage.searchTransactionManagement(MENU_CODE);
    await page.waitForTimeout(3000);

    console.log(`Selecting ${FUNCTION_OPTION} function...`);
    await tmPage.selectHtmFunction(FUNCTION_OPTION);

    console.log(`Entering Sol id: ${SOL_ID}`);
    await tmPage.enterHtmSolId(String(SOL_ID));

    console.log(`Selecting transaction type/subtype: ${TRAN_TYPE_SUBTYPE}`);
    await tmPage.selectHtmTranTypeSubType(TRAN_TYPE_SUBTYPE);

    console.log('Clicking Go button...');
    await tmPage.clickHtmGo();
    await page.waitForTimeout(5000);

    console.log('Filling part transactions and saving...');
    const savedTransactionId = await tmPage.saveHtmTransfer(STEP);
    expect(savedTransactionId, 'Transaction ID was not generated after Save').toBeTruthy();
    const savedId = savedTransactionId as string;
    console.log(`=== SAVED TRANSACTION ID: ${savedId} ===`);

    await assertHtmSuccess('Save');

    recordTransactionId(savedId);
    updateSharedState((state: any) => {
      state.htmSavedTransactionId = savedId;
      const instance = String(ROW.instance ?? '');
      if (instance) {
        if (!state.transactionByInstance) state.transactionByInstance = {};
        state.transactionByInstance[instance] = savedId;
      }
    });

    await captureEvidence(page, 'Phase 1: Transaction saved', {
      savedTransactionId: savedId,
      debitCcy,
      creditCcy,
      usePostByPartTransaction,
    });

    console.log('Clicking OK on confirmation...');
    await tmPage.clickHtmOk();

    console.log('Logging out...');
    await homePage.logout();
    await page.waitForTimeout(3000);
  });
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

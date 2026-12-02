import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { recordTransactionId, updateSharedState, getSharedValue } from '../../helpers/sharedState';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { captureEvidence } from '../../helpers/evidence';

const MODIFIER = CREDENTIALS.secondCredentials;

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('Transfer Maintenance - Modify', () => {
  let homePage: HomePage;
  let tmPage: AccountPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    homePage = new HomePage(page);
    tmPage = new AccountPage(page);
  });

  test('HTM - Modify and post transaction', async ({ page }) => {
    const ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'modifyTransaction') ?? {};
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

    // Currency rule: Post by Part Transaction when the two sides differ.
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

    // Resolve the saved transaction ID from Excel, shared state, or the most
    // recently recorded transaction. This lets the Modify spec run independently
    // when a pre-existing unposted transaction ID is supplied.
    const savedTransactionId =
      STEP.savedTransactionId ??
      getSharedValue('htmSavedTransactionId') ??
      getSharedValue((state: any) => state.transactionIds?.slice(-1)[0]);
    expect(savedTransactionId, 'Saved transaction ID must be provided for Modify').toBeTruthy();
    const savedId = String(savedTransactionId);

    // Build per-record modify fields from existing debit/credit columns.
    const buildModifyFields = (entry: any) => {
      const prefix = entry.type === 'D' ? 'debit' : 'credit';
      return {
        options: STEP[`${prefix}Options`] ?? STEP.debitOptions ?? STEP.creditOptions,
        amount: STEP[`${prefix}Amount`],
        transactionParticulars: STEP[`${prefix}TransactionParticulars`],
        transactionParticularsCode: STEP[`${prefix}TransactionParticularsCode`],
        remarks1: STEP[`${prefix}Remarks1`],
        remarks2: STEP[`${prefix}Remarks2`],
        grantTemporaryOverdraft: STEP.GrantTemporaryOverdraft,
      };
    };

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

    // ============================================================
    // Modify the saved transaction and post (second user).
    // ============================================================
    console.log('=== Phase 2: Modify and post transaction ===');

    ({ homePage } = await loginToFinacle(page, MODIFIER.username, MODIFIER.password));

    console.log('Selecting Core Server...');
    await tmPage.selectCoreServer();

    // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
    await tmPage.ensureSolContext(SOL_ID, MENU_CODE);

    // Pre-HTM HACLINQ verification: capture every distinct account ledger before the modify.
    await tmPage.performHaclinqPreValidationForData(STEP);

    console.log(`Searching for ${MENU_CODE}...`);
    await tmPage.searchTransactionManagement(MENU_CODE);
    await page.waitForTimeout(3000);

    console.log(`Selecting ${FUNCTION_OPTION} function...`);
    await tmPage.selectHtmFunction(FUNCTION_OPTION);

    console.log(`Entering saved transaction id: ${savedId}`);
    await tmPage.enterHtmTransactionId(savedId);

    console.log('Clicking Go button...');
    await tmPage.clickHtmGo();
    await page.waitForTimeout(5000);

    await assertHtmSuccess('Modify load');

    // Modify Record 1, then select and modify Record 2.
    // In modify mode the Add button creates a new record, so we just
    // navigate to the next record and apply the changes before posting.
    console.log('Modifying Record 1...');
    await tmPage.setHtmPartTranFields(buildModifyFields(entries[0]));

    console.log('Selecting Record 2 to modify...');
    await tmPage.selectHtmRecord(2);

    console.log('Modifying Record 2...');
    await tmPage.setHtmPartTranFields(buildModifyFields(entries[1]));

    // Click Go on List All Part Transactions, then Back, then Post.
    await tmPage.clickHtmListAllGo();
    await tmPage.clickHtmBack();

    if (usePostByPartTransaction) {
      console.log('Clicking Post by Part Transaction button...');
      await tmPage.clickHtmPostByPartTransaction();
    } else {
      console.log('Clicking Post button...');
      await tmPage.clickHtmPost();
    }
    await page.waitForTimeout(5000);

    await assertHtmSuccess('Post', /posted|successfully|completed|authorised|authorized/i);

    const finalTransactionId = await tmPage.getHtmTransactionId();
    expect(finalTransactionId, 'Final transaction ID was not generated after Post').toBeTruthy();
    const finalId = finalTransactionId as string;
    console.log(`=== FINAL TRANSACTION ID: ${finalId} ===`);

    recordTransactionId(finalId);
    updateSharedState((state: any) => {
      state.transactionId = finalId;
      state.htmFinalTransactionId = finalId;
      const instance = String(ROW.instance ?? '');
      if (instance) {
        if (!state.transactionByInstance) state.transactionByInstance = {};
        state.transactionByInstance[instance] = finalId;
      }
    });

    await captureEvidence(page, 'Phase 2: Transaction modified and posted', {
      savedTransactionId: savedId,
      finalTransactionId: finalId,
      debitCcy,
      creditCcy,
      usePostByPartTransaction,
    });

    console.log('Clicking OK on confirmation...');
    await tmPage.clickHtmOk();

    // Post-HTM HACLINQ verification using the modified amounts.
    const postValidationEntries = tmPage.getHtmPartTransactions(STEP).map((e: any) => ({
      ...e,
      amount: e.amount,
    }));
    await tmPage.performHaclinqPostValidation(postValidationEntries, finalId);

    console.log('Logging out...');
    await homePage.logout();
  });
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

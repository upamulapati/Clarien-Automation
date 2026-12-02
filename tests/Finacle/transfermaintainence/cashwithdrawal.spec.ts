import { test, expect } from '@playwright/test';
import { CashTransactionPage } from '../../pages/CoreBanking/CashTransactionPage';
import { HomePage } from '../../pages/HomePages/HomePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { captureEvidence } from '../../helpers/evidence';
import { CREDENTIALS } from '../../../data/credentials';
import { recordTransactionId, updateSharedState } from '../../helpers/sharedState';
import { TRANSFER_DATA } from '../../config/excelTestData';

const MAKER = CREDENTIALS.credentials;
const VERIFIER = CREDENTIALS.verifierCredentials;

test.describe('HCASHWD - Cash Withdrawal Post and Verify', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(600000);
  });

  let matchedCount = 0;
  for (const [index, stepDef] of TRANSFER_DATA.entries()) {
    const CASH_ROW: any = stepDef;
    const STEP: any = CASH_ROW.data ?? {};
    if (['cashWithdrawalSave', 'cashWithdrawalModify', 'cashWithdrawalVerify'].includes(STEP.testType)) continue;
    if (STEP.testType !== 'cashWithdrawal' && STEP.menuCode !== 'HCASHWD') continue;
    if (!STEP.debitAccount || !STEP.debitAmount || !STEP.functionOption) continue;
    matchedCount++;

    const ACCOUNT_ID = STEP.debitAccount;
    const CURRENCY = STEP.currency;
    const AMOUNT = STEP.debitAmount;
    const TRAN_TYPE_SUBTYPE = STEP.tranTypeSubType;
    const SOL_ID = STEP.solId;
    const MENU_CODE = STEP.menuCode;
    const PART_TRAN_TYPE = STEP.partTranType;
    const FUNCTION_OPTION = STEP.functionOption;
    const DENOM_VALUE = STEP.denominationValue ?? '';
    const DENOM_QTY = STEP.denominationQuantity ?? '';

    test(`HCASHWD - post and verify cash withdrawal (${STEP.testType || MENU_CODE || index + 1})`, async ({ page }) => {
    // Step 1: Login to finacle.
    const { homePage } = await loginToFinacle(page, MAKER.username, MAKER.password);
    const cash = new CashTransactionPage(page);

    // Step 2: Pre-validate the debit account in HACLINQ before opening HCASHWD.
    await cash.selectCoreServer();
    await cash.performHaclinqPreValidation([ACCOUNT_ID]);

    // Step 3: Invoke HCASHWD.
    await cash.invokeCashMenu(MENU_CODE, SOL_ID);
    await captureEvidence(page, 'HCASHWD menu invoked', { accountId: ACCOUNT_ID, amount: AMOUNT, ccy: CURRENCY });

    // Step 3-5: Add function, transaction type, then Go.
    await cash.selectFunction(FUNCTION_OPTION);
    await cash.selectTranTypeSubType(TRAN_TYPE_SUBTYPE);
    await cash.clickGo();
    await page.waitForTimeout(3000);
    await captureEvidence(page, 'HCASHWD add screen opened', { tranTypeSubType: TRAN_TYPE_SUBTYPE });

    // Step 6-8: Debit account, currency, amount and list all part transactions.
    await cash.selectCurrency(CURRENCY);
    await cash.selectPartTranType(PART_TRAN_TYPE);
    await cash.enterAccountId(ACCOUNT_ID);
    await cash.enterAmount(AMOUNT);
    await cash.selectListAllPartTransaction(STEP.debitOptions);
    await captureEvidence(page, 'HCASHWD transaction details entered', {
      accountId: ACCOUNT_ID,
      amount: AMOUNT,
      ccy: CURRENCY,
      partTran: 'Debit',
    });

    // Step 8-9: Denomination and OK.
    await cash.clickDenomination();
    await cash.fillDenomination(AMOUNT, {
      value: DENOM_VALUE,
      quantity: DENOM_QTY,
    });
    await cash.clickOk();

    // Step 10: Post.
    await cash.clickPost();
    await page.waitForTimeout(3000);

    const postError = await cash.getExactErrorMessage();
    if (postError) {
      await cash.logScreenMessages();
      throw new Error(`HCASHWD post error: ${postError}`);
    }

    const transactionId = await cash.getTransactionId();
    expect(transactionId, 'Transaction ID was not generated after Post').not.toBeNull();
    console.log(`=== HCASHWD Transaction ID: ${transactionId} ===`);

    const postMessage = await cash.getStatusMessage();
    expect(
      postMessage,
      `Expected posted success message, got: ${postMessage}`
    ).toMatch(/successfully|posted|completed| authorised| authorized/i);

    await captureEvidence(page, 'HCASHWD posted', {
      transactionId,
      accountId: ACCOUNT_ID,
      amount: AMOUNT,
      ccy: CURRENCY,
      postMessage,
    });

    if (transactionId) {
      recordTransactionId(transactionId);
      updateSharedState((state: any) => {
        if (!state.transactionByInstance) state.transactionByInstance = {};
        state.transactionByInstance[String(CASH_ROW.instance ?? '')] = transactionId;
      });
    }

    // Acknowledge the confirmation screen.
    await cash.clickOk();

    // Post-HTM HACLINQ verification for the debited account.
    await cash.performHaclinqPostValidationForAccount(ACCOUNT_ID, AMOUNT, 'Debit', transactionId ?? undefined);

    await homePage.logout();

    // Step 11-15: Verifier login and verify.
    const { homePage: verifierHomePage } = await loginToFinacle(
      page,
      VERIFIER.username,
      VERIFIER.password
    );
    await cash.invokeCashMenu(MENU_CODE, SOL_ID);
    await cash.selectFunction('V');
    await cash.enterTransactionId(transactionId!);
    await cash.clickGo();
    await page.waitForTimeout(3000);

    await cash.clickVerifyOkOrSubmit();
    await page.waitForTimeout(3000);

    const verifyError = await cash.getExactErrorMessage();
    if (verifyError) {
      await cash.logScreenMessages();
      throw new Error(`HCASHWD verification error: ${verifyError}`);
    }

    const verifyMessage = await cash.getStatusMessage();
    expect(
      verifyMessage,
      `Expected verification success message, got: ${verifyMessage}`
    ).toMatch(/successfully|verified|authorised|authorized|approved|completed|posted/i);

    console.log(`=== HCASHWD Verified: ${transactionId} - ${verifyMessage} ===`);
    await captureEvidence(page, 'HCASHWD verified', { transactionId, verifyMessage });
    await verifierHomePage.logout();
  });
  }

  if (matchedCount === 0) {
    test.skip('No cash-withdrawal rows configured in TransferMaintenanceData', () => {});
  }

  // === STRICT ASSERTIONS INJECTION ===
  test.afterEach(async ({ page }) => {
    const html = (await page.content()).toLowerCase();
    expect(html).not.toMatch(/core dump|internal server error/);
  });
});

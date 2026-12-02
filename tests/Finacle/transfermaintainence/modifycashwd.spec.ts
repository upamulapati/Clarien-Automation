import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { CashTransactionPage } from '../../pages/CoreBanking/CashTransactionPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { getSuiteName, getInstanceResult, saveInstanceResult, recordTransactionId, getLastRecordedTransactionId, getLatestPassedTransactionDate } from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';

const MAKER = CREDENTIALS.credentials;
const SUITE_NAME = getSuiteName('cashWithdrawal');

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('HCASHWD - Cash Withdrawal Modify', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(600000);
  });

  async function assertCashSuccess(
    cash: CashTransactionPage,
    stage: string,
    page: any,
    successPattern?: RegExp
  ): Promise<string | null> {
    const error = await cash.getExactErrorMessage();
    if (error) {
      await cash.logScreenMessages();
      await captureEvidence(page, `HCASHWD ${stage} error`, { error });
      throw new Error(`HCASHWD ${stage} failed: ${error}`);
    }

    const status = await cash.getStatusMessage();
    if (successPattern && status) {
      expect(
        status,
        `HCASHWD ${stage} success message not matched. Got: ${status}`
      ).toMatch(successPattern);
    }
    return status;
  }

  function buildRowData(stepDef: any, index: number) {
    const CASH_ROW: any = stepDef ?? {};
    const STEP: any = CASH_ROW.data ?? {};
    const instance = String(CASH_ROW.instance ?? STEP.instance ?? index + 1);
    const label = STEP.testLabel || `HCASHWD - Modify and post cash withdrawal (${instance})`;
    return {
      instance,
      label,
      accountId: STEP.debitAccount,
      currency: STEP.currency,
      amount: String(STEP.debitAmount),
      tranTypeSubType: STEP.tranTypeSubType,
      solId: STEP.solId,
      menuCode: STEP.menuCode,
      partTranType: (STEP.partTranType ?? 'D') as 'C' | 'D',
      functionOption: (STEP.functionOption ?? 'M') as 'A' | 'M' | 'V',
      savedTransactionId: STEP.savedTransactionId ?? '',
      transactionDate: STEP.transactionDate ?? getInstanceResult(instance, SUITE_NAME)?.transactionDate ?? getLatestPassedTransactionDate(SUITE_NAME) ?? '',
      denomValue: String(STEP.denominationValue ?? ''),
      denomQty: String(STEP.denominationQuantity ?? ''),
    };
  }

  function resolveSavedTransactionId(instance: string, rowSavedId: string): string | undefined {
    return (
      rowSavedId ||
      getInstanceResult(instance, SUITE_NAME)?.transactionId ||
      getInstanceResult(instance, SUITE_NAME)?.accountId ||
      getLastRecordedTransactionId() ||
      process.env.CASHWD_TRANSACTION_ID
    );
  }

  let matchedCount = 0;
  for (const [index, stepDef] of TRANSFER_DATA.entries()) {
    const STEP: any = (stepDef as any)?.data ?? {};
    if (STEP.testType !== 'cashWithdrawalModify') continue;
    if (!STEP.debitAccount || !STEP.debitAmount) continue;
    matchedCount++;

    const row = buildRowData(stepDef, index);

    test(`HCASHWD - Modify and post cash withdrawal (${row.label})`, async ({ page }) => {
      const savedTransactionId = resolveSavedTransactionId(row.instance, row.savedTransactionId);
      test.skip(
        !savedTransactionId,
        `Saved cash-withdrawal transaction ID not found for instance ${row.instance}`
      );

      const { homePage } = await loginToFinacle(page, MAKER.username, MAKER.password);
      const cash = new CashTransactionPage(page);

      console.log(
        `=== HCASHWD Modify: instance ${row.instance}, saved ID ${savedTransactionId}, account ${row.accountId}, amount ${row.amount} ===`
      );

      await cash.selectCoreServer();

      // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
      await cash.ensureSolContext(row.solId, row.menuCode);

      await cash.performHaclinqPreValidation([row.accountId]);

      await cash.searchMenu(row.menuCode);
      await page.waitForTimeout(3000);

      await captureEvidence(page, 'HCASHWD invoked for modify', {
        savedTransactionId,
        accountId: row.accountId,
        amount: row.amount,
        currency: row.currency,
        function: row.functionOption,
      });

      await cash.selectFunction(row.functionOption);
      await cash.enterTransactionId(savedTransactionId as string);
      if (row.transactionDate) await cash.enterTransactionDate(row.transactionDate);
      await cash.clickGo();
      await page.waitForTimeout(5000);

      await assertCashSuccess(cash, 'Modify load', page);

      await cash.selectCurrency(row.currency);
      await cash.selectPartTranType(row.partTranType);
      await cash.enterAccountId(row.accountId);
      await cash.enterAmount(row.amount);
      await cash.selectListAllPartTransaction(STEP.debitOptions);

      await captureEvidence(page, 'HCASHWD modify details entered', {
        savedTransactionId,
        accountId: row.accountId,
        amount: row.amount,
        currency: row.currency,
        partTran: row.partTranType,
      });

      await cash.clickDenomination();
      await cash.fillDenomination(row.amount, {
        value: row.denomValue,
        quantity: row.denomQty,
      });
      await cash.clickOk();

      await cash.clickPost();
      await page.waitForTimeout(3000);

      const statusMessage = await assertCashSuccess(
        cash,
        'Post',
        page,
        /successfully|posted|completed|authorised|authorized/i
      );

      const transactionId = await cash.getTransactionId();
      expect(transactionId, 'Transaction ID was not generated after Post').toBeTruthy();
      const finalId = transactionId as string;
      console.log(`=== HCASHWD Modified/Posted Transaction ID: ${finalId} ===`);

      await captureEvidence(page, 'HCASHWD modify posted', {
        savedTransactionId,
        transactionId: finalId,
        statusMessage,
        accountId: row.accountId,
        amount: row.amount,
        currency: row.currency,
      });

      recordTransactionId(finalId);
      saveInstanceResult(
        row.instance,
        { status: 'passed', transactionId: finalId, accountId: row.accountId, transactionDate: row.transactionDate || getInstanceResult(row.instance, SUITE_NAME)?.transactionDate },
        SUITE_NAME
      );

      await cash.clickOk();

      await cash.performHaclinqPostValidationForAccount(
        row.accountId,
        row.amount,
        'Debit',
        finalId
      );

      await homePage.logout();
    });
  }

  if (matchedCount === 0) {
    test.skip('No cashWithdrawalModify row configured in TransferMaintenanceData', () => {});
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

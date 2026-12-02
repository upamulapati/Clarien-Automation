import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { CashTransactionPage } from '../../pages/CoreBanking/CashTransactionPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { getSuiteName, saveInstanceResult, recordTransactionId } from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';

const MAKER = CREDENTIALS.credentials;
const SUITE_NAME = getSuiteName('cashWithdrawal');

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('HCASHWD - Cash Withdrawal Save', () => {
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
    const label = STEP.testLabel || `HCASHWD - Save cash withdrawal (${instance})`;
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
      functionOption: (STEP.functionOption ?? 'A') as 'A' | 'M' | 'V',
      denomValue: String(STEP.denominationValue ?? ''),
      denomQty: String(STEP.denominationQuantity ?? ''),
    };
  }

  let matchedCount = 0;
  for (const [index, stepDef] of TRANSFER_DATA.entries()) {
    const STEP: any = (stepDef as any)?.data ?? {};
    if (STEP.testType !== 'cashWithdrawalSave') continue;
    if (!STEP.debitAccount || !STEP.debitAmount) continue;
    matchedCount++;

    const row = buildRowData(stepDef, index);

    test(`HCASHWD - Save cash withdrawal (${row.label})`, async ({ page }) => {
      const { homePage } = await loginToFinacle(page, MAKER.username, MAKER.password);
      const cash = new CashTransactionPage(page);

      console.log(`=== HCASHWD Save: instance ${row.instance}, account ${row.accountId}, amount ${row.amount} ===`);

      await cash.selectCoreServer();

      // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
      await cash.ensureSolContext(row.solId, row.menuCode);

      await cash.performHaclinqPreValidation([row.accountId]);

      await cash.searchMenu(row.menuCode);
      await page.waitForTimeout(3000);

      await captureEvidence(page, 'HCASHWD invoked for save', {
        accountId: row.accountId,
        amount: row.amount,
        currency: row.currency,
        function: row.functionOption,
      });

      await cash.selectFunction(row.functionOption);
      await cash.selectTranTypeSubType(row.tranTypeSubType);
      await cash.clickGo();
      await page.waitForTimeout(3000);

      await cash.selectCurrency(row.currency);
      await cash.selectPartTranType(row.partTranType);
      await cash.enterAccountId(row.accountId);
      await cash.enterAmount(row.amount);
      await cash.selectListAllPartTransaction(STEP.debitOptions);

      const transactionDate = await cash.getTransactionDate();

      await captureEvidence(page, 'HCASHWD save details entered', {
        accountId: row.accountId,
        amount: row.amount,
        currency: row.currency,
        partTran: row.partTranType,
        transactionDate,
      });

      await cash.clickDenomination();
      await cash.fillDenomination(row.amount, {
        value: row.denomValue,
        quantity: row.denomQty,
      });
      await cash.clickOk();

      await cash.clickSave();
      await page.waitForTimeout(3000);

      await assertCashSuccess(
        cash,
        'Save',
        page,
        /successfully|saved|completed|posted|authorised|authorized/i
      );

      const transactionId = await cash.getTransactionId();
      expect(transactionId, 'Transaction ID was not generated after Save').toBeTruthy();
      const finalId = transactionId as string;
      console.log(`=== HCASHWD Saved Transaction ID: ${finalId} ===`);

      const statusMessage = await cash.getStatusMessage();
      await captureEvidence(page, 'HCASHWD save complete', {
        transactionId: finalId,
        statusMessage,
        accountId: row.accountId,
        amount: row.amount,
        currency: row.currency,
      });

      recordTransactionId(finalId);
      saveInstanceResult(
        row.instance,
        { status: 'passed', transactionId: finalId, accountId: row.accountId, transactionDate },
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
    test.skip('No cashWithdrawalSave row configured in TransferMaintenanceData', () => {});
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

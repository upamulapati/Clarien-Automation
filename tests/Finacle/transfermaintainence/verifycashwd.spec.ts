import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { CashTransactionPage } from '../../pages/CoreBanking/CashTransactionPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { getSuiteName, getInstanceResult, getLastRecordedTransactionId } from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';

const VERIFIER = CREDENTIALS.verifierCredentials;
const SUITE_NAME = getSuiteName('cashWithdrawal');

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('HCASHWD - Cash Withdrawal Verification', () => {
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
    const label = STEP.testLabel || `HCASHWD - Verify cash withdrawal (${instance})`;
    return {
      instance,
      label,
      transactionId: STEP.transactionId ?? '',
      transactionDate: STEP.transactionDate ?? getInstanceResult(instance, SUITE_NAME)?.transactionDate ?? '',
      solId: STEP.solId,
      menuCode: STEP.menuCode,
      functionOption: (STEP.functionOption ?? 'V') as 'A' | 'M' | 'V',
    };
  }

  function resolveTransactionId(instance: string, rowTransactionId: string): string | undefined {
    return (
      rowTransactionId ||
      getInstanceResult(instance, SUITE_NAME)?.transactionId ||
      getInstanceResult(instance, SUITE_NAME)?.accountId ||
      getLastRecordedTransactionId() ||
      process.env.CASHWD_TRANSACTION_ID
    );
  }

  let matchedCount = 0;
  for (const [index, stepDef] of TRANSFER_DATA.entries()) {
    const STEP: any = (stepDef as any)?.data ?? {};
    if (STEP.testType !== 'cashWithdrawalVerify') continue;
    if (!STEP.solId || !STEP.menuCode) continue;
    matchedCount++;

    const row = buildRowData(stepDef, index);

    test(`HCASHWD - Verify cash withdrawal (${row.label})`, async ({ page }) => {
      const transactionId = resolveTransactionId(row.instance, row.transactionId);
      test.skip(
        !transactionId,
        `Cash-withdrawal transaction ID not found for verification (instance ${row.instance})`
      );

      const { homePage } = await loginToFinacle(page, VERIFIER.username, VERIFIER.password);
      const cash = new CashTransactionPage(page);

      console.log(`=== HCASHWD Verify: instance ${row.instance}, transaction ID ${transactionId} ===`);

      await cash.selectCoreServer();

      // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
      await cash.ensureSolContext(row.solId, row.menuCode);

      await cash.searchMenu(row.menuCode);
      await page.waitForTimeout(3000);

      await captureEvidence(page, 'HCASHWD invoked for verify', {
        transactionId,
        function: row.functionOption,
      });

      await cash.selectFunction(row.functionOption);
      await cash.enterTransactionId(transactionId as string);
      if (row.transactionDate) await cash.enterTransactionDate(row.transactionDate);
      await cash.clickGo();
      await page.waitForTimeout(3000);

      await cash.clickVerifyOkOrSubmit();
      await page.waitForTimeout(3000);

      const verifyStatus = await assertCashSuccess(
        cash,
        'Verify',
        page,
        /successfully|verified|authorised|authorized|approved|completed|posted/i
      );

      console.log(`=== HCASHWD Verified Transaction ID: ${transactionId} - ${verifyStatus} ===`);

      await captureEvidence(page, 'HCASHWD verify complete', {
        transactionId,
        statusMessage: verifyStatus,
      });

      await homePage.logout();
    });
  }

  if (matchedCount === 0) {
    test.skip('No cashWithdrawalVerify row configured in TransferMaintenanceData', () => {});
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { PaymentOrderPage } from '../../pages/CoreBanking/PaymentOrderPage';
import { CREDENTIALS } from '../../../data/credentials';
import { setupDialogHandlers } from '../../config/crmSetup';
import { captureEvidence } from '../../helpers/evidence';
import { HPORDM_TEST_DATA } from '../../config/excelTestData';
import { runHpordmHccsPrevalidation } from './hpordmPrevalidation';

const REQUESTED_INSTANCES = new Set(
  String(process.env.INSTANCES || process.env.INSTANCE || '')
    .split(/[,\s;|]+/)
    .map((value) => value.trim())
    .filter(Boolean)
);

const SCENARIOS = HPORDM_TEST_DATA.paymentOrderTestData.filter(
  (scenario: any) =>
    String(scenario.function).trim().toLowerCase() === 'modify' &&
    (REQUESTED_INSTANCES.size === 0 || REQUESTED_INSTANCES.has(String(scenario.instance)))
);

function requireExcelValue(value: unknown, column: string, scenarioName: string): string {
  const excelValue = String(value ?? '').trim();
  if (!excelValue) {
    throw new Error(`HPORDM Excel column '${column}' is required for modify scenario '${scenarioName}'`);
  }
  return excelValue;
}

function normalizeMessage(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

for (const scenario of SCENARIOS) {
  test(`HPORDM - modify payment order (${scenario.name} - instance ${scenario.instance})`, async ({ page }) => {
    test.setTimeout(900000);

    const paymentOrderId = requireExcelValue(scenario.data.paymentOrderId, 'paymentOrderId', scenario.name);
    const amount = requireExcelValue(scenario.data.amount, 'amount', scenario.name);
    const remarks = requireExcelValue(scenario.data.remarks, 'remarks', scenario.name);
    const expectedSuccessMessage = `Payment Order ID - ${paymentOrderId} modified successfully.`;

    const dialogMessages: string[] = [];
    setupDialogHandlers(page, dialogMessages);

    const { homePage } = await loginToFinacle(
      page,
      CREDENTIALS.credentials.username,
      CREDENTIALS.credentials.password
    );
    const accountPage = new AccountPage(page, dialogMessages);
    const paymentOrderPage = new PaymentOrderPage(page, dialogMessages);

    console.log('Selecting Core Server...');
    await accountPage.selectCoreServer();

    await runHpordmHccsPrevalidation(accountPage, scenario);

    console.log(`Searching for ${scenario.menuOption}...`);
    await accountPage.searchTransactionManagement(scenario.menuOption);
    await page.waitForTimeout(3000);

    console.log(`Selecting ${scenario.function} function...`);
    await accountPage.selectFunction(scenario.function);
    console.log(`Entering Payment Order ID: ${paymentOrderId}`);
    await paymentOrderPage.enterPaymentOrderId(paymentOrderId);
    await paymentOrderPage.clickGo();
    await page.waitForTimeout(3000);

    const modifyFormText = await paymentOrderPage.getPageText();
    expect(modifyFormText, 'HPORDM Modify form must load the requested payment order').toContain(paymentOrderId);
    await captureEvidence(page, `Before modifying payment order details (${scenario.name})`);

    console.log(`Updating amount to ${amount}...`);
    await paymentOrderPage.enterRemittanceAmount(amount);
    console.log('Updating Remarks from Excel...');
    await paymentOrderPage.enterRemarks(remarks);
    await captureEvidence(page, `After modifying payment order details (${scenario.name})`, {
      paymentOrderId,
      amount,
      remarks,
    });

    console.log('Viewing and submitting charge details...');
    await captureEvidence(page, `Before viewing modified charges (${scenario.name})`);
    await paymentOrderPage.clickViewCharges();
    await page.waitForTimeout(3000);
    await captureEvidence(page, `After viewing modified charges (${scenario.name})`);
    await paymentOrderPage.clickChargeSubmit();
    await page.waitForTimeout(3000);

    console.log('Visiting Payment Order tab...');
    await paymentOrderPage.clickPaymentOrderTab();
    await page.waitForTimeout(2000);
    await captureEvidence(page, `Payment Order tab before reimbursement (${scenario.name})`);
    console.log('Visiting Reimbursement Details tab...');
    await paymentOrderPage.clickReimbursementDetailsTab();
    await page.waitForTimeout(2000);
    await captureEvidence(page, `Reimbursement Details tab (${scenario.name})`);
    console.log('Returning to Payment Order tab...');
    await paymentOrderPage.clickPaymentOrderTab();
    await page.waitForTimeout(2000);
    await captureEvidence(page, `Payment Order tab after reimbursement (${scenario.name})`);

    console.log('Submitting payment order modification...');
    await paymentOrderPage.clickMainSubmit();
    await page.waitForTimeout(3000);

    const resultText = [
      await paymentOrderPage.getPageText(),
      ...dialogMessages,
    ].join(' ');
    const normalizedResult = normalizeMessage(resultText);
    const normalizedExpected = normalizeMessage(expectedSuccessMessage);

    await captureEvidence(page, `HPORDM modification submitted (${scenario.name})`, {
      paymentOrderId,
      amount,
      remarks,
      expectedSuccessMessage,
    });

    expect(normalizedResult, 'HPORDM must display the exact modification success message')
      .toContain(normalizedExpected);
    expect(normalizedResult).toContain(paymentOrderId.toLowerCase());
    expect(normalizedResult).not.toMatch(
      /fatal|core dump|internal server error|invalid field value|failed|rejected|not\s+modified|modification\s+failed/
    );

    await paymentOrderPage.clickOkIfPresent();

    console.log('Logging out...');
    await homePage.logout();
  });
}

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

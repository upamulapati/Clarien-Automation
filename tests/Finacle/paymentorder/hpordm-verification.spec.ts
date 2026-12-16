import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { PaymentOrderPage } from '../../pages/CoreBanking/PaymentOrderPage';
import { CREDENTIALS } from '../../../data/credentials';
import { getSharedValue, getInstanceResult } from '../../helpers/sharedState';
import { setupDialogHandlers } from '../../config/crmSetup';
import { HPORDM_TEST_DATA } from '../../config/excelTestData';
import { captureEvidence } from '../../helpers/evidence';
import { runHpordmHccsPrevalidation } from './hpordmPrevalidation';

const REQUESTED_INSTANCES = new Set(
  String(process.env.INSTANCES || process.env.INSTANCE || '')
    .split(/[,\s;|]+/)
    .map((value) => value.trim())
    .filter(Boolean)
);

const SCENARIOS = HPORDM_TEST_DATA.paymentOrderTestData.filter(
  (scenario: any) =>
    String(scenario.function).trim().toLowerCase() === 'add' &&
    (REQUESTED_INSTANCES.size === 0 || REQUESTED_INSTANCES.has(String(scenario.instance)))
);

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

for (const scenario of SCENARIOS) {
  test(`HPORDM - verify payment order (${scenario.name} - instance ${scenario.instance})`, async ({ page }) => {
    test.setTimeout(900000);

    const paymentOrderId =
      getInstanceResult(scenario.instance, 'paymentorder')?.paymentOrderId ??
      getSharedValue((state: any) => (state as any)[scenario.sharedKey] as string | undefined) ??
      '';
    if (paymentOrderId) console.log(`[SharedState] [${scenario.name}] Using Payment Order ID: ${paymentOrderId}`);

    expect(paymentOrderId, 'Payment order ID must be available for verification').toMatch(/\d{6,}/);

    const lastDialogMessages: string[] = [];
  setupDialogHandlers(page, lastDialogMessages);

  const { homePage } = await loginToFinacle(page, CREDENTIALS.verifierCredentials.username, CREDENTIALS.verifierCredentials.password);
  const accountPage = new AccountPage(page);
  const paymentOrderPage = new PaymentOrderPage(page);

  // Step 1: Select "Core Server".
  console.log('Selecting Core Server...');
  await accountPage.selectCoreServer();

  await runHpordmHccsPrevalidation(accountPage, scenario);

  // Step 2: Type menu option "HPORDM".
  console.log('Searching for HPORDM...');
  await accountPage.searchTransactionManagement('HPORDM');
  await page.waitForTimeout(3000);

  // Step 3: Function - V - Verify, enter payment order ID, Go.
  console.log('Selecting Verify function...');
  await accountPage.selectFunction('Verify');
  console.log(`Entering Payment Order ID: ${paymentOrderId}`);
  await paymentOrderPage.enterPaymentOrderId(paymentOrderId);
  console.log('Clicking Go...');
  await paymentOrderPage.clickGo();
  await page.waitForTimeout(3000);
  await captureEvidence(page, `Before verifying payment order details (${scenario.name})`, {
    paymentOrderId,
  });

  // Step 4: Land on payment order page and validate all the details.
  console.log('Validating payment order details...');
  const pageText = await paymentOrderPage.getPageText();
  const cleanText = pageText.replace(/[,\s]/g, '').toLowerCase();

  expect(pageText).toContain(scenario.data.debitAccount);
  expect(cleanText).toContain(`${scenario.data.ccy}${scenario.data.amount}`.toLowerCase());
  expect(pageText).toContain(scenario.data.beneficiaryAccountId);
  expect(pageText).toContain(scenario.data.bic);
  expect(pageText).toContain(scenario.data.bankCode);
  expect(pageText).toContain(scenario.data.branchCode);
  expect(pageText).toContain(scenario.data.country);

  if (scenario.data.ourCorrespondentBic) {
    expect(pageText).toContain(scenario.data.ourCorrespondentBic);
    expect(pageText).toContain(scenario.data.ourCorrespondentBranchCode);
    expect(pageText).toContain(scenario.data.ourCorrespondentBankCode);
  }

  console.log('Visiting Payment Order tab...');
  await paymentOrderPage.clickPaymentOrderTab();
  await page.waitForTimeout(2000);
  await captureEvidence(page, `Payment Order tab before reimbursement (${scenario.name})`);

  console.log('Visiting reimbursement information tab after Payment Order tab...');
  await paymentOrderPage.clickReimbursementDetailsTab();
  await page.waitForTimeout(2000);
  await captureEvidence(page, `Reimbursement Details tab during verification (${scenario.name})`);

  console.log('Returning to Payment Order tab before verification submit...');
  await paymentOrderPage.clickPaymentOrderTab();
  await page.waitForTimeout(2000);
  await captureEvidence(page, `Payment Order tab after reimbursement (${scenario.name})`);

  // Step 7: Click Submit - Payment order is verified successfully.
  console.log('Submitting verification...');
  await paymentOrderPage.clickMainSubmit();
  await page.waitForTimeout(3000);

  const status = await paymentOrderPage.getPageText();
  await captureEvidence(page, `After verifying payment order (${scenario.name})`, {
    paymentOrderId,
    statusPreview: status.substring(0, 500),
  });
  expect(status.toLowerCase()).toContain('verified');
  expect(status.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed/);
  console.log('Status after submit:', status.substring(0, 200));

  console.log('Logging out...');
  await homePage.logout();
  });
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

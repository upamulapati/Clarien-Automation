import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { PaymentOrderPage } from '../../pages/CoreBanking/PaymentOrderPage';
import { CREDENTIALS } from '../../../data/credentials';
import { writeSharedState, getSharedValue, getInstanceResult, saveInstanceResult } from '../../helpers/sharedState';
import { setupDialogHandlers } from '../../config/crmSetup';
import { captureEvidence } from '../../helpers/evidence';
import { getApplicationDate } from '../../helpers/common';
import { HPORDM_TEST_DATA } from '../../config/excelTestData';
import { runHpordmHccsPrevalidation } from './hpordmPrevalidation';

const SHARED_ACCOUNT_ID = getSharedValue<string>('accountId');
if (SHARED_ACCOUNT_ID) console.log(`[SharedState] Using debit/charging account from previous run: ${SHARED_ACCOUNT_ID}`);

const REQUESTED_INSTANCES = new Set(
  String(process.env.INSTANCES || process.env.INSTANCE || '')
    .split(/[,\s;|]+/)
    .map((value) => value.trim())
    .filter(Boolean)
);

const RAW_SCENARIOS = HPORDM_TEST_DATA.paymentOrderTestData.filter(
  (scenario: any) =>
    String(scenario.function).trim().toLowerCase() === 'add' &&
    (REQUESTED_INSTANCES.size === 0 || REQUESTED_INSTANCES.has(String(scenario.instance)))
);

const SCENARIOS = RAW_SCENARIOS.map((scenario: any) => ({
  ...scenario,
  data: {
    ...scenario.data,
    debitAccount: scenario.data?.debitAccount ?? SHARED_ACCOUNT_ID ?? '',
  },
}));

function resolveRequiredExcelDate(value: unknown, businessDate: string, fieldName: string, scenarioName: string): string {
  const excelValue = String(value ?? '').trim();
  if (!excelValue) {
    throw new Error(`HPORDM Excel column '${fieldName}' is required for scenario '${scenarioName}'`);
  }
  return excelValue.toUpperCase() === 'BUSINESS_DATE' ? businessDate : excelValue;
}

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

for (const scenario of SCENARIOS) {
  test(`HPORDM - add payment order remittance (${scenario.name} - instance ${scenario.instance})`, async ({ page }) => {
  test.setTimeout(900000);

  const lastDialogMessages: string[] = [];
  setupDialogHandlers(page, lastDialogMessages);

  const { homePage } = await loginToFinacle(page, CREDENTIALS.credentials.username, CREDENTIALS.credentials.password);
  const accountPage = new AccountPage(page);
  const paymentOrderPage = new PaymentOrderPage(page);

  // Step 1: Select "Core Server" from the solution drop down.
  console.log('Selecting Core Server...');
  await accountPage.selectCoreServer();

  await runHpordmHccsPrevalidation(accountPage, scenario);

  // Step 2: Type menu option "HPORDM".
  console.log('Searching for HPORDM...');
  await accountPage.searchTransactionManagement(scenario.menuOption);
  await page.waitForTimeout(3000);

  // Step 3: Function - Add, Payment product - customer transfer, click GO.
  console.log('Selecting Add function...');
  await accountPage.selectFunction(scenario.function);
  const businessDate = await getApplicationDate(page);
  const inputData = {
    ...scenario.data,
    requestedExecutionDate: resolveRequiredExcelDate(
      scenario.data.requestedExecutionDate,
      businessDate,
      'requestedExecutionDate',
      scenario.name
    ),
    debitValueDate: resolveRequiredExcelDate(
      scenario.data.debitValueDate,
      businessDate,
      'debitValueDate',
      scenario.name
    ),
    debitExecutionDate: resolveRequiredExcelDate(
      scenario.data.debitExecutionDate,
      businessDate,
      'debitExecutionDate',
      scenario.name
    ),
    creditExecutionDate: resolveRequiredExcelDate(
      scenario.data.creditExecutionDate,
      businessDate,
      'creditExecutionDate',
      scenario.name
    ),
    creditValueDate: resolveRequiredExcelDate(
      scenario.data.creditValueDate,
      businessDate,
      'creditValueDate',
      scenario.name
    ),
  };
  console.log(`Business date: ${businessDate}`);
  await captureEvidence(page, `Step 3: Add function opened (${scenario.name})`, { function: 'Add', paymentProduct: inputData.paymentProduct, businessDate });
  console.log('Selecting Payment product...');
  await paymentOrderPage.selectPaymentProduct(inputData.paymentProduct);
  console.log('Clicking product Go...');
  await paymentOrderPage.clickProductGo();
  await page.waitForTimeout(3000);
  await captureEvidence(page, `Step 3: Product opened (${scenario.name})`, { function: 'Add', paymentProduct: inputData.paymentProduct, businessDate });

  // Assertion: remittance entry form loaded
  const remittanceFormText = await paymentOrderPage.getPageText();
  expect(remittanceFormText).toContain('Debit A/c');

  // Step 4-9: Remittance header details.
  console.log('Entering debit account...');
  await paymentOrderPage.enterDebitAccount(inputData.debitAccount);
  console.log('Entering requested execution date...');
  await paymentOrderPage.enterRequestedExecutionDate(inputData.requestedExecutionDate);
  console.log('Entering remittance CCY/AMT...');
  await paymentOrderPage.selectRemittanceCcy(inputData.ccy);
  await paymentOrderPage.enterRemittanceAmount(inputData.amount);
  if (inputData.needsUsdPopup || inputData.exchangeRate) {
    console.log('Handling USD popup/rate code...');
    await page.waitForTimeout(3000);
    await paymentOrderPage.selectRateCodeIfPresent(inputData.rateCode);
    await page.waitForTimeout(2000);
  }
  console.log('Entering debit value date...');
  await paymentOrderPage.enterDebitValueDate(inputData.debitValueDate);
  console.log('Entering charging account...');
  await paymentOrderPage.enterChargingAccount(inputData.chargingAccount || inputData.debitAccount);
  console.log('Entering debit execution date...');
  await paymentOrderPage.enterDebitExecutionDate(inputData.debitExecutionDate);
  console.log('Entering credit execution date...');
  await paymentOrderPage.enterCreditExecutionDate(inputData.creditExecutionDate);
  console.log('Entering credit value date...');
  await paymentOrderPage.enterCreditValueDate(inputData.creditValueDate);
  await page.waitForTimeout(1000);
  await captureEvidence(page, `Step 4-9: Remittance header filled (${scenario.name})`, { debitAccount: inputData.debitAccount, ccy: inputData.ccy, amount: inputData.amount, debitValueDate: inputData.debitValueDate, creditValueDate: inputData.creditValueDate });

  // Step 10: Beneficiary customer details.
  console.log('Entering beneficiary details...');
  await paymentOrderPage.selectBeneficiaryAddressType(inputData.beneficiaryAddressType);
  if (inputData.beneficiaryBic) {
    await paymentOrderPage.enterBeneficiaryBic(inputData.beneficiaryBic);
  }
  if (inputData.beneficiaryName) {
    await paymentOrderPage.enterBeneficiaryName(inputData.beneficiaryName);
  }
  if (inputData.beneficiaryAddress) {
    await paymentOrderPage.enterBeneficiaryAddress(inputData.beneficiaryAddress);
  }
  await paymentOrderPage.enterBeneficiaryAccountId(inputData.beneficiaryAccountId);
  await paymentOrderPage.enterBeneficiaryCountry(inputData.beneficiaryCountry || inputData.country);

  // Step 11: Account with institution - Address type F, BIC (auto-populates bank/branch), Country.
  console.log('Entering institution details...');
  await paymentOrderPage.selectInstitutionAddressType(inputData.institutionAddressType);
  await paymentOrderPage.enterBic(inputData.bic);
  await paymentOrderPage.enterCountry(inputData.country);
  await paymentOrderPage.applyExtendedExcelFields(inputData);
  await captureEvidence(page, `Step 10-11: Beneficiary and institution details (${scenario.name})`, { beneficiaryAccountId: inputData.beneficiaryAccountId, bic: inputData.bic, country: inputData.country, institutionAddressType: inputData.institutionAddressType });

  // Credit / charge details.
  console.log('Entering credit and charge details...');
  await paymentOrderPage.selectPaymentMethod(inputData.paymentMethod);
  await paymentOrderPage.clickFetchCharges();
  await page.waitForTimeout(2000);

  await paymentOrderPage.selectChargeOption(inputData.chargeOption);
  await page.waitForTimeout(1000);

  console.log('Viewing and submitting charge details...');
  await paymentOrderPage.clickViewCharges();
  await page.waitForTimeout(3000);
  await paymentOrderPage.clickChargeSubmit();
  await page.waitForTimeout(3000);
  await captureEvidence(page, `Step: Charges submitted (${scenario.name})`, { chargeOption: inputData.chargeOption });

  console.log('Visiting reimbursement details tab...');
  await paymentOrderPage.clickReimbursementDetailsTab();
  await page.waitForTimeout(2000);
  await paymentOrderPage.submitReimbursementDetails();
  await page.waitForTimeout(2000);

  console.log('Syncing form values...');
  await paymentOrderPage.syncRemittanceValues(inputData, businessDate);

  if (inputData.needsUsdPopup || inputData.exchangeRate) {
    await paymentOrderPage.dumpFinwHtml('ach-fcc-finw.html');
  }

  console.log('Preparing main submit...');
  await paymentOrderPage.prepareMainSubmit(inputData);
  await page.waitForTimeout(2000);

  console.log('Submitting payment order on main page...');
  await paymentOrderPage.clickMainSubmit();
  await page.waitForTimeout(3000);

  let postSubmitText = await paymentOrderPage.getPageText();
  console.log('postSubmitText preview:', postSubmitText.toLowerCase().replace(/\s+/g, ' ').slice(0, 3000));

  // Assertion: payment order should be added successfully without fatal/core/multibyte errors
  expect(postSubmitText.toLowerCase()).toContain('added successfully');
  expect(postSubmitText.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed|rejected/);
  expect(postSubmitText.toLowerCase()).not.toMatch(/not\s+added|not\s+saved|error\s+while|transaction\s+failed/);

  const paymentOrderId = await paymentOrderPage.getPaymentOrderId(lastDialogMessages);
  console.log(`=== [${scenario.name}] PAYMENT ORDER ID: ${paymentOrderId} ===`);
  await captureEvidence(page, `Step: Payment order submitted (${scenario.name})`, { paymentOrderId, status: 'added successfully' });
  expect(paymentOrderId, 'Payment order ID must be generated').toMatch(/\d{6,}/);
  if (paymentOrderId) {
    saveInstanceResult(
      scenario.instance,
      { status: 'passed', paymentOrderId },
      'paymentorder'
    );
    if (scenario.sharedKey) {
      writeSharedState({ [scenario.sharedKey]: paymentOrderId });
    }
  }

  console.log('Logging out...');
  await homePage.logout();
  });

  if (!scenario.sharedKey) continue;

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
    const accountPage = new AccountPage(page, lastDialogMessages);
    const paymentOrderPage = new PaymentOrderPage(page, lastDialogMessages);

    console.log('Selecting Core Server...');
    await accountPage.selectCoreServer();

    console.log('Searching for HPORDM...');
    await accountPage.searchTransactionManagement(scenario.menuOption);
    await page.waitForTimeout(3000);

    console.log('Selecting Verify function...');
    await accountPage.selectFunction('Verify');
    console.log(`Entering Payment Order ID: ${paymentOrderId}`);
    await paymentOrderPage.enterPaymentOrderId(paymentOrderId);
    console.log('Clicking Go...');
    await paymentOrderPage.clickGo();
    await page.waitForTimeout(3000);
    await captureEvidence(page, `Step: Verify form loaded (${scenario.name})`, { paymentOrderId, function: 'Verify' });

    console.log('Validating payment order details...');
    const pageText = await paymentOrderPage.getPageText();
    const cleanText = pageText.replace(/[,\s]/g, '').toLowerCase();

    expect(pageText).toContain(scenario.data.debitAccount);
    expect(cleanText).toContain(scenario.data.ccy.toLowerCase());
    expect(cleanText).toContain(scenario.data.amount.toLowerCase());
    expect(pageText).toContain(scenario.data.beneficiaryAccountId);
    const expectedBic = (scenario.data.bankCode && scenario.data.branchCode)
      ? (scenario.data.bankCode + scenario.data.branchCode).toLowerCase()
      : scenario.data.bic.toLowerCase();
    expect(cleanText).toContain(expectedBic);
    expect(pageText).toContain(scenario.data.bankCode);
    expect(pageText).toContain(scenario.data.branchCode);
    expect(pageText).toContain(scenario.data.country);

    if (scenario.data.ourCorrespondentBic) {
      expect(pageText).toContain(scenario.data.ourCorrespondentBic);
      expect(pageText).toContain(scenario.data.ourCorrespondentBranchCode);
      expect(pageText).toContain(scenario.data.ourCorrespondentBankCode);
    }

    const businessDate = await getApplicationDate(page);
    console.log('Visiting reimbursement details tab...');
    await paymentOrderPage.clickReimbursementDetailsTab();
    await page.waitForTimeout(2000);
    // await paymentOrderPage.submitReimbursementDetails();
    // await page.waitForTimeout(2000);

    // console.log('Syncing form values...');
    // await paymentOrderPage.syncRemittanceValues(scenario.data, businessDate);

    console.log('Submitting verification...');
    await paymentOrderPage.clickMainSubmit();
    await page.waitForTimeout(3000);

    const status = await paymentOrderPage.getPageText();
    await captureEvidence(page, `Step: Payment order verified (${scenario.name})`, { paymentOrderId, statusPreview: status.substring(0, 500) });
    expect(status.toLowerCase()).toContain('verified');
    expect(status.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed|rejected/);
    expect(status.toLowerCase()).not.toMatch(/not\s+verified|verification\s+failed|transaction\s+failed/);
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

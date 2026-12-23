import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import {
  getInstanceAccountId,
  getSuiteName,
  saveInstanceResult,
  updateInstanceStatus,
} from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';
import { instanceTitle, tagInstance } from '../../helpers/instance';

// Verification of a loan modification must be performed by a DIFFERENT user than
// the maker who modified the loan (the maker modified it in
// Retailloanmodification.spec.ts).
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;
const SUITE_NAME = getSuiteName('retailloan');

const VERIFICATION_ROWS = (RETAIL_LOAN_DATA || []).filter((scenario: any) => {
  const step = scenario.data ?? scenario;
  return (
    String(step.enabled ?? scenario.enabled ?? 'Y').toUpperCase() !== 'N' &&
    String(step.menuOption ?? scenario.menuOption ?? '').toUpperCase() === 'HACMLA' &&
    String(step.function ?? scenario.function ?? '').toLowerCase() === 'verify'
  );
});

let homePage: HomePage;
let loanPage: AccountPage;

function configuredValue(step: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = step[key];
    if (value != null && String(value).trim() !== '') return String(value).trim();
  }
  return '';
}

function resolveLoanAccountId(step: any, instance: string): string {
  const accountId = configuredValue(
    step,
    'A/c. ID',
    'A/c ID'
  );
  if (accountId) return accountId;

  const sharedAccountId = getInstanceAccountId(instance, SUITE_NAME);
  if (sharedAccountId && String(sharedAccountId).trim()) {
    return String(sharedAccountId).trim();
  }

  throw new Error(
    `No retail loan account ID was supplied for verification instance ${instance}, and ` +
    `shared-state.json has no accountId at ${SUITE_NAME}.instances.${instance}`
  );
}

async function visitRequiredVerificationTab(
  page: import('@playwright/test').Page,
  accountPage: AccountPage,
  label: string,
  idFallback: string
): Promise<void> {
  await captureEvidence(page, `${label} verification - before opening`);
  await accountPage.visitLoanTab(label, idFallback);
  await captureEvidence(page, `${label} verification - after opening`);
}

async function allFrameHtml(page: import('@playwright/test').Page): Promise<string> {
  const html: string[] = [];
  for (const frame of page.frames()) {
    html.push(await frame.content().catch(() => ''));
  }
  return html.join('\n');
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(900000);
  page.setDefaultTimeout(20000);

  // Step 1: Login with a different user (verifier) than the maker.
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  loanPage = new AccountPage(page);
});

test.describe.serial('Verify modified retail loan accounts', () => {
  for (const scenario of VERIFICATION_ROWS) {
    const STEP = scenario.data ?? scenario;
    const instance = String(scenario.instance ?? STEP.instance ?? process.env.INSTANCE ?? '').trim();

    test(`HACMLA - verify modified retail loan account ${instanceTitle(instance)}`, async ({ page }) => {
      tagInstance(instance, SUITE_NAME);
      const accountNumber = resolveLoanAccountId(STEP, instance);
      const scheme = configuredValue(STEP, 'Scheme Code', 'Scheme') || 'RetailLoan';

      try {
        await verifyModifiedLoanAccount(page, loanPage, STEP, scheme, accountNumber);
        saveInstanceResult(instance, { status: 'passed', accountId: accountNumber }, SUITE_NAME);
        console.log('Logging out...');
        await homePage.logout();
      } catch (error: any) {
        updateInstanceStatus(instance, 'failed', error?.message || String(error), SUITE_NAME);
        await captureEvidence(page, `Retail loan modification verification ${instanceTitle(instance)} failed`, {
          accountNumber,
          error: error?.message || String(error),
        });
        throw error;
      }
    });
  }
});

// Runs the HACMLA verification flow for a single modified loan A/c ID.
async function verifyModifiedLoanAccount(
  page: import('@playwright/test').Page,
  accountPage: AccountPage,
  STEP: any,
  scheme: string,
  loanAccountNumber: string,
): Promise<void> {
  console.log(`Verifying modified retail loan account (${scheme}): ${loanAccountNumber}`);

  // Select "core server" from the solution drop down.
  console.log('Selecting Core Server...');
  await accountPage.selectCoreServer();

  // Step 2: Type menu option "HACMLA" in finacle.
  console.log('Searching for HACMLA...');
  const menuOption = (STEP['menuOption'] as string) || 'HACMLA';
  const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
  // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
  await accountPage.ensureSolContext(SOL_ID, menuOption);
  await accountPage.searchMenu(menuOption);
  await page.waitForTimeout(3000);
  await captureEvidence(page, 'HACMLA verification criteria - before input', {
    accountNumber: loanAccountNumber,
  });

  // Step 3: Function - V - Verify, Temporary a/c id - the loan account number.
  console.log('Selecting Verify function...');
  await accountPage.selectFunction(String(STEP.function || 'Verify'));

  console.log('Entering loan account ID to verify...');
  await accountPage.enterHacmAccountId(loanAccountNumber);

  // Click Go to load the modified loan account into the verification screen.
  console.log('Clicking Go button...');
  await accountPage.clickGo();

  // A Warning & Exception popup may appear after Go; accept it to continue.
  await accountPage.acceptWarningPopup();
  await captureEvidence(page, 'HACMLA verification record loaded', {
    accountNumber: loanAccountNumber,
  });

  // Finacle requires each listed tab to be visited before verification can submit.
  const requiredTabs: Array<[string, string]> = [
    ['General', 'generaldetails'],
    ['A/C Interest', 'laacctinterest'],
    ['Loan Details', 'lasch'],
    ['LA Interest', 'laint'],
    ['Payment Schedule', 'lamnt'],
    ['Related Party', 'relatedpartydetails'],
    ['MIS Codes', 'miscodes'],
    ['Document', 'documentdetails'],
    ['Fees', 'lachrg'],
    ['Addl. Info', 'additionalinfo'],
  ];
  for (const [label, idFallback] of requiredTabs) {
    console.log(`Visiting required verification tab: ${label}`);
    await visitRequiredVerificationTab(page, accountPage, label, idFallback);
  }

  console.log('Clicking Submit button...');
  await accountPage.submitForm();

  // If a Warning & Exception popup appears, click Accept/OK to continue.
  await accountPage.acceptWarningPopup();

  const verifiedAccountNumber = await accountPage.getGeneratedLoanAccountNumber();
  const resultHtml = await allFrameHtml(page);
  expect(
    resultHtml,
    'Verification must not remain on Finacle Error Details'
  ).not.toMatch(/E4221|there is nothing to verify|visit (?:account|loan|payment|related|MIS|document|fee|additional).*information/i);
  expect(
    verifiedAccountNumber,
    'Verified account number must match the requested modified loan'
  ).toBe(loanAccountNumber);
  console.log(`=== VERIFIED MODIFIED LOAN ACCOUNT NUMBER (${scheme}):`, verifiedAccountNumber, '===');
  await captureEvidence(page, 'Retail loan modification verification result', {
    accountNumber: verifiedAccountNumber || loanAccountNumber,
  });

  console.log('Clicking Accept button...');
  await accountPage.clickAccept();
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

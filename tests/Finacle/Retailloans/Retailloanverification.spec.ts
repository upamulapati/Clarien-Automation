import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import {
  getInstanceAccountId,
  getInstanceResult,
  getSuiteName,
  isDownstreamEligible,
  markInstanceSkipped,
} from '../../helpers/sharedState';
import { getSelectedInstances } from '../../helpers/flowStepData';
import { tagInstance, instanceTitle } from '../../helpers/instance';

// Verification must be performed by a DIFFERENT user than the maker who opened
// the loan (the account was created by finacletest13 in Retailloancreation.spec).
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;
const SUITE_NAME = getSuiteName('retailloan');
const menuOption = 'HOAACVLA';

const selectedInstances = getSelectedInstances();
const selectedSet = selectedInstances ? new Set(selectedInstances) : null;

// Build the verification scenario list from the orchestrator-filtered STEP_DATA
// (or from Excel when run standalone). Ignore related-party rows; those are
// handled during creation and verified at account level.
const VERIFICATION_ROWS = (RETAIL_LOAN_DATA || [])
  .map((entry: any, index: number) => {
    const data = entry.data ?? entry;
    const sheet = String(data.Sheet || '').trim().toLowerCase();
    if (sheet === 'related party' || sheet === 'relatedparty') return null;
    const instance = String(data.instance ?? entry.instance ?? index);
    if (selectedSet && !selectedSet.has(instance)) return null;
    return {
      ...entry,
      data,
      instance,
      solId: data['Sol Id'] ?? data['SOL ID'] ?? data['solId'],
    };
  })
  .filter((s) => s !== null) as any[];

let homePage: HomePage;
let loanPage: AccountPage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(60000);

  // Step 1: Login with a different user (verifier) than the maker.
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  loanPage = new AccountPage(page);
});

// HOAACVLA - Verify/authorise the created retail loan account opening(s).
test.describe.serial('Verify retail loan accounts', () => {
  for (const scenario of VERIFICATION_ROWS) {
    test(`HOAACVLA - verify retail loan account ${instanceTitle(scenario.instance)}`, async ({ page }) => {
      tagInstance(scenario.instance, SUITE_NAME);

      if (!isDownstreamEligible(scenario.instance, SUITE_NAME)) {
        const upstreamResult = getInstanceResult(scenario.instance, SUITE_NAME);
        const skipReason = upstreamResult?.error || 'Upstream Flow Failed';
        markInstanceSkipped(scenario.instance, skipReason, SUITE_NAME);
        test.skip(true, skipReason);
      }

      const LOAN_ACCOUNT_NUMBER = getInstanceAccountId(scenario.instance, SUITE_NAME);
      if (!LOAN_ACCOUNT_NUMBER) {
        throw new Error(`loanAccountId must be available for instance ${scenario.instance}`);
      }
      console.log(`[SharedState] Using loan account for instance ${scenario.instance}: ${LOAN_ACCOUNT_NUMBER}`);
      console.log(`Verifying retail loan account: ${LOAN_ACCOUNT_NUMBER}`);

      const STEP = scenario.data;

      // Select "core server" from the solution drop down
      console.log('Selecting Core Server...');
      await loanPage.selectCoreServer();

      // Step 2: Type menu option "HOAACVLA" in finacle
      console.log('Searching for HOAACVLA...');
      const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];

      // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
      await loanPage.ensureSolContext(SOL_ID, menuOption);

      await loanPage.searchMenu(menuOption);
      await page.waitForTimeout(3000);

      // Step 3: Function - V - Verify, Temporary a/c id - loan account number
      console.log('Selecting Verify function...');
      await loanPage.selectFunction('Verify');

      console.log('Entering temporary loan account ID to verify...');
      await loanPage.enterTemporaryAccountId(LOAN_ACCOUNT_NUMBER);

      // Click Go to load the loan account into the verification screen
      console.log('Clicking Go button...');
      await loanPage.clickGo();

      // Step 4: Visit General details
      console.log('Visiting General details tab...');
      await loanPage.visitLoanTab('General', 'generaldetails');

      // Step 5: Visit Loan details
      console.log('Visiting Loan details tab...');
      await loanPage.visitLoanTab('Loan Details', 'lasch');

      // Step 6: Visit A/c interest details
      console.log('Visiting A/c Interest tab...');
      await loanPage.visitLoanTab('A/C Interest', 'laacctinterest');

      // Step 7: Visit LA interest details
      console.log('Visiting LA Interest tab...');
      await loanPage.visitLoanTab('LA Interest', 'laint');

      // Step 8: Visit payment schedule details
      console.log('Visiting Payment Schedule tab...');
      await loanPage.visitLoanTab('Payment Schedule', 'lamnt');

      // Step 8b: Visit extra payment schedule details
      console.log('Visiting Extra Payment Schedule tab...');
      await loanPage.visitLoanTab('Extra Payment Schedule', 'laprepay');

      // Step 9: Visit related party details
      console.log('Visiting Related Party tab...');
      await loanPage.visitLoanTab('Related Party', 'relatedpartydetails');

      // Step 10: Visit MIS codes details
      console.log('Visiting MIS Codes tab...');
      await loanPage.visitLoanTab('MIS Codes', 'miscodes');

      // Step 11: Visit document details
      console.log('Visiting Document details tab...');
      await loanPage.visitLoanTab('Document', 'documentdetails');

      // Step 12: Visit account limits
      console.log('Visiting Account Limits tab...');
      await loanPage.visitLoanTab('Account Limits', 'acctlmt');

      // Step 13: Visit fees tab
      console.log('Visiting Fees tab...');
      await loanPage.visitLoanTab('Fees', 'lachrg');

      // Step 14: Click Submit - the loan account opening gets authorised/verified.
      // The confirmation screen shows "Verified A/c. ID: <number>" with an Accept
      // button to finalise the authorisation.
      console.log('Clicking Submit button...');
      await loanPage.submitForm();

      // If a Warning & Exception popup appears, click Accept to continue.
      await loanPage.acceptWarningPopup();

      const verifiedAccountNumber = await loanPage.getGeneratedLoanAccountNumber();
      console.log('=== VERIFIED LOAN ACCOUNT NUMBER:', verifiedAccountNumber, '===');
      expect(verifiedAccountNumber, '===').toBeTruthy();
      if (verifiedAccountNumber !== LOAN_ACCOUNT_NUMBER) {
        throw new Error(`Verification returned account ${verifiedAccountNumber} but expected ${LOAN_ACCOUNT_NUMBER}`);
      }

      console.log('Clicking Accept button...');
      await loanPage.clickAccept();

      // Logout
      console.log('Logging out...');
      await homePage.logout();
    });
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

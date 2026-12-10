import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import { getSharedValue } from '../../helpers/sharedState';

const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;
const STEP = RETAIL_LOAN_DATA[0]?.data ?? {};

// Existing account number from which the related party record will be deleted
// (same account used when the related party was added).
const ACCOUNT_ID = getSharedValue<string>('loanAccountId');
if (!ACCOUNT_ID) throw new Error('loanAccountId must be available from the creation spec');
console.log('[SharedState] Using Account ID from previous run:', ACCOUNT_ID);

let homePage: HomePage;
let retailLoanAccountPage: AccountPage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(300000);

  // Navigate to login page and login (same user who added the related party)
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  retailLoanAccountPage = new AccountPage(page);
});

// HACMLA - Delete a related party record from an existing retail loan account
test('HACMLA - delete related party from retail loan account', async ({ page }) => {
  console.log(`Deleting related party on Account ID: ${ACCOUNT_ID}`);

  // Step 1: Select "core server" from solution drop down
  console.log('Selecting Core Server...');
  await retailLoanAccountPage.selectCoreServer();

  // Step 2: Type menu option "HACMLA" in finacle
  console.log('Searching for HACMLA...');
  const menuOption = STEP['menuOption'];
  if (!menuOption) throw new Error('menuOption is required in the Excel sheet');
  const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
  // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
  await retailLoanAccountPage.ensureSolContext(SOL_ID, menuOption);
  await retailLoanAccountPage.searchMenu(menuOption);
  await page.waitForTimeout(3000);

  // Step 3: Function - Modify
  console.log('Selecting Modify function...');
  await retailLoanAccountPage.selectFunction('Modify');

  // Step 4: A/c Id - Enter the account number from which to delete the party
  console.log('Entering account ID to modify...');
  await retailLoanAccountPage.enterHacmAccountId(ACCOUNT_ID || '3200000044');

  // Click Go to load the account
  console.log('Clicking Go button...');
  await retailLoanAccountPage.clickGo();

  // Step 5: Visit Related Party Details
  console.log('Visiting Related Party Details tab...');
  await retailLoanAccountPage.visitLoanTab('Related Party', 'relatedpartydetails');

  // Step 6: Go to the 2nd record (the one to be deleted)
  console.log('Navigating to related party record 2...');
  await retailLoanAccountPage.goToRelatedPartyRecord(2);

  // Step 7: Tick the Record DEL checkbox to mark the record for deletion
  console.log('Marking related party record for deletion...');
  const marked = await retailLoanAccountPage.markRelatedPartyRecordForDeletion();
  if (!marked) {
    console.log('Skipping: no related party record to delete');
    test.skip();
  }

  // Step 8: Click Submit
  console.log('Clicking Submit button...');
  await retailLoanAccountPage.submitForm();

  // Verify modification result
  const result = await retailLoanAccountPage.verifyAccountCreated();
  console.log('Exact result message:', result.message);
  expect(result.success, `Expected success but got: ${result.message}`).toBe(true);
  console.log('Deletion Result:', result.message);
    if (result.message && !/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i.test(result.message)) {
      throw new Error('Expected a success message but got: ' + result.message);
    }
  console.log('Account Number:', result.accountNumber);
  expect(result.accountNumber).toBeTruthy();

  // Logout
  console.log('Logging out...');
  await homePage.logout();
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

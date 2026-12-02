import { test, expect } from '@playwright/test';
import { login, setupDialogHandlers } from '../../config/crmSetup';
import { CRM_TEST_DATA } from '../../config/crmTestData';
import { HomePage } from '../../pages/HomePages/HomePage';
import COMMON_DATA from '../../../data/common-data.json';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { getSharedValue, getTransactionIds } from '../../helpers/sharedState';
import { TRANSFER_DATA } from '../../config/excelTestData';
import { getApplicationDate } from '../../helpers/common';

// Verification must be performed by a DIFFERENT user than the maker who posted
// the transfer. Uses the standard verification credentials.
const CONFIG = {
  baseUrl: CRM_TEST_DATA.common.baseUrl,
  username: COMMON_DATA.verifierCredentials.username,
  password: COMMON_DATA.verifierCredentials.password,
  timeouts: CRM_TEST_DATA.common.timeouts,
};

// Resolve verification items at test runtime so they reflect the current run's posting
// results. Module-scope reads can pick up stale IDs left by previous runs.
function getVerificationItems(): { instance: string; id: string; data: any }[] {
  const byInstance = (getSharedValue<any>('transactionByInstance') ?? {}) as Record<string, string>;
  const suiteName = process.env.SUITE_NAME || 'transferMaintenance';
  const suiteState = (getSharedValue<any>(suiteName) ?? {}) as any;
  const targetInstances = process.env.INSTANCES
    ? new Set(process.env.INSTANCES.split(',').map((s: string) => s.trim()).filter(Boolean))
    : null;

  const items = TRANSFER_DATA.length
    ? TRANSFER_DATA.map((stepDef: any, i: number) => {
        const instance = String(stepDef.instance ?? stepDef.data?.instance ?? i + 1);
        const id = byInstance[instance] || '';
        return { instance, id, data: stepDef.data ?? {} };
      })
    : [{ instance: '1', id: Object.values(byInstance)[0] as string || '', data: {} }];

  return items.filter((item: any) => {
    if (targetInstances && !targetInstances.has(item.instance)) return false;
    if (!item.id) return false;
    // When running under the orchestrator, only verify instances whose upstream posting succeeded.
    const status = suiteState?.instances?.[item.instance]?.status;
    if (status != null && status !== 'passed') {
      console.log(`[transferMaintenance verification] Skipping instance ${item.instance} because posting status is ${status}`);
      return false;
    }
    return true;
  });
}


test.describe('Transfer Maintenance - Verification', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  let lastDialogMessages: string[] = [];
  let homePage: HomePage;
  let tmPage: AccountPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    setupDialogHandlers(page, lastDialogMessages);
    await login(page, CONFIG);

    homePage = new HomePage(page);
    tmPage = new AccountPage(page);
  });

  // HTM (V - Verify) — Authorise/verify each transfer posted by the maker, one by one.
  // Items are resolved at runtime so they reflect the transaction IDs written by the
  // posting specs in this run, not stale values loaded at module scope.
  test('HTM - transfer maintenance verification', async ({ page }) => {
    const VERIFICATION_ITEMS = getVerificationItems();
    if (VERIFICATION_ITEMS.length === 0) {
      test.skip(true, 'No transaction IDs available for verification');
      return;
    }
    console.log(`[SharedState] Verifying transaction IDs: ${VERIFICATION_ITEMS.map((i: any) => `${i.instance}=${i.id}`).join(', ')}`);

    for (const item of VERIFICATION_ITEMS) {
      const TRANSACTION_ID = item.id;
      const stepData = item.data ?? {};
      const STEP_SOL_ID = stepData.solId;
      const STEP_MENU_CODE = stepData.menuCode;
      expect(STEP_SOL_ID, `TransferMaintenanceData row for instance ${item.instance} is missing solId`).toBeTruthy();
      expect(STEP_MENU_CODE, `TransferMaintenanceData row for instance ${item.instance} is missing menuCode`).toBeTruthy();

      await test.step(`Verify instance ${item.instance} (${TRANSACTION_ID})`, async () => {
        expect(TRANSACTION_ID, 'Transaction ID must be available for verification').toBeTruthy();

        console.log(`Verifying transaction: ${TRANSACTION_ID}`);

        // Step 1: Select "core server" from the solution drop down.
        console.log('Selecting Core Server...');
        await tmPage.selectCoreServer();

        // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
        await tmPage.ensureSolContext(STEP_SOL_ID, STEP_MENU_CODE);

        // Pre-verify HACLINQ verification for the debit/credit accounts.
        await tmPage.performHaclinqPreValidationForData(stepData);

        // Step 2: Type menu option in finacle.
        console.log(`Searching for ${STEP_MENU_CODE}...`);
        await tmPage.searchTransactionManagement(STEP_MENU_CODE);
        await page.waitForTimeout(3000);

        // Step 3: Function - V - Verify.
        console.log('Selecting Verify function...');
        await tmPage.selectHtmFunction('V');

        // Step 4: Enter the transaction ID generated during posting.
        console.log('Entering transaction ID to verify...');
        await tmPage.enterHtmTransactionId(TRANSACTION_ID);

        // Step 5: Transaction date - today's date (usually defaulted).
        console.log('Entering transaction date...');
        await tmPage.enterHtmTransactionDate(await getApplicationDate(page));

        // Load the transaction into the verification screen.
        console.log('Clicking Go button...');
        await tmPage.clickHtmGo();
        await page.waitForTimeout(3000);

        // Skip verification if the transaction was already verified.
        const goStatus = await tmPage.getStatusMessage();
        const alreadyVerified = goStatus && /already verified|E4914/i.test(goStatus);
        if (alreadyVerified) {
          console.log(`Transaction ${TRANSACTION_ID} is already verified; skipping Submit. Status: ${goStatus}`);
        } else {
          // Step 6: Click Submit - the transaction gets authorised/verified.
          console.log('Clicking Submit button...');
          await tmPage.clickHtmSubmit();

          // Dismiss any Warning & Exception popup raised on submit.
          await tmPage.acceptWarningPopup();

          console.log(`=== VERIFIED TRANSACTION ID: ${TRANSACTION_ID} ===`);
        }

        // Post-verify HACLINQ verification for the debit/credit accounts.
        await tmPage.performHaclinqPostValidationForData(stepData, TRANSACTION_ID);
      });
    }

    // Logout.
    console.log('Logging out...');
    await homePage.logout();
  });
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

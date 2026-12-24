import { test, expect } from '@playwright/test';
import { getPrimaryConfig, getVerificationConfig, CRM_TEST_DATA } from '../../config/crmTestData';
import { login, setupDialogHandlers } from '../../config/crmSetup';
import { CrmSuspendPage } from '../../pages/CRM/crmSuspendPage';
import { CrmVerificationPage } from '../../pages/CRM/crmVerificationPage';
import { ServicePackPage } from '../../pages/CRM/servicePackPage';
import { getSharedValue } from '../../helpers/sharedState';
import { getCifStatusOperation } from '../../helpers/cifStatusOperation';

const EXISTING_CIF_OPERATION = getCifStatusOperation('retail', 'SUSPEND');
const SHARED_CIF = EXISTING_CIF_OPERATION ? undefined : getSharedValue('cifId');
let sharedCifId = SHARED_CIF || '';
if (SHARED_CIF) console.log(`[SharedState] Using CIF ID from previous run: ${SHARED_CIF}`);

const CIF_ID =
  EXISTING_CIF_OPERATION
    ? EXISTING_CIF_OPERATION.cifId
    : process.env.CIF_ID || process.env.SUSPEND_CIF_ID || sharedCifId;
if (!CIF_ID) throw new Error('No CIF ID — set CIF_ID or SUSPEND_CIF_ID env, or a shared cifId');
sharedCifId = CIF_ID;
console.log(`[CIF_ID] Suspending CIF ID: ${CIF_ID}`);

const CONFIG = getPrimaryConfig();

// ===================== TEST SUITE =====================
test.describe('CIF Suspend', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });
  let lastDialogMessages: string[] = [];

  test.beforeEach(async ({ page }) => {
    test.setTimeout(CONFIG.timeouts.testTimeout);
    setupDialogHandlers(page, lastDialogMessages);
    await login(page, CONFIG);
  });

  test('Suspend CIF via Operations', async ({ page }) => {
    const suspendPage = new CrmSuspendPage(page, CONFIG, lastDialogMessages);
    const cifId = EXISTING_CIF_OPERATION
      ? EXISTING_CIF_OPERATION.cifId
      : sharedCifId || CRM_TEST_DATA.retail.suspend.cifIdToSuspend;
    if (!cifId) throw new Error('No CIF ID — set cifIdToSuspend in crmTestData.json');

    // Step 1-2: Select CRM with Admin login and wait for CRM to load
    await suspendPage.selectCrmWithAdmin();
    await suspendPage.waitForCrmLoad();

    // Step 3: Navigate to CIF Retail > Operations > Suspend/Undo Suspension
    await suspendPage.navigateToSuspendForm(CRM_TEST_DATA.retail.screenId, CRM_TEST_DATA.retail.menuFrameName);

    // Step 4: Enter CIF ID and Submit
    const cifFilled = await suspendPage.fillCifId(cifId);
    expect(cifFilled, 'CIF ID must be filled in the suspend form - check that Operations > Suspend/Undo Suspension menu loaded').toBeTruthy();
    const submitClicked = await suspendPage.clickSubmit();
    expect(submitClicked, 'Submit button must be found and clicked').toBe(true);

    // SP#11: CIF must appear in suspend search results after submit
    const sp = new ServicePackPage(page, CONFIG, lastDialogMessages);
    const suspSearchResult = await sp.verifyCifInSuspendSearchResults(page, cifId);
    expect(suspSearchResult.found, `SP#11: CIF ${cifId} must appear in suspend search results`).toBe(true);

    // Step 5: Right-click CIF in Customer Search Results
    await suspendPage.rightClickCifInResults(cifId, 'cif-suspend');

    // Step 6: Select Suspend from context menu
    const popupPromise = suspendPage.registerPopupPromise();
    const suspendClicked = await suspendPage.clickSuspendContextMenu();
    expect(suspendClicked, 'Suspend Customer must be clicked from context menu').toBe(true);
    await page.waitForTimeout(CONFIG.timeouts.medium);

    // Step 7: Handle Suspend popup — fill reasons and save
    const suspendPopup = await suspendPage.waitForOperationPopup(popupPromise, 'Suspend');
    if (suspendPopup && !suspendPopup.isClosed()) {
      await suspendPage.handleSuspendReasons(
        suspendPopup,
        EXISTING_CIF_OPERATION || undefined
      );
      await suspendPage.saveSuspendPopup(suspendPopup, 'suspend');
    } else {
      expect(suspendPopup, 'Suspend popup must appear after clicking Suspend Customer').toBeTruthy();
    }
    await page.waitForTimeout(CONFIG.timeouts.medium);

    // Step 8: Handle Process Selection popup
    await suspendPage.handleProcessSelectionPopup(page);

    // Store CIF ID for verification.
    sharedCifId = cifId;
    expect(suspendPage.hasSavedSuccessfully('suspend'), 'Suspend must be confirmed - expected "Suspend Customer was saved successfully" dialog').toBe(true);

    console.log('✅ CIF Suspend test completed');
    await suspendPage.doLogout();
  });

});

// =====================================================================
// CIF Suspend Verification (using verification user)
// =====================================================================

const VERIFY_CONFIG = getVerificationConfig();

test.describe('CIF Suspend Verification', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  let lastDialogMessages: string[] = [];

  test.beforeEach(async ({ page }) => {
    test.setTimeout(VERIFY_CONFIG.timeouts.testTimeout);
    setupDialogHandlers(page, lastDialogMessages);
    await login(page, VERIFY_CONFIG);
  });

  test('Approve CIF via Entity Queue', async ({ page }) => {
    const verificationPage = new CrmVerificationPage(page, VERIFY_CONFIG, lastDialogMessages);
    await verificationPage.performVerification({
      cifId: EXISTING_CIF_OPERATION
        ? EXISTING_CIF_OPERATION.cifId
        : sharedCifId || CRM_TEST_DATA.retail.suspend.cifIdToSuspend,
      screenId: CRM_TEST_DATA.retail.screenId,
      menuKeywords: CRM_TEST_DATA.retail.menuKeywords,
      menuFrameName: CRM_TEST_DATA.retail.menuFrameName,
      popupCloseUrls: CRM_TEST_DATA.retail.verification.popupCloseUrls,
      approvalLinkStyle: 'retail',
      searchMenuItem: CRM_TEST_DATA.retail.verification.searchMenuItem,
      searchCriteria: CRM_TEST_DATA.retail.verification.searchCriteria,
      statusLabel: EXISTING_CIF_OPERATION?.approvalDecision === 'Close' ? 'active' : 'suspended',
      screenshotPrefix: 'cif-suspend',
      summaryTitle: 'CIF Suspend Verification',
      sectionLabel: 'CIF Retail',
      decision: EXISTING_CIF_OPERATION?.approvalDecision,
      remarks: EXISTING_CIF_OPERATION?.approvalRemarks
    });
  });
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

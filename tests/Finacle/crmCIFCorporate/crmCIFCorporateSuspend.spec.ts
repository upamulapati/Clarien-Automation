import { test, expect } from '@playwright/test';
import { getPrimaryConfig, getVerificationConfig, CRM_TEST_DATA } from '../../config/crmTestData';
import { login, setupDialogHandlers } from '../../config/crmSetup';
import { CrmSuspendPage } from '../../pages/CRM/crmSuspendPage';
import { CrmVerificationPage } from '../../pages/CRM/crmVerificationPage';
import { getSharedValue } from '../../helpers/sharedState';
import { getCifStatusOperation } from '../../helpers/cifStatusOperation';

const EXISTING_CIF_OPERATION = getCifStatusOperation('corporate', 'SUSPEND');
const SHARED_CIF = EXISTING_CIF_OPERATION ? undefined : getSharedValue('cifId');
let sharedCifId = SHARED_CIF || '';
if (SHARED_CIF) console.log(`[SharedState] Using CIF ID from previous run: ${SHARED_CIF}`);

const CONFIG = getPrimaryConfig();
const VERIFY_CONFIG = getVerificationConfig();

// ===================== TEST SUITE =====================
test.describe('CIF Corporate Suspend', () => {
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
      : sharedCifId || CRM_TEST_DATA.corporate.suspend.cifIdToSuspend;
    if (!cifId) throw new Error('No CIF ID — set cifIdToSuspend in crmTestData.json');

    // Step 1-2: Select CRM with Admin login and wait for CRM to load
    await suspendPage.selectCrmWithAdmin();
    await suspendPage.waitForCrmLoad();

    // Step 3: Navigate to CIF Corporate > Operations > Suspend/Undo Suspension
    await suspendPage.navigateToSuspendForm(CRM_TEST_DATA.corporate.screenId, CRM_TEST_DATA.corporate.menuFrameName);

    // Step 4: Enter CIF ID and Submit
    const cifFilled = await suspendPage.fillCifId(cifId);
    expect(cifFilled, 'CIF ID must be filled in the suspend form - check that Operations > Suspend/Undo Suspension menu loaded').toBeTruthy();
    const submitClicked = await suspendPage.clickSubmit();
    expect(submitClicked, 'Submit button must be found and clicked').toBe(true);

    // Step 5: Right-click CIF in Customer Search Results
    await suspendPage.rightClickCifInResults(cifId, 'cif-corporate-suspend');

    // Step 6: Select Suspend from context menu
    let popupPromise = suspendPage.registerPopupPromise();
    const suspendClicked = await suspendPage.clickSuspendContextMenu();
    expect(suspendClicked, 'Suspend Customer must be clicked from context menu').toBe(true);
    await page.waitForTimeout(CONFIG.timeouts.medium);

    // Step 7: Handle Suspend popup — fill reasons and save
    let suspendPopup = await suspendPage.waitForOperationPopup(popupPromise, 'Suspend');

    // If entity is under verification, approve it first, then retry suspend
    if (!suspendPopup || suspendPopup.isClosed()) {
      const blockingMsg = suspendPage.getBlockingDialogMessage();
      if (blockingMsg && /under verification/i.test(blockingMsg)) {
        console.log(`⚠ Entity blocked: "${blockingMsg}" — attempting verification approval first...`);
        await suspendPage.doLogout();
        await page.waitForTimeout(CONFIG.timeouts.medium);

        // Login as verification user and approve the pending verification
        const verifyDialogs: string[] = [];
        setupDialogHandlers(page, verifyDialogs);
        await login(page, VERIFY_CONFIG);
        const verificationPage = new CrmVerificationPage(page, VERIFY_CONFIG, verifyDialogs);
        try {
          await verificationPage.performVerification({
            cifId: cifId,
            screenId: CRM_TEST_DATA.corporate.screenId,
            menuKeywords: CRM_TEST_DATA.corporate.menuKeywords,
            menuFrameName: CRM_TEST_DATA.corporate.menuFrameName,
            popupCloseUrls: CRM_TEST_DATA.corporate.verification.popupCloseUrls,
            approvalLinkStyle: 'corporate',
            searchMenuItem: CRM_TEST_DATA.corporate.verification.searchMenuItem,
            searchCriteria: CRM_TEST_DATA.corporate.verification.searchCriteria,
            statusLabel: 'active',
            screenshotPrefix: 'cif-corporate-suspend-pre-clear',
            summaryTitle: 'CIF Corporate Pre-Suspend Verification Clearance',
            sectionLabel: 'CIF Corporate',
            decision: EXISTING_CIF_OPERATION?.approvalDecision,
            remarks: EXISTING_CIF_OPERATION?.approvalRemarks
          });
        } catch (verifyErr) {
          console.log(`⚠ Pre-clear verification attempt completed with error: ${(verifyErr as Error).message?.substring(0, 150)}`);
          // Best-effort — proceed to retry suspend even if verification check failed
        }
        console.log('✓ Pre-clear verification attempt done — retrying suspend...');

        // Re-login as primary user and retry suspend
        lastDialogMessages.length = 0;
        setupDialogHandlers(page, lastDialogMessages);
        await login(page, CONFIG);
        const retryPage = new CrmSuspendPage(page, CONFIG, lastDialogMessages);
        await retryPage.selectCrmWithAdmin();
        await retryPage.waitForCrmLoad();
        await retryPage.navigateToSuspendForm(CRM_TEST_DATA.corporate.screenId, CRM_TEST_DATA.corporate.menuFrameName);
        const cifFilled2 = await retryPage.fillCifId(cifId);
        expect(cifFilled2, 'CIF ID must be filled on retry').toBeTruthy();
        await retryPage.clickSubmit();
        await retryPage.rightClickCifInResults(cifId, 'cif-corporate-suspend-retry');
        popupPromise = retryPage.registerPopupPromise();
        await retryPage.clickSuspendContextMenu();
        await page.waitForTimeout(CONFIG.timeouts.medium);
        suspendPopup = await retryPage.waitForOperationPopup(popupPromise, 'Suspend');

        if (suspendPopup && !suspendPopup.isClosed()) {
          await retryPage.handleSuspendReasons(
            suspendPopup,
            EXISTING_CIF_OPERATION || undefined
          );
          await retryPage.saveSuspendPopup(suspendPopup, 'suspend');
        } else {
          const retryBlockMsg = retryPage.getBlockingDialogMessage();
          expect(suspendPopup, `Suspend popup must appear on retry. Blocking: ${retryBlockMsg || 'unknown'}`).toBeTruthy();
        }
        await page.waitForTimeout(CONFIG.timeouts.medium);
        await retryPage.handleProcessSelectionPopup(page);
        sharedCifId = cifId;
        expect(retryPage.hasSavedSuccessfully('suspend'), 'Suspend must be confirmed on retry').toBe(true);
        console.log('✅ CIF Corporate Suspend test completed (after clearing verification)');
        await retryPage.doLogout();
        return;
      }
    }

    if (suspendPopup && !suspendPopup.isClosed()) {
      await suspendPage.handleSuspendReasons(
        suspendPopup,
        EXISTING_CIF_OPERATION || undefined
      );
      await suspendPage.saveSuspendPopup(suspendPopup, 'suspend');
    } else {
      const blockingMsg = suspendPage.getBlockingDialogMessage();
      expect(suspendPopup, `Suspend popup must appear after clicking Suspend Customer. Blocking dialog: ${blockingMsg || 'none'}`).toBeTruthy();
    }
    await page.waitForTimeout(CONFIG.timeouts.medium);

    // Step 8: Handle Process Selection popup
    await suspendPage.handleProcessSelectionPopup(page);

    // Store CIF ID for verification.
    sharedCifId = cifId;
    expect(suspendPage.hasSavedSuccessfully('suspend'), 'Suspend must be confirmed - expected "Suspend Customer was saved successfully" dialog').toBe(true);

    console.log('✅ CIF Corporate Suspend test completed');
    await suspendPage.doLogout();
  });

});

// =====================================================================
// CIF Corporate Suspend Verification (using finacletest01)
// =====================================================================

test.describe('CIF Corporate Suspend Verification', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  let lastDialogMessages: string[] = [];

  test.beforeEach(async ({ page }) => {
    test.setTimeout(VERIFY_CONFIG.timeouts.testTimeout);
    setupDialogHandlers(page, lastDialogMessages);
    await login(page, VERIFY_CONFIG);
  });

  test('Approve Corporate CIF Suspend via Entity Queue', async ({ page }) => {
    const verificationPage = new CrmVerificationPage(page, VERIFY_CONFIG, lastDialogMessages);
    await verificationPage.performVerification({
      cifId: EXISTING_CIF_OPERATION
        ? EXISTING_CIF_OPERATION.cifId
        : sharedCifId || CRM_TEST_DATA.corporate.suspend.cifIdToSuspend,
      screenId: CRM_TEST_DATA.corporate.screenId,
      menuKeywords: CRM_TEST_DATA.corporate.menuKeywords,
      menuFrameName: CRM_TEST_DATA.corporate.menuFrameName,
      popupCloseUrls: CRM_TEST_DATA.corporate.verification.popupCloseUrls,
      approvalLinkStyle: 'corporate',
      searchMenuItem: CRM_TEST_DATA.corporate.verification.searchMenuItem,
      searchCriteria: CRM_TEST_DATA.corporate.verification.searchCriteria,
      statusLabel: EXISTING_CIF_OPERATION?.approvalDecision === 'Close' ? 'active' : 'suspended',
      screenshotPrefix: 'cif-corporate-suspend',
      summaryTitle: 'CIF Corporate Suspend Verification',
      sectionLabel: 'CIF Corporate',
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

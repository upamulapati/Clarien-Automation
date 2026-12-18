import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { DemandDraftPage } from '../../pages/CoreBanking/DemandDraftPage';
import { CREDENTIALS } from '../../../data/credentials';
import { getSharedValue, updateSharedState } from '../../helpers/sharedState';
import { DEMAND_DRAFT_TEST_DATA } from '../../config/excelTestData';
import { setupDialogHandlers } from '../../config/crmSetup';
import { captureEvidence } from '../../helpers/evidence';
import { tagInstance, instanceTitle } from '../../helpers/instance';
import {
  DD_SUITE,
  selectedInstanceSet,
  ddInstanceData,
  saveDDInstanceResult,
  issuedDDInstances,
  ddWorkItems,
} from '../../helpers/demandDraftFlow';

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

const ALL_ROWS = DEMAND_DRAFT_TEST_DATA.demandDraftTestData || [];
const selected = selectedInstanceSet();
// The Post row supplies function/menuOption/field data. If a selected instance
// points at a Post row use it, otherwise fall back to the first Post row.
const matchPost = (r: any) =>
  String(r.enabled).toUpperCase() !== 'N' &&
  String(r.function).toLowerCase() === 'post' &&
  String(r.menuOption).toLowerCase() === 'hddmi';
const scenario =
  ALL_ROWS.find((r: any) => matchPost(r) && selected?.has(String(r.instance ?? '').trim())) ??
  ALL_ROWS.find(matchPost) ?? { data: {} };

// Work items = selected instances (dataRowId), else every issued DD, else a
// single un-tagged run that reads the flat shared-state keys.
const workItems = ddWorkItems(selected, issuedDDInstances());
const processedTxns = new Set<string>();

for (const inst of workItems) {
  const instLabel = inst != null ? ` ${instanceTitle(inst)}` : '';
  test(`HDDMI - demand draft verification${instLabel}`, async ({ page }) => {
    test.setTimeout(900000);
    if (inst != null) tagInstance(inst);

    const instData = ddInstanceData(inst);
    const transactionId =
      instData.demandDraftId ??
      getSharedValue((state: any) => ((state as any)[scenario.sharedKey] ?? (state as any).demandDraftId) as string | undefined) ??
      '';
    console.log(`[SharedState] Demand Draft Transaction ID${inst != null ? ` (instance ${inst})` : ''}: ${transactionId}`);
    expect(transactionId, 'Demand Draft Transaction ID must be available for verification').toMatch(/[A-Z0-9]{2,}/i);
    if (processedTxns.has(transactionId)) {
      console.log(`Transaction ${transactionId} already verified in this spec run — skipping duplicate`);
      return;
    }
    processedTxns.add(transactionId);

    const lastDialogMessages: string[] = [];
    setupDialogHandlers(page, lastDialogMessages);

    const { homePage } = await loginToFinacle(page, CREDENTIALS.verifierCredentials.username, CREDENTIALS.verifierCredentials.password);
    const accountPage = new AccountPage(page);
    const ddPage = new DemandDraftPage(page);

    await accountPage.selectCoreServer();
    // HCCS prevalidation: validates/switches the head SOL context from the
    // 'solId' worksheet column (blank = keep current SOL, no switch).
    await accountPage.ensureSolContext(scenario.data?.solId ?? '', scenario.menuOption);
    await page.waitForTimeout(3000);

    await ddPage.selectFunction(scenario.function);
    await ddPage.enterTransactionId(transactionId);
    await ddPage.clickGo();
    await page.waitForTimeout(3000);

    const ddSrlNo = await ddPage.getDemandDraftSrlNo();
    console.log(`=== DD VERIFICATION SRL NO: ${ddSrlNo} ===`);
    expect(ddSrlNo, 'Demand Draft Serial No. must be available during verification').toMatch(/\d+/);
    updateSharedState((state: any) => { state.demandDraftSrlNo = ddSrlNo; });
    await captureEvidence(page, 'Verification screen - record loaded');

    await ddPage.viewFeeDetails('Verification - Fee details');

    await ddPage.clickSubmit();

    const statusMessage = await ddPage.getStatusMessage();
    const pageText = await ddPage.getPageText();
    await captureEvidence(page, 'Verification result', { statusMessage });
    expect(statusMessage.toLowerCase()).toMatch(/(verified|posted|successfully)/);
    expect(pageText.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed/);
    console.log('Status after verification submit:', statusMessage.substring(0, 200));

    saveDDInstanceResult(inst, {
      status: 'passed',
      accountId: transactionId,
      demandDraftId: transactionId,
      demandDraftSrlNo: ddSrlNo,
    });

    await ddPage.clickAccept();
    await homePage.logout();
  });
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

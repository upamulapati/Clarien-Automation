import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { DemandDraftPage } from '../../pages/CoreBanking/DemandDraftPage';
import { CREDENTIALS } from '../../../data/credentials';
import { getSharedValue } from '../../helpers/sharedState';
import { DEMAND_DRAFT_TEST_DATA } from '../../config/excelTestData';
import { setupDialogHandlers } from '../../config/crmSetup';
import { captureEvidence } from '../../helpers/evidence';
import { tagInstance, instanceTitle } from '../../helpers/instance';
import {
  DD_SUITE,
  selectedInstanceSet,
  ddInstanceData,
  saveDDInstanceResult,
  cancelledDDInstances,
  ddWorkItems,
} from '../../helpers/demandDraftFlow';

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

const ALL_ROWS = DEMAND_DRAFT_TEST_DATA.demandDraftTestData || [];
const selected = selectedInstanceSet();
// The Post row supplies function/menuOption. If a selected instance points at
// a Post row use it, otherwise the first Post row.
const matchPost = (r: any) =>
  String(r.enabled).toUpperCase() !== 'N' &&
  String(r.function).toLowerCase() === 'post' &&
  String(r.menuOption).toLowerCase() === 'hddc';
const scenario =
  ALL_ROWS.find((r: any) => matchPost(r) && selected?.has(String(r.instance ?? '').trim())) ??
  ALL_ROWS.find(matchPost) ?? { data: {} };

// Work items = selected instances, else every instance with a cancellation,
// else a single un-tagged run on the flat shared keys.
const workItems = ddWorkItems(selected, cancelledDDInstances());
const processedTxns = new Set<string>();

for (const inst of workItems) {
  const instLabel = inst != null ? ` ${instanceTitle(inst)}` : '';
  test(`HDDC - demand draft cancellation verification${instLabel}`, async ({ page }) => {
    test.setTimeout(900000);
    if (inst != null) tagInstance(inst);

    const instData = ddInstanceData(inst);
    const cancellationId =
      instData.demandDraftCancellationId ??
      getSharedValue((state: any) => ((state as any)[scenario.sharedKey] ?? (state as any).demandDraftCancellationId) as string | undefined) ??
      '';
    const srlNo =
      instData.demandDraftCancellationSrlNo ??
      getSharedValue((state: any) => (state as any).demandDraftCancellationSrlNo as string | undefined) ??
      '';
    console.log(`[SharedState] DD Cancellation Transaction ID${inst != null ? ` (instance ${inst})` : ''}: ${cancellationId}`);
    console.log(`[SharedState] DD Cancellation Srl No: ${srlNo}`);
    expect(cancellationId, 'DD cancellation transaction ID must be available for verification').toMatch(/[A-Z0-9]{2,}/i);
    expect(srlNo, 'DD cancellation serial number must be available for verification').toMatch(/\d+/);
    if (processedTxns.has(cancellationId)) {
      console.log(`Transaction ${cancellationId} already verified in this spec run — skipping duplicate`);
      return;
    }
    processedTxns.add(cancellationId);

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
    await ddPage.enterTransactionId(cancellationId);
    await ddPage.enterDemandDraftSrlNo(srlNo);
    await ddPage.clickGo();
    await page.waitForTimeout(3000);
    await captureEvidence(page, 'Cancellation verification screen - record loaded');

    await ddPage.clickOk();
    await ddPage.clickSubmit();

    const statusMessage = await ddPage.getStatusMessage();
    const pageText = await ddPage.getPageText();
    await captureEvidence(page, 'Cancellation verification result', { statusMessage });
    expect(statusMessage.toLowerCase()).toMatch(/(verified|successfully|posted)/);
    expect(pageText.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed/);
    console.log('Status after cancellation verification submit:', statusMessage.substring(0, 200));

    saveDDInstanceResult(inst, {
      status: 'passed',
      accountId: cancellationId,
      demandDraftCancellationId: cancellationId,
      demandDraftCancellationSrlNo: srlNo,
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

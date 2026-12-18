import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { DemandDraftPage } from '../../pages/CoreBanking/DemandDraftPage';
import { CREDENTIALS } from '../../../data/credentials';
import { DEMAND_DRAFT_TEST_DATA } from '../../config/excelTestData';
import { getSharedValue, updateSharedState } from '../../helpers/sharedState';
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
  findDDInstanceByTxn,
} from '../../helpers/demandDraftFlow';

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

const ALL_ROWS = DEMAND_DRAFT_TEST_DATA.demandDraftTestData || [];
const selected = selectedInstanceSet();
// The Modify row supplies the fields to change. If a selected instance points
// at a Modify row use it, otherwise fall back to the first Modify row.
const matchModify = (r: any) =>
  String(r.enabled).toUpperCase() !== 'N' &&
  String(r.function).toLowerCase() === 'modify' &&
  String(r.menuOption).toLowerCase() === 'hddmi';
const scenario =
  ALL_ROWS.find((r: any) => matchModify(r) && selected?.has(String(r.instance ?? '').trim())) ??
  ALL_ROWS.find(matchModify) ?? { data: {} };

// Work items = selected instances (dataRowId picks which issued DD to modify),
// else every issued DD, else a single un-tagged run on the flat shared key.
const workItems = ddWorkItems(selected, issuedDDInstances());
const processedTxns = new Set<string>();

for (const inst of workItems) {
  const instLabel = inst != null ? ` ${instanceTitle(inst)}` : '';
  test(`HDDMI - demand draft modification${instLabel}`, async ({ page }) => {
    test.setTimeout(900000);
    if (inst != null) tagInstance(inst);

    const instData = ddInstanceData(inst);
    const transactionId =
      instData.demandDraftId ??
      getSharedValue((state: any) => ((state as any)[scenario.sharedKey] ?? (state as any).demandDraftId) as string | undefined) ??
      '';
    console.log(`[SharedState] Demand Draft Transaction ID for modification${inst != null ? ` (instance ${inst})` : ''}: ${transactionId}`);
    expect(transactionId, 'Demand Draft Transaction ID must be available for modification').toMatch(/[A-Z0-9]{2,}/i);
    if (processedTxns.has(transactionId)) {
      console.log(`Transaction ${transactionId} already modified in this spec run — skipping duplicate`);
      return;
    }
    processedTxns.add(transactionId);

    const lastDialogMessages: string[] = [];
    setupDialogHandlers(page, lastDialogMessages);

    const { homePage } = await loginToFinacle(page, CREDENTIALS.credentials.username, CREDENTIALS.credentials.password);
    const accountPage = new AccountPage(page);
    const ddPage = new DemandDraftPage(page);
    const data = scenario.data ?? {};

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
    console.log(`=== DD MODIFICATION SRL NO: ${ddSrlNo} ===`);
    if (ddSrlNo) {
      updateSharedState((state: any) => { state.demandDraftSrlNo = ddSrlNo; });
    }
    await captureEvidence(page, 'Modify screen - record loaded (before modification)');

    // Fields to modify come from the demanddraft worksheet — same field set as
    // issuance. Only fields present in the sheet row are sent.
    if (data.issueDate) await ddPage.enterIssueDate(data.issueDate);
    if (data.valueDate) await ddPage.enterValueDate(data.valueDate);
    if (data.amount) await ddPage.enterDemandDraftAmount(String(data.amount));
    if (data.payee) await ddPage.enterPayee(String(data.payee));
    await ddPage.fillIssuanceDetails(data);
    await ddPage.fillBeneficiaryAddressDetails(data.beneficiaryAddress);
    await ddPage.fillFeeDetails(data.feeDetails, data.transactionType);

    await ddPage.viewFeeDetails('Modification - Fee details');
    await captureEvidence(page, 'Modify screen - after entering details');

    await ddPage.clickSubmit();
    await page.waitForTimeout(3000);

    let statusMessage = await ddPage.getStatusMessage();
    // The HDDMI modify screen is a multi-record grid: the first submit returns
    // the record to the grid with "Status: Entered". A second submit on the grid
    // commits the modification and generates the transaction ID.
    if (!/(modified|successfully|completed|posted)/i.test(statusMessage)) {
      console.log('Record still in Entered state — submitting again on the grid');
      await captureEvidence(page, 'Modify grid - entered state');
      await ddPage.clickSubmit();
      await page.waitForTimeout(3000);
      statusMessage = await ddPage.getStatusMessage();
    }
    const pageText = await ddPage.getPageText();
    const txns = Array.from(pageText.matchAll(/\b(CB\d{2,})\b/gi)).map((m) => m[1]);
    const statusMatch =
      statusMessage.match(/(?:transaction|txn)\s*(?:id|#|ref)?\s*[:=]?\s*([A-Z]{1,3}\d{2,})/i) ??
      statusMessage.match(/\b(CB\d{2,})\b/i);
    const modificationId = statusMatch ? statusMatch[1] : (txns.find((t) => t === transactionId) ?? txns[0] ?? transactionId);
    console.log(`=== DD MODIFICATION TRANSACTION ID: ${modificationId} ===`);
    console.log(`=== DD MODIFICATION STATUS: ${statusMessage} ===`);
    await captureEvidence(page, 'Modification result', { modificationId, statusMessage });
    expect(statusMessage, 'DD modification must show a success message').toMatch(/(modified|successfully|completed)/i);
    expect(pageText.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed/);

    if (modificationId && scenario.sharedKey) {
      updateSharedState((state: any) => { state[scenario.sharedKey] = modificationId; });
    }
    // Attribute the captured Srl No to the instance that owns this DD.
    const ownerInst = instData.demandDraftId ? inst : findDDInstanceByTxn(transactionId);
    saveDDInstanceResult(ownerInst ?? inst, {
      status: 'passed',
      accountId: modificationId,
      demandDraftId: modificationId,
      demandDraftSrlNo: ddSrlNo || undefined,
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

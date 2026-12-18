import { test, expect } from '@playwright/test';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { DemandDraftPage } from '../../pages/CoreBanking/DemandDraftPage';
import { CREDENTIALS } from '../../../data/credentials';
import { getApplicationDate } from '../../helpers/common';
import { DEMAND_DRAFT_TEST_DATA } from '../../config/excelTestData';
import { updateSharedState } from '../../helpers/sharedState';
import { setupDialogHandlers } from '../../config/crmSetup';
import { captureEvidence } from '../../helpers/evidence';
import { tagInstance, instanceTitle } from '../../helpers/instance';
import { DD_SUITE, selectedInstanceSet, saveDDInstanceResult } from '../../helpers/demandDraftFlow';

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

const ALL_ROWS = DEMAND_DRAFT_TEST_DATA.demandDraftTestData || [];
// When FlowConfig selects instances (dataRowId), only those Add rows execute;
// otherwise every enabled Add row runs (business users can add instances freely).
const selected = selectedInstanceSet();
const SCENARIOS = ALL_ROWS.filter(
  (r: any) =>
    String(r.enabled).toUpperCase() !== 'N' &&
    String(r.function).toLowerCase() === 'add' &&
    (!selected || selected.has(String(r.instance ?? '').trim()))
);

if (SCENARIOS.length === 0) {
  test('HDDMI - demand draft issuance', async () => {
    expect(SCENARIOS.length, 'No enabled Add rows in demanddraft sheet match the selected instances').toBeGreaterThan(0);
  });
}

for (const scenario of SCENARIOS) {
  const instLabel = scenario.instance != null ? ` ${instanceTitle(scenario.instance)}` : '';
  test(`HDDMI - demand draft issuance${instLabel}`, async ({ page }) => {
    test.setTimeout(900000);
    if (scenario.instance != null) tagInstance(scenario.instance);

    const lastDialogMessages: string[] = [];
    setupDialogHandlers(page, lastDialogMessages);

    const { homePage } = await loginToFinacle(page, CREDENTIALS.credentials.username, CREDENTIALS.credentials.password);
    const accountPage = new AccountPage(page);
    const ddPage = new DemandDraftPage(page);

    const today = await getApplicationDate(page);
    const data = scenario.data ?? {};
    // Issue/value dates come from the worksheet; fall back to the application date
    // when the columns are blank.
    const issueDate = data.issueDate || today;
    const valueDate = data.valueDate || today;

    await accountPage.selectCoreServer();
    // HCCS prevalidation: validates/switches the head SOL context from the
    // 'solId' worksheet column (blank = keep current SOL, no switch).
    await accountPage.ensureSolContext(scenario.data?.solId ?? '', scenario.menuOption);
    await page.waitForTimeout(3000);

    await ddPage.selectFunction(scenario.function);
    await ddPage.enterIssueDate(issueDate);
    await ddPage.enterValueDate(valueDate);
    await ddPage.selectDemandDraftAccountByCurrency(scenario.data.demandDraftCurrency, scenario.data.demandDraftAccount);
    await ddPage.selectTransactionType(scenario.data.transactionType);
    await ddPage.enterPurchaserAccountId(scenario.data.purchaserAccount, scenario.data.purchaserAccountType);
    await ddPage.clickPurchaserGo();
    await page.waitForTimeout(3000);
    await captureEvidence(page, 'HDDMI add screen - after purchaser fetch');
    // The 'Fee Details' section renders on the first screen (anchored to keep its
    // fields distinct from the identically named Purchase Details fields).
    await ddPage.fillFeeDetails(data.feeDetails, data.transactionType);
    await captureEvidence(page, 'HDDMI add screen - after entering details');
    await ddPage.clickSubmit();
    await page.waitForTimeout(3000);

    await captureEvidence(page, 'DD details screen - before entering details');
    await ddPage.enterDemandDraftAmount(data.amount);
    await ddPage.enterPayee(data.payee);
    await ddPage.fillIssuanceDetails(data);
    await ddPage.fillBeneficiaryAddressDetails(data.beneficiaryAddress);
    await captureEvidence(page, 'DD details screen - after entering details');

    // Review the Fee Details sub-screen (shows Total Fee) before proceeding —
    // opens as a popup window or in-page; captured either way.
    await ddPage.viewFeeDetails('Issuance - Fee details');

    // Cash transaction type requires Capture Denominations before Submit.
    // Denomination/quantity pairs come from the worksheet as lists separated by
    // | , or ; (e.g. denominationValue '100|20' + denominationQuantity '10|4').
    const parseList = (v: any) => String(v ?? '').split(/[|;,]/).map((s) => s.trim()).filter(Boolean);
    const denominations = parseList(data.denominationValue).map((value, i) => ({
      value,
      quantity: parseList(data.denominationQuantity)[i] ?? '',
    }));
    if (denominations.length) {
      const totals = await ddPage.fillDenominationDetails(denominations);
      if (totals) {
        const entered = denominations.reduce((s, d) => s + (parseFloat(d.value) || 0) * (parseFloat(d.quantity) || 0), 0);
        const net = parseFloat(String(totals.netAmt || '').replace(/,/g, ''));
        const txn = parseFloat(String(totals.transactionAmt || '').replace(/,/g, ''));
        console.log(`Denominations entered total: ${entered}; Net Amt: ${totals.netAmt}; Transaction Amt: ${totals.transactionAmt}`);
        if (Number.isFinite(net)) {
          expect(Math.abs(net - entered), `Net Amt (${totals.netAmt}) must equal entered denominations total (${entered})`).toBeLessThan(0.01);
        }
        if (Number.isFinite(txn)) {
          expect(Math.abs(net - txn), `Net Amt (${totals.netAmt}) must equal Transaction Amt (${totals.transactionAmt})`).toBeLessThan(0.01);
        }
      }
    }

    await ddPage.clickSubmit();
    await page.waitForTimeout(3000);

    const transactionId = await ddPage.getTransactionId();
    const statusMessage = await ddPage.getStatusMessage();
    await captureEvidence(page, 'Issuance result', { transactionId, statusMessage });
    console.log(`=== DEMAND DRAFT TRANSACTION ID: ${transactionId} ===`);
    console.log(`=== DEMAND DRAFT STATUS: ${statusMessage} ===`);
    expect(transactionId, 'DD Transaction ID must be generated').toMatch(/[A-Z0-9]{2,}/i);
    expect(statusMessage, 'DD issuance must show a success message').toMatch(/(added|successfully|completed)/i);
    expect(statusMessage.toLowerCase()).not.toMatch(/fatal|core dump|internal server error|invalid field value|failed/);

    if (transactionId) {
      // Flat key: last issuance wins (single-instance flows / generic consumers).
      if (scenario.sharedKey) {
        updateSharedState((state: any) => { state[scenario.sharedKey] = transactionId; state.demandDraftIssueDate = today; });
      }
      // Per-instance key: lets downstream steps target this row's DD.
      saveDDInstanceResult(scenario.instance, {
        status: 'passed',
        accountId: transactionId,
        demandDraftId: transactionId,
        demandDraftIssueDate: today,
      });
    }

    await homePage.logout();
  });
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

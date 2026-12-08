import { test, expect } from '@playwright/test';
import { RetailLoanDisbursementPage } from '../../pages/CoreBanking/RetailLoanDisbursementPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import {
  getInstanceAccountId,
  getInstanceResult,
  getSuiteName,
  isDownstreamEligible,
  markInstanceSkipped,
  saveInstanceResult,
  updateInstanceStatus,
} from '../../helpers/sharedState';
import { getSelectedInstances } from '../../helpers/flowStepData';
import { tagInstance, instanceTitle } from '../../helpers/instance';

// Verifier user who authorises the retail-loan disbursement.
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;

const SUITE_NAME = getSuiteName('retailloan');

const selectedInstances = getSelectedInstances();
const selectedSet = selectedInstances ? new Set(selectedInstances) : null;

const VERIFICATION_ROWS = (RETAIL_LOAN_DATA || [])
  .map((entry: any, index: number) => {
    const data = entry.data ?? entry;
    const sheet = String(data.Sheet || '').trim().toLowerCase();
    if (sheet === 'related party' || sheet === 'relatedparty') return null;
    const instance = String(data.instance ?? entry.instance ?? index);
    if (selectedSet && !selectedSet.has(instance)) return null;
    return { ...entry, data, instance };
  })
  .filter((s) => s !== null) as any[];

function resolveVerificationAccountNumber(scenario: any): string | undefined {
  const STEP = scenario.data;
  const excelAccountId =
    STEP['A/c. ID'] ??
    STEP['A/c ID'] ??
    STEP['Account Id'] ??
    STEP['A/c.  ID'];
  if (excelAccountId && String(excelAccountId).trim() !== '') {
    return String(excelAccountId).trim();
  }
  return getInstanceAccountId(scenario.instance, SUITE_NAME);
}

test.describe.serial('Verify retail loan disbursements', () => {
  for (const scenario of VERIFICATION_ROWS) {
    test(`HLADISB - disbursement verification for retail loan ${instanceTitle(scenario.instance)}`, async ({ page }) => {
      test.setTimeout(300000);
      page.setDefaultTimeout(20000);

      tagInstance(scenario.instance, SUITE_NAME);

      if (!isDownstreamEligible(scenario.instance, SUITE_NAME)) {
        const upstreamResult = getInstanceResult(scenario.instance, SUITE_NAME);
        const skipReason = upstreamResult?.error || 'Upstream disbursement flow failed';
        markInstanceSkipped(scenario.instance, skipReason, SUITE_NAME);
        test.skip(true, skipReason);
      }

      const LOAN_ACCOUNT_NUMBER = resolveVerificationAccountNumber(scenario);
      if (!LOAN_ACCOUNT_NUMBER) {
        updateInstanceStatus(
          scenario.instance,
          'failed',
          `No loan account available for instance ${scenario.instance}`,
          SUITE_NAME
        );
        throw new Error(`loanAccountId must be available for instance ${scenario.instance}`);
      }
      console.log(`[DisbursementVerification] Using loan account: ${LOAN_ACCOUNT_NUMBER} instance: ${scenario.instance}`);

      const STEP = scenario.data;
      const upstreamResult = getInstanceResult(scenario.instance, SUITE_NAME);
      const transactionType = upstreamResult?.transactionType ?? STEP['Transaction Type'] ?? 'Transfer';

      const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
      const disbursementPage = new RetailLoanDisbursementPage(page);
      const menuOption = (STEP['menuOption'] as string) || 'HLADISB';
      const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
      await disbursementPage.selectCoreServer();
      await disbursementPage.ensureSolContext(SOL_ID, menuOption);

      try {
        const result = await disbursementPage.verifyDisbursement({
          loanAccountNumber: LOAN_ACCOUNT_NUMBER,
          transactionType,
        });

        console.log('====================================');
        console.log('Disbursement verification message:', result.message);

        if (result.message && !/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i.test(result.message)) {
          throw new Error(`Disbursement verification message indicates failure: ${result.message}`);
        }

        // When a status message is captured, it must indicate success.
        if (result.message) {
          expect(result.message).toMatch(/successful|verified|authorized/i);
        }

        console.log('====================================');

        saveInstanceResult(
          scenario.instance,
          { status: 'passed', accountId: LOAN_ACCOUNT_NUMBER },
          SUITE_NAME
        );
      } catch (err: any) {
        updateInstanceStatus(scenario.instance, 'failed', err?.message || String(err), SUITE_NAME);
        throw err;
      } finally {
        await homePage.logout().catch(() => {});
      }
    });
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

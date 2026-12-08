import { test, expect } from '@playwright/test';
import { RetailLoanDisbursementPage } from '../../pages/CoreBanking/RetailLoanDisbursementPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import {
  getInstanceAccountId,
  getSuiteName,
  saveInstanceResult,
  updateInstanceStatus,
} from '../../helpers/sharedState';
import { getSelectedInstances } from '../../helpers/flowStepData';
import { tagInstance, instanceTitle } from '../../helpers/instance';

// Maker user who performs the partial retail-loan disbursement.
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

const SUITE_NAME = getSuiteName('retailloan');

const selectedInstances = getSelectedInstances();
const selectedSet = selectedInstances ? new Set(selectedInstances) : null;

const PARTIAL_DISBURSEMENT_ROWS = (RETAIL_LOAN_DATA || [])
  .map((entry: any, index: number) => {
    const data = entry.data ?? entry;
    const sheet = String(data.Sheet || '').trim().toLowerCase();
    if (sheet === 'related party' || sheet === 'relatedparty') return null;
    const instance = String(data.instance ?? entry.instance ?? index);
    if (selectedSet && !selectedSet.has(instance)) return null;
    return { ...entry, data, instance };
  })
  .filter((s) => s !== null) as any[];

function resolvePartialLoanAccountNumber(scenario: any): string | undefined {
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

test.describe.serial('Partial disburse retail loan accounts', () => {
  for (const scenario of PARTIAL_DISBURSEMENT_ROWS) {
    test(`HLADISB - partial disbursement for retail loan ${instanceTitle(scenario.instance)}`, async ({ page }) => {
      test.setTimeout(300000);
      page.setDefaultTimeout(20000);

      const LOAN_ACCOUNT_NUMBER = resolvePartialLoanAccountNumber(scenario);
      if (!LOAN_ACCOUNT_NUMBER) {
        updateInstanceStatus(
          scenario.instance,
          'failed',
          `No loan account available for instance ${scenario.instance}`,
          SUITE_NAME
        );
        throw new Error(`loanAccountId must be available for instance ${scenario.instance}`);
      }
      console.log(`[PartialDisbursement] Using loan account: ${LOAN_ACCOUNT_NUMBER} instance: ${scenario.instance}`);

      tagInstance(scenario.instance, SUITE_NAME);

      const STEP = scenario.data;
      const DISBURSEMENT_AMOUNT = STEP['Disbursement Amount'] ? String(STEP['Disbursement Amount']) : undefined;

      const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
      const disbursementPage = new RetailLoanDisbursementPage(page);
      const menuOption = (STEP['menuOption'] as string) || 'HLADISB';
      const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
      await disbursementPage.selectCoreServer();
      await disbursementPage.ensureSolContext(SOL_ID, menuOption);

      try {
        const result = await disbursementPage.createDisbursement({
          loanAccountNumber: LOAN_ACCOUNT_NUMBER,
          transactionType: STEP['Transaction Type'],
          modeOfDisbursement: STEP['Mode Of Disbursement'],
          disbursementAmount: DISBURSEMENT_AMOUNT,
          partial: true,
        });

        console.log('====================================');
        console.log('Partial disbursement message:', result.message);
        if (result.message && !/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i.test(result.message)) {
          throw new Error('Expected a success message but got: ' + result.message);
        }
        console.log('====================================');

        // Hard assertion: partial disbursement must report a successful message.
        expect(
          result.message,
          `Expected successful partial disbursement message, but got: ${result.message ?? 'no message'}`,
        ).toMatch(/successful/i);

        // Strict assertion: the post-submit disbursed amount must match the Excel value.
        expect(result.actualAmount, 'Post-submit disbursement amount not captured').toBeTruthy();
        const expectedAmount = parseFloat(DISBURSEMENT_AMOUNT || '0');
        const actualAmount = parseFloat((result.actualAmount || '').replace(/,/g, ''));
        expect(
          actualAmount,
          `Expected disbursed amount ${expectedAmount}, got ${result.actualAmount}`,
        ).toBe(expectedAmount);

        saveInstanceResult(
          scenario.instance,
          {
            status: 'passed',
            accountId: LOAN_ACCOUNT_NUMBER,
            transactionType: STEP['Transaction Type'] ? String(STEP['Transaction Type']) : undefined,
            modeOfDisbursement: STEP['Mode Of Disbursement'] ? String(STEP['Mode Of Disbursement']) : undefined,
            partial: true,
          },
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
  expect(html).not.toMatch(/core dump|internal server error|could not get response from server/);
});

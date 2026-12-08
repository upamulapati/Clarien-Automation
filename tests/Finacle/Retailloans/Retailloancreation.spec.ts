import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import {
  getSuiteName,
  saveLoanAccount,
  saveInstanceResult,
  updateInstanceStatus,
  updateSharedState,
} from '../../helpers/sharedState';
import { tagInstance, instanceTitle } from '../../helpers/instance';
import { captureEvidence } from '../../helpers/evidence';

const { username: USERNAME, password: PASSWORD } = CREDENTIALS.credentials;
const SUITE_NAME = getSuiteName('retailloan');

const groups: { main: any; related: any[] }[] = [];
let activeGroup: { main: any; related: any[] } | null = null;

for (const entry of RETAIL_LOAN_DATA || []) {
  const row = entry.data ?? entry;
  const sheet = String(row.Sheet || '').trim().toLowerCase();
  if (sheet === 'related party') {
    if (activeGroup) {
      activeGroup.related.push(row);
    } else {
      console.warn('Related Party row before Main row, skipping:', row);
    }
    continue;
  }
  activeGroup = { main: { ...entry, data: row }, related: [] };
  groups.push(activeGroup);
}

const CREATION_ROWS = groups
  .filter((g) => {
    const main = g.main.data ?? g.main;
    return (
      String(main.enabled || '').toUpperCase() !== 'N' &&
      String(main.menuOption || '').toUpperCase() === 'HOAACLA' &&
      String(main.function || '').toLowerCase() === 'open'
    );
  })
  .map((g) => ({ ...g.main, relatedParties: g.related }));

function computedExpiry(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return `${String(d.getDate()).padStart(2, '0')}-${String(
    d.getMonth() + 1
  ).padStart(2, '0')}-${d.getFullYear()}`;
}

let homePage: HomePage;
let loanPage: AccountPage;

test.beforeEach(async ({ page }) => {
  test.setTimeout(600000);
  page.setDefaultTimeout(20000);
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  loanPage = new AccountPage(page);
});

test.describe.serial('Create retail loan accounts', () => {
  for (const scenario of CREATION_ROWS) {
    const STEP = (scenario as any).data ?? scenario;
    const instance = String((scenario as any).instance ?? STEP['instance'] ?? process.env.INSTANCE ?? '1');
    const scenarioName =
      (scenario as any).scenarioName ??
      ((scenario as any).sharedKey ? `legacy-${(scenario as any).sharedKey}` : `loan-${instance}`);

    test(`HOAACLA - create retail loan account ${instanceTitle(instance)} [${scenarioName}]`, async ({ page }) => {
      try {
        tagInstance(instance, SUITE_NAME);

        const CURRENCY = STEP['Currency'];
        const SOL_ID = STEP['Sol Id'];
        const rawCif = STEP['CIF Id'];
        const LOAN_SCHEME_CODE = STEP['Scheme Code'];
        const MENU_OPTION = (STEP['menuOption'] as string);

        if (!CURRENCY || !SOL_ID || !rawCif) {
          throw new Error(
            `Missing required header values for ${scenarioName}: Currency=${CURRENCY}, Sol Id=${SOL_ID}, CIF Id=${rawCif}`
          );
        }
        const CIF_ID = String(rawCif).padStart(10, '0');

        const expiryDate = STEP['Expiry Date'] || computedExpiry();
        const accountStatement = STEP['A/c Statement'];
        const LOAN_AMOUNT = STEP['Loan Amount'];
        const LOAN_PERIOD_MONTHS = STEP['Loan Period (Months)'];
        const OPERATIVE_ACCOUNT = STEP['Operative A/c Id'] || STEP['Operative A/c. ID'] || '';
        const NO_OF_INSTALMENTS = STEP['No. Of Instalments'];

        console.log(
          `Creating retail loan account [${scenarioName}] with scheme ${LOAN_SCHEME_CODE}...`
        );

        await loanPage.selectCoreServer();

        // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
        await loanPage.ensureSolContext(SOL_ID, MENU_OPTION);

        await loanPage.searchMenu(MENU_OPTION);
        await page.waitForTimeout(3000);
        await captureEvidence(page, 'Step 1-2: Loan screen opened', {
          currency: CURRENCY,
          solId: SOL_ID,
          cifCode: CIF_ID,
          schemeCode: LOAN_SCHEME_CODE,
        });

        await loanPage.openLoanHeader({
          ccy: CURRENCY,
          solId: SOL_ID,
          cifCode: CIF_ID,
          schemeCode: LOAN_SCHEME_CODE || undefined,
        });

        // General tab - A/c statement (mandatory if the field exists).
        await loanPage.visitLoanTab('General');
        if (accountStatement) {
          await loanPage.setFieldValueByLabel('A/c Statement', String(accountStatement)).catch(() => {});
        } else {
          await loanPage.setLoanAccountStatementNone().catch(() => {});
        }

        // Statement Frequency group (Type / Week / Day / Start Date / Holiday Status / Calendar Base).
        const statementFrequency = STEP['Statement Frequency'];
        const statementWeek = STEP['Statement Frequency Week'] || STEP['statementWeek'];
        const statementDay = STEP['Statement Frequency Day'] || STEP['statementDay'];
        const statementStartDate = STEP['Statement Frequency Start Date'] || STEP['statementStartDate'];
        const statementHolidayStatus = STEP['Statement Frequency Holiday Status'] || STEP['statementP'];
        const statementCalendarBase = STEP['Statement Frequency Calendar Base'] || STEP['statementG'];
        if (statementFrequency || statementWeek || statementDay || statementStartDate || statementHolidayStatus || statementCalendarBase) {
          await loanPage.fillStatementFrequencyGroup({
            frequency: statementFrequency ? String(statementFrequency) : '',
            week: statementWeek ? String(statementWeek) : '',
            day: statementDay ? String(statementDay) : '',
            startDate: statementStartDate ? String(statementStartDate) : '',
            holidayStatus: statementHolidayStatus ? String(statementHolidayStatus) : '',
            calendarBase: statementCalendarBase ? String(statementCalendarBase) : '',
          });
        }

        // Dispatch Mode on the General tab (e.g. N - No Dispatch).
        const dispatchMode = STEP['Dispatch Mode'];
        if (dispatchMode) {
          await loanPage.selectDispatchMode(String(dispatchMode)).catch(() => {});
        }

        // General details picked from Excel.
        if (STEP['A/c. Short Name']) await loanPage.setFieldValueByLabel('A/c. Short Name', String(STEP['A/c. Short Name'])).catch(() => {});
        if (STEP['A/c. Report Code']) await loanPage.setFieldValueByLabel('A/c. Report Code', String(STEP['A/c. Report Code'])).catch(() => {});
        if (STEP['Charge Level Code']) await loanPage.setFieldValueByLabel('Charge Level Code', String(STEP['Charge Level Code'])).catch(() => {});
        if (STEP['Mode of Operation'] != null) await loanPage.setFieldValueByLabel('Mode of Operation', String(STEP['Mode of Operation'])).catch(() => {});

        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 4: General details', {
          accountStatement: accountStatement || 'None',
          statementFrequency,
          dispatchMode,
          acShortName: STEP['A/c. Short Name'],
          acReportCode: STEP['A/c. Report Code'],
        });

        // Loan Details tab.
        await loanPage.visitLoanTab('Loan Details', 'lasch');
        await loanPage.fillLoanDetails({
          loanAmount: LOAN_AMOUNT ? String(LOAN_AMOUNT) : '',
          loanPeriodMonths: LOAN_PERIOD_MONTHS ? String(LOAN_PERIOD_MONTHS) : '',
          operativeAccountId: OPERATIVE_ACCOUNT ? String(OPERATIVE_ACCOUNT) : '',
        });
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 5: Loan details', {
          loanAmount: LOAN_AMOUNT,
          loanPeriodMonths: LOAN_PERIOD_MONTHS,
          operativeAccountId: OPERATIVE_ACCOUNT,
        });

        // A/C Interest tab.
        await loanPage.visitLoanTab('A/C Interest', 'laacctinterest');
        await loanPage.clickButtonByText('Validate').catch(() => {});

        // L/A Interest tab.
        await loanPage.visitLoanTab('LA Interest', 'laint');
        await loanPage.clickButtonByText('Validate').catch(() => {});

        // Payment Plan tab.
        await loanPage.visitLoanTab('Payment Plan', 'laparm');
        await loanPage.logVisibleFields('Payment Plan');
        if (NO_OF_INSTALMENTS) {
          await loanPage.setNumberOfInstalments(String(NO_OF_INSTALMENTS));
        }
        await loanPage.configureLoanHolidayPeriod().catch(() => {});
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 8: Payment plan', {
          noOfInstalments: NO_OF_INSTALMENTS,
        });

        // Payment Schedule tab.
        await loanPage.visitLoanTab('Payment Schedule', 'lamnt');
        await loanPage.generateAmortizationSchedule();
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 12: Payment schedule', {
          scheduleGenerated: true,
        });

        // Extra Payment Schedule tab.
        await loanPage.visitLoanTab('Extra Payment Schedule');
        await loanPage.fillExtraPaymentSchedule(STEP);
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 12b: Extra Payment Schedule', {
          installmentStartDate: STEP['Installment Start Date'],
          noOfInstallments: STEP['No. of Installments'],
          prepaymentAmt: STEP['Prepayment Amt.'] ?? STEP['Prepayment Amt'],
        });

        // MIS Codes tab.
        await loanPage.visitLoanTab('MIS Codes');
        await loanPage.expandMISFreeText();
        if (STEP['Sector Code']) {
          await loanPage.selectLookupFirstOption('Sector Code', String(STEP['Sector Code']));
        }
        if (STEP['Subsector Code']) {
          await loanPage.selectLookupFirstOption('Subsector Code', String(STEP['Subsector Code']));
        }
        if (STEP['Occupation Code']) {
          await loanPage.setFieldValueByLabel('Occupation Code', String(STEP['Occupation Code'])).catch(() => {});
        }
        await loanPage.fillDynamicFreeFields(STEP, 'MIS');
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 12c: MIS Codes', {
          sectorCode: STEP['Sector Code'],
          subsectorCode: STEP['Subsector Code'],
          occupationCode: STEP['Occupation Code'],
        });

        // Account Limits tab.
        await loanPage.visitLoanTab('Account Limits', 'acctlmt');
        await loanPage.fillLoanAccountLimits(expiryDate ? String(expiryDate) : '');
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 13: Account limits', { expiryDate });

        // Related Party tab.
        await loanPage.visitRelatedPartyTab();

        const addRelatedPartiesFlag = String(STEP['Add related parties'] || STEP['Add Related Parties'] || '').toLowerCase();
        const fromData = Array.isArray(STEP['relatedParties']) && STEP['relatedParties'].length > 0 ? STEP['relatedParties'] : [];
        const fromScenario = Array.isArray((scenario as any).relatedParties) && (scenario as any).relatedParties.length > 0 ? (scenario as any).relatedParties : [];
        const relatedParties = (fromScenario.length > 0 ? fromScenario : fromData) as any[];
        console.log(`[Related Party] flag=${addRelatedPartiesFlag}, count=${relatedParties.length}, STEP['Add related parties']=${STEP['Add related parties']}`);
        console.log(`[Related Party] rows=${JSON.stringify(relatedParties.map((r: any) => ({ relationType: r['relationType'], relationCode: r['Relation Code'], designationCode: r['Designation Code'], cif: r['relatedPartyCifId'] })))}`);
        const addRelatedParties = addRelatedPartiesFlag === 'y' || addRelatedPartiesFlag === 'yes' || relatedParties.length > 0;

        // Primary account holder designation.
        const primaryDesignationCode = STEP['Designation Code'];
        if (primaryDesignationCode) {
          await loanPage.setFieldValueByLabel('Designation Code', String(primaryDesignationCode)).catch(() => {});
        }

        if (addRelatedParties) {
          for (const rp of relatedParties) {
            const relationType = rp['relationType'];
            const relationCode = rp['Relation Code'];
            const designationCode = rp['Designation Code'];
            const relatedPartyCif = rp['relatedPartyCifId'];

            if (!relatedPartyCif) {
              console.warn('Related party row has no CIF, skipping:', rp);
              continue;
            }

            console.log(`Adding related party: ${relatedPartyCif} (${relationType} / ${relationCode})`);
            await loanPage.clickRelatedPartyAdd();
            await page.waitForTimeout(3000);

            if (relationType) await loanPage.selectRelationType(String(relationType)).catch(() => {});
            if (relationCode) await loanPage.selectRelationCode(String(relationCode)).catch(() => {});
            if (designationCode) await loanPage.setRelatedPartyDesignationCode(String(designationCode)).catch(() => {});

            const paddedCif = String(relatedPartyCif).padStart(10, '0');
            await loanPage.enterRelatedPartyCif(paddedCif).catch(() => {});

            // Fill any other Excel-driven fields on the related-party form (radio/checkbox fields, etc.).
            const rpFieldKeys = [
              'Interim Transaction Report (942) required',
              'Exclude from Combined Statement',
              'Print Statement',
              'Print Advice for Standing Instruction',
              'Print Deposit Notice',
              'Print Loan Notice',
              'Interest Certificate',
              'Interest Rate Change Advice',
            ];
            for (const label of rpFieldKeys) {
              const value = rp[label];
              if (value != null && String(value).trim() !== '') {
                await loanPage.setFieldValueByLabel(label, String(value)).catch(() => {});
              }
            }
          }
        }

        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 14: Related Party details', {
          relatedParties,
          addRelatedParties: addRelatedPartiesFlag,
        });

        // Fees tab.
        await loanPage.visitLoanTab('Fees', 'lachrg');
        await loanPage.clickButtonByText('Validate').catch(() => {});

        // Document tab.
        await loanPage.visitLoanTab('Document', 'documentdetails');
        if (STEP['Document Code']) await loanPage.setFieldValueByLabel('Document Code', String(STEP['Document Code'])).catch(() => {});
        if (STEP['Document Date'] || STEP['Due Date']) {
          await loanPage.setFieldValueByLabel('Document Date', String(STEP['Document Date'] || STEP['Due Date'])).catch(() => {});
        }
        if (STEP['Received Date']) await loanPage.setFieldValueByLabel('Received Date', String(STEP['Received Date'])).catch(() => {});
        const scanDetails = STEP['Scan Details'] ?? STEP['scanDetails'];
    if (scanDetails) await loanPage.selectOptionByLabel('Scan Details', String(scanDetails)).catch(() => {});
        await loanPage.fillDynamicFreeFields(STEP, 'Document');
        await loanPage.clickButtonByText('Validate').catch(() => {});
        await captureEvidence(page, 'Step 15: Document details', {
          documentCode: STEP['Document Code'],
          documentDate: STEP['Document Date'] || STEP['Due Date'],
          scanDetails: STEP['Scan Details'],
        });

        // Other Details tab (Submit button is usually here).
        await loanPage.visitLoanTab('Other Details', 'otherdetails');
        const esp = STEP['External System Pricing For'] ?? STEP['externalSystemPricingFor'] ?? STEP['External System Pricing'];
        if (esp != null && String(esp).trim() !== '') {
          const espToken = String(esp).split('-')[0].trim().toLowerCase();
          if (espToken === 'n' || espToken === 'none') {
            await loanPage.setCheckboxByLabel('External System Pricing', 'No').catch(() => {});
          } else {
            await loanPage.setCheckboxByLabel('External System Pricing', 'Yes').catch(() => {});
            await page.waitForTimeout(1000);
            let selected = await loanPage.selectOptionByLabel('External System Pricing For', espToken).catch(() => false);
            if (!selected) {
              selected = await loanPage.selectOptionByLabel('Ext. System Pricing For', espToken).catch(() => false);
            }
            if (!selected) {
              await loanPage.selectExternalSystemPricingFor(String(esp)).catch(() => {});
            }
            if (espToken === 'c') {
              if (STEP['relationshipPricingId']) await loanPage.setFieldValueByLabel('Relationship Pricing ID', String(STEP['relationshipPricingId'])).catch(() => {});
              if (STEP['pricingEffectiveDate']) await loanPage.setFieldValueByLabel('Pricing Effective Date', String(STEP['pricingEffectiveDate'])).catch(() => {});
              if (STEP['pricingReviewDate']) await loanPage.setFieldValueByLabel('Pricing Review Date', String(STEP['pricingReviewDate'])).catch(() => {});
            }
          }
        }

        const otherDetailsFields = [
          'Print Statement',
          'Print Advice for Standing Instruction',
          'Print Deposit Notice',
          'Print Loan Notice',
          'Interest Certificate',
          'Interest Rate Change Advice',
          'Round Off Indicator',
          'Round Off Amount',
          'Rate Code',
          'Master Account No.',
        ];
        for (const label of otherDetailsFields) {
          const value = STEP[label];
          if (value != null && String(value).trim() !== '') {
            await loanPage.setFieldValueByLabel(label, String(value)).catch(() => {});
          }
        }

        await loanPage.clickButtonByText('Validate').catch(() => {});

        console.log('Clicking Submit button...');
        await loanPage.submitForm();
        await loanPage.acceptWarningPopup();

        const loanAccountNumber = await loanPage.getGeneratedLoanAccountNumber();
        console.log('=== GENERATED LOAN ACCOUNT NUMBER:', loanAccountNumber, '===');
        expect(loanAccountNumber, 'Expected a generated loan account number').toBeTruthy();

        if (!loanAccountNumber) {
          const statusMessage = await loanPage.getStatusMessage();
          const tabError = await loanPage.getTabSpecificError(statusMessage);
          throw new Error(
            `Loan account not created. Status: ${statusMessage || 'n/a'}. ${tabError || ''}`
          );
        }

        await captureEvidence(page, 'Step 16: Loan account generated', {
          cifCode: CIF_ID,
          loanAccountNumber,
        });

        if (instance && loanAccountNumber) {
          saveInstanceResult(
            instance,
            { status: 'passed', accountId: loanAccountNumber, solId: SOL_ID },
            SUITE_NAME
          );
        }

        updateSharedState((state) => {
          state.loanCifId = CIF_ID;
          state.loanAccountId = loanAccountNumber;
          state.loanAccountNumber = loanAccountNumber;
        });
        saveLoanAccount(loanAccountNumber);

        console.log('Clicking Accept button...');
        await loanPage.clickAccept();
        await captureEvidence(page, 'Step 17: Loan created and accepted', {
          cifCode: CIF_ID,
          loanAccountNumber,
        });

        console.log('Logging out...');
        await homePage.logout();
      } catch (err: any) {
        if (instance) {
          updateInstanceStatus(instance, 'failed', err?.message || String(err), SUITE_NAME);
        }
        console.error(`Retail loan creation [${scenarioName}] failed:`, err);
        await captureEvidence(page, `Retail loan creation [${scenarioName}] failed`, {
          error: err.message,
        });
        throw err;
      }
    });
  }
});

test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

import { expect, Page, test } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';
import {
  getInstanceAccountId,
  getSuiteName,
  saveInstanceResult,
  updateInstanceStatus,
} from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';
import { instanceTitle, tagInstance } from '../../helpers/instance';

// Retail loan modification (HACMLA) is performed by the maker user (same maker
// who opened the loans in Retailloancreation.spec.ts).
const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;
const SUITE_NAME = getSuiteName('retailloan');

const MODIFICATION_ROWS = (RETAIL_LOAN_DATA || []).filter((scenario: any) => {
  const step = scenario.data ?? scenario;
  return (
    String(step.enabled ?? scenario.enabled ?? 'Y').toUpperCase() !== 'N' &&
    String(step.menuOption ?? scenario.menuOption ?? '').toUpperCase() === 'HACMLA' &&
    String(step.function ?? scenario.function ?? '').toLowerCase() === 'modify'
  );
});

let homePage: HomePage;
let loanPage: AccountPage;

function configuredValue(step: any, ...keys: string[]): string {
  for (const key of keys) {
    const value = step[key];
    if (value != null && String(value).trim() !== '') return String(value).trim();
  }
  return '';
}

function resolveLoanAccountId(step: any, instance: string): string {
  const accountId = configuredValue(
    step,
    'A/c. ID',
    'A/c ID'
  );
  if (accountId) return accountId;

  const sharedAccountId = getInstanceAccountId(instance, SUITE_NAME);
  if (sharedAccountId && String(sharedAccountId).trim()) {
    return String(sharedAccountId).trim();
  }

  throw new Error(
    `No retail loan account ID was supplied for instance ${instance}, and ` +
    `shared-state.json has no accountId at ${SUITE_NAME}.instances.${instance}`
  );
}

async function getRelatedPartyFieldValue(page: Page, labelText: string): Promise<string> {
  for (const frame of page.frames()) {
    const value = await frame.evaluate((label) => {
      const canonical = (text: string) => text.replace(/[^a-z0-9]/gi, '').toLowerCase();
      const expected = canonical(label);
      const labels = Array.from(document.querySelectorAll('*')).filter(element => canonical(element.textContent || '') === expected);
      for (const labelElement of labels) {
        const cell = labelElement.closest('td, th') || labelElement;
        const candidates = [cell.nextElementSibling, labelElement.nextElementSibling];
        for (const candidate of candidates) {
          if (!candidate) continue;
          const control = candidate.querySelector('input, textarea, select') as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
          if (control) {
            return control instanceof HTMLSelectElement
              ? control.selectedOptions[0]?.text.trim() || control.value.trim()
              : control.value.trim();
          }
          const text = (candidate.textContent || '').replace(/\s+/g, ' ').trim();
          if (text) return text;
        }
        const row = cell.closest('tr');
        const controls = Array.from(row?.querySelectorAll('input, textarea, select') || []) as Array<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>;
        const control = controls.find(element => element.type !== 'hidden');
        if (control) {
          return control instanceof HTMLSelectElement
            ? control.selectedOptions[0]?.text.trim() || control.value.trim()
            : control.value.trim();
        }
      }
      const bodyText = document.body.innerText.replace(/\r/g, '');
      const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const valueOnFollowingLine = bodyText.match(new RegExp(`${escapedLabel}\\s*\\n\\s*([^\\n]+)`, 'i'));
      return valueOnFollowingLine?.[1].trim() || null;
    }, labelText).catch(() => null);
    if (value !== null) return value;
  }
  throw new Error('Related Party field not found in any frame: ' + labelText);
}
async function selectRelatedPartyAddressType(
  page: Page,
  accountPage: AccountPage,
  addressType: string
): Promise<void> {
  const popup = await accountPage.clickLookupIconByLabel('Address Type');
  if (!popup) throw new Error('Address Type lookup did not open');

  await popup.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});
  let selected = false;
  const deadline = Date.now() + 10000;
  const escapedAddressType = addressType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  while (!selected && Date.now() < deadline) {
    for (const popupFrame of popup.frames()) {
      const option = popupFrame.getByText(new RegExp(`^\\s*${escapedAddressType}\\s*$`, 'i')).first();
      if (await option.isVisible().catch(() => false)) {
        await option.click({ timeout: 5000 });
        selected = true;
        break;
      }
    }
    if (!selected) await page.waitForTimeout(250);
  }
  if (!selected) throw new Error('Address Type was not found in the lookup: ' + addressType);
  await popup.waitForEvent('close', { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1000);
}

async function assertLoanDetailsTab(page: Page): Promise<void> {
  const frame = page.frame({ name: 'FINW' });
  if (!frame) throw new Error('FINW frame not found');
  const loanPeriod = frame.locator('#loanPerdMths, #loanPeriodMonths, #loanTermMonths, #tenureMonths').first();
  await expect(loanPeriod, 'Loan Details tab must display the loan-period field').toBeVisible();
}

function hasConfiguredFields(step: any, pattern: RegExp): boolean {
  return Object.entries(step || {}).some(
    ([key, value]) =>
      pattern.test(key) &&
      value != null &&
      String(value).trim() !== ''
  );
}

interface ModificationTab {
  label: string;
  idFallback: string;
  ranges?: Array<[string, string]>;
  extraFields?: string[];
}

// Existing retail_loans columns are grouped by their Finacle tab. Business
// users can populate any of these columns without changing the flow logic.
const MODIFICATION_TABS: ModificationTab[] = [
  {
    label: 'General',
    idFallback: 'generaldetails',
    ranges: [['A/c. Short Name', 'Local Calendar']],
    extraFields: [
      'A/c Statement',
      'Statement Frequency Week',
      'Statement Frequency Day',
      'Statement Frequency Holiday Status',
      'Statement Frequency Calendar Base',
    ],
  },
  {
    label: 'A/C Interest',
    idFallback: 'laacctinterest',
    ranges: [['Secured', 'Compounding Rest Indicator']],
  },
  {
    label: 'Loan Details',
    idFallback: 'lasch',
    ranges: [['Loan Type', 'Notice Period (No. of Installments/No. of months)']],
  },
  {
    label: 'LA Interest',
    idFallback: 'laint',
    ranges: [['Interest on Principal', 'Penal Interest Recognition Method']],
  },
  {
    label: 'Payment Plan',
    idFallback: 'laparm',
    ranges: [['Equated Installment', 'Cap.Over EMI']],
  },
  {
    label: 'Extra Payment Schedule',
    idFallback: 'extraPaymentSchedule',
    ranges: [
      [
        'Extra Payment Schedule Installment Start Date',
        'Extra Payment Schedule Prepayment Amt.',
      ],
    ],
  },
  {
    label: 'MIS Codes',
    idFallback: 'miscodes',
    ranges: [['Sector Code', 'MIS Free Text 2']],
  },
  {
    label: 'Account Limits',
    idFallback: 'acctlmt',
    ranges: [['Sanction Date', 'Limit Level Interest']],
    extraFields: ['Expiry Date'],
  },
  {
    label: 'Other Details',
    idFallback: 'otherdetails',
    ranges: [['Sanction Level', 'Pricing Review Date']],
    extraFields: [
      'Print Advice for Standing Instruction',
      'Print Deposit Notice',
      'Print Loan Notice',
      'Interest Certificate',
      'Interest Rate Change Advice',
      'Print Statement',
    ],
  },
  {
    label: 'Document',
    idFallback: 'documentdetails',
    ranges: [['Document Code', 'Document Free Text 2']],
    extraFields: ['Document Date'],
  },
  {
    label: 'Related Party',
    idFallback: 'relatedpartydetails',
    ranges: [['Add related parties', 'Statement Frequency Calendar Base']],
    extraFields: ['Add related parties', 'Add Related Parties', 'Address Type'],
  },
];

function fieldsInRange(step: any, start: string, end: string): string[] {
  const keys = Object.keys(step || {});
  const startIndex = keys.indexOf(start);
  const endIndex = keys.indexOf(end);
  if (startIndex < 0 || endIndex < startIndex) return [];
  return keys.slice(startIndex, endIndex + 1);
}

function configuredTabFields(
  step: any,
  tab: ModificationTab,
  handledFields: Set<string>
): Array<{ key: string; value: string }> {
  const keys = new Set<string>(tab.extraFields || []);
  for (const [start, end] of tab.ranges || []) {
    for (const key of fieldsInRange(step, start, end)) keys.add(key);
  }

  return [...keys]
    .filter((key) => !handledFields.has(key))
    .map((key) => ({ key, value: configuredValue(step, key) }))
    .filter(({ value }) => value !== '');
}

async function applyAdditionalTabFields(
  page: Page,
  accountPage: AccountPage,
  step: any,
  handledFields: Set<string>,
  includedTabs?: Set<string>
): Promise<void> {
  for (const tab of MODIFICATION_TABS) {
    if (includedTabs && !includedTabs.has(tab.label)) continue;
    const fields = configuredTabFields(step, tab, handledFields);
    if (
      tab.label === 'Related Party' &&
      fields.length === 0 &&
      Array.isArray(step.relatedParties) &&
      step.relatedParties.length > 0
    ) {
      fields.push({ key: 'Add related parties', value: 'Yes' });
    }
    if (fields.length === 0) continue;

    console.log(
      `Visiting ${tab.label} for configured fields: ${fields.map(({ key }) => key).join(', ')}`
    );
    await accountPage.visitLoanTab(tab.label, tab.idFallback);
    await captureEvidence(page, `${tab.label} - before additional modifications`);

    const speciallyApplied = new Set<string>();
    if (tab.label === 'General') {
      const valueFor = (...keys: string[]) =>
        fields.find(({ key }) => keys.includes(key))?.value || '';
      const dispatchMode = valueFor('Dispatch Mode');
      if (dispatchMode) {
        await accountPage.selectDispatchMode(dispatchMode);
        speciallyApplied.add('Dispatch Mode');
      }
      const statementKeys = [
        'Statement Frequency',
        'statementWeek',
        'Statement Frequency Week',
        'statementDay',
        'Statement Frequency Day',
        'statementP',
        'Statement Frequency Holiday Status',
        'statementG',
        'Statement Frequency Calendar Base',
      ];
      if (statementKeys.some((key) => fields.some((field) => field.key === key))) {
        const statementResult = await accountPage.fillStatementFrequencyGroup({
          frequency: valueFor('Statement Frequency'),
          week: valueFor('statementWeek', 'Statement Frequency Week'),
          day: valueFor('statementDay', 'Statement Frequency Day'),
          holidayStatus: valueFor('statementP', 'Statement Frequency Holiday Status'),
          calendarBase: valueFor('statementG', 'Statement Frequency Calendar Base'),
        });
        expect(
          statementResult,
          'Statement Frequency fields must be updated from Excel'
        ).not.toMatch(/label not found|row not found|error:/i);
        for (const expectedValue of [
          valueFor('Statement Frequency'),
          valueFor('statementWeek', 'Statement Frequency Week'),
          valueFor('statementDay', 'Statement Frequency Day'),
          valueFor('statementP', 'Statement Frequency Holiday Status'),
          valueFor('statementG', 'Statement Frequency Calendar Base'),
        ].filter(Boolean)) {
          expect(
            statementResult.toLowerCase(),
            `Statement Frequency must include Excel value "${expectedValue}"`
          ).toContain(expectedValue.toLowerCase());
        }
        statementKeys.forEach((key) => speciallyApplied.add(key));
      }

      const nextPrintDate = valueFor('Next Print Date');
      if (nextPrintDate) {
        const updated = await accountPage.setNextPrintDate(nextPrintDate);
        expect(updated, 'Next Print Date field must be updated from Excel').toBeTruthy();
        const actual = await accountPage.getFieldValueByLabel('Next Print Date');
        expect(
          actual?.value.replace(/[/.]/g, '-'),
          'Next Print Date must retain the Excel value'
        ).toBe(nextPrintDate.replace(/[/.]/g, '-'));
        speciallyApplied.add('Next Print Date');
      }
    }

    if (tab.label === 'Related Party') {
      const relatedParties = Array.isArray(step.relatedParties)
        ? step.relatedParties
        : [];
      const shouldAdd = /^(?:y|yes|true|1)$/i.test(
        configuredValue(step, 'Add related parties', 'Add Related Parties')
      );

      if (shouldAdd || relatedParties.length > 0) {
        expect(
          relatedParties.length,
          'Related Party continuation rows must identify the existing records to modify'
        ).toBeGreaterThan(0);

        for (const relatedParty of relatedParties) {
          const cifId = configuredValue(relatedParty, 'relatedPartyCifId');
          expect(
            cifId,
            'Existing Related Party CIF ID must be supplied'
          ).toBeTruthy();

          console.log(
            `Modifying existing related party CIF ${cifId} (${configuredValue(relatedParty, 'relationType')})`
          );
          const found = await accountPage.findRelatedPartyRecordByCif(cifId);
          expect(
            found,
            `Existing Related Party CIF ${cifId} must be present on the loan account`
          ).toBeTruthy();
          await captureEvidence(page, `Related Party ${cifId} - before modification`);

          const relationType = configuredValue(relatedParty, 'relationType');
          const relationCode = configuredValue(relatedParty, 'Relation Code');
          const designationCode = configuredValue(relatedParty, 'Designation Code');
          if (relationType) await accountPage.selectRelationType(relationType);
          if (relationCode) await accountPage.selectRelationCode(relationCode);
          if (designationCode) {
            await accountPage.setRelatedPartyDesignationCode(designationCode);
          }

          for (const relatedField of [
            'Print Advice for Standing Instruction',
            'Print Deposit Notice',
            'Print Loan Notice',
            'Interest Certificate',
            'Interest Rate Change Advice',
            'Interim Transaction Report (942) required',
            'Exclude from Combined Statement',
            'Print Statement',
          ]) {
            const value = configuredValue(relatedParty, relatedField);
            if (!value) continue;
            const updated =
              await accountPage.setCheckboxByLabel(relatedField, value) ||
              await accountPage.setRadioByLabel(relatedField, value);
            expect(
              updated,
              `Related Party.${relatedField} must be updated from Excel`
            ).toBeTruthy();
          }
          await captureEvidence(page, `Related Party ${cifId} - after modification`, {
            relationType,
            relationCode,
            designationCode,
            relatedPartyCifId: cifId,
          });
        }
      }

      [
        'Add related parties',
        'Add Related Parties',
        'Sheet',
        'relationType',
        'Relation Code',
        'Designation Code',
        'relatedPartyCifId',
      ].forEach(key => speciallyApplied.add(key));
    }

    if (tab.label === 'MIS Codes' && fields.some(({ key }) => /Free (?:Text|Code)/i.test(key))) {
      await accountPage.fillDynamicFreeFields(step, 'MIS');
    }

    for (const { key, value } of fields) {
      if (speciallyApplied.has(key)) continue;
      if (tab.label === 'MIS Codes' && /Free (?:Text|Code)/i.test(key)) continue;
      const isBooleanValue = /^(?:y|yes|n|no|true|false|0|1)$/i.test(value);
      const updated = isBooleanValue
        ? await accountPage.setCheckboxByLabel(key, value) ||
          await accountPage.setRadioByLabel(key, value)
        : await accountPage.setFieldValueByLabel(key, value);
      expect(updated, `${tab.label}.${key} must be updated from Excel`).toBeTruthy();
    }
    for (const { key } of fields) handledFields.add(key);

    await captureEvidence(page, `${tab.label} - after additional modifications`, {
      fields: Object.fromEntries(fields.map(({ key, value }) => [key, value])),
    });
  }
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(900000);
  page.setDefaultTimeout(20000);

  // Step 1: Login to finacle (maker user).
  ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  loanPage = new AccountPage(page);
});

test.describe.serial('Modify retail loan accounts', () => {
  for (const scenario of MODIFICATION_ROWS) {
    const STEP = scenario.data ?? scenario;
    const instance = String(scenario.instance ?? STEP.instance ?? process.env.INSTANCE ?? '').trim();

    test(`HACMLA - modify retail loan account ${instanceTitle(instance)}`, async ({ page }) => {
      tagInstance(instance, SUITE_NAME);
      const accountNumber = resolveLoanAccountId(STEP, instance);
      const scheme = configuredValue(STEP, 'Scheme Code', 'Scheme') || 'RetailLoan';

      try {
        await modifyLoanAccount(page, loanPage, STEP, scheme, accountNumber);
        saveInstanceResult(instance, { status: 'passed', accountId: accountNumber }, SUITE_NAME);
        console.log('Logging out...');
        await homePage.logout();
      } catch (error: any) {
        updateInstanceStatus(instance, 'failed', error?.message || String(error), SUITE_NAME);
        await captureEvidence(page, `Retail loan modification ${instanceTitle(instance)} failed`, {
          accountNumber,
          error: error?.message || String(error),
        });
        throw error;
      }
    });
  }
});

// Runs the HACMLA modification flow for a single loan A/c ID. Does NOT log out.
async function modifyLoanAccount(
  page: import('@playwright/test').Page,
  accountPage: AccountPage,
  STEP: any,
  scheme: string,
  loanAccountNumber: string,
): Promise<void> {
  console.log(`Modifying retail loan account (${scheme}): ${loanAccountNumber}`);

  // Step 1: Select "core server" from the solution drop down.
  console.log('Selecting Core Server...');
  await accountPage.selectCoreServer();

  // Step 2: Type menu option "HACMLA" in finacle.
  console.log('Searching for HACMLA...');
  const menuOption = (STEP['menuOption'] as string) || 'HACMLA';
  const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
  // HCCS pre-validation: ensure the Head SOL matches the expected SOL.
  await accountPage.ensureSolContext(SOL_ID, menuOption);
  await accountPage.searchMenu(menuOption);
  await page.waitForTimeout(3000);
  await captureEvidence(page, 'HACMLA modification criteria - before input', {
    instance: STEP.instance,
    accountNumber: loanAccountNumber,
  });

  // Step 3: Function - M - Modify
  console.log('Selecting Modify function...');
  await accountPage.selectFunction(String(STEP.function || 'Modify'));

  // Step 4: A/c Id - enter the account number to be modified, then Go.
  console.log('Entering loan account ID to modify...');
  await accountPage.enterHacmAccountId(loanAccountNumber);

  console.log('Clicking Go button...');
  await accountPage.clickGo();

  // A Warning & Exception popup may appear after Go; accept it to continue.
  await accountPage.acceptWarningPopup();

  // The modify screen loads the full loan via AJAX, which is slower than the
  // fresh creation form - give it time to render before touching tabs/fields.
  await page.waitForTimeout(5000);
  await captureEvidence(page, 'HACMLA modification record loaded', {
    accountNumber: loanAccountNumber,
  });

  const handledFields = new Set([
    'Loan Amount',
    'Loan Period (Months)',
    'New Loan Period (Months)',
    'Operative A/c Id',
    'Operative A/c. ID',
    'No. Of Instalments',
    'No. of Instalments',
    'Address Type',
  ]);
  for (const key of Object.keys(STEP)) {
    if (/^(?:Document\s+)?Free (?:Text|Code)\s+\d+$/i.test(key)) {
      handledFields.add(key);
    }
  }

  // Apply all General fields while the account initially has its General
  // context. This avoids revisiting General after a record-oriented tab such
  // as Document or Related Party changes Finacle's active sub-form.
  await applyAdditionalTabFields(
    page,
    accountPage,
    STEP,
    handledFields,
    new Set(['General'])
  );

  // Only non-empty values from the selected Excel instance are modified.
  const loanAmount = configuredValue(STEP, 'Loan Amount');
  const loanPeriodMonths = configuredValue(
    STEP,
    'Loan Period (Months)',
    'New Loan Period (Months)'
  );
  const operativeAccountId = configuredValue(
    STEP,
    'Operative A/c Id',
    'Operative A/c. ID'
  );
  const hasLoanDetails = !!(loanAmount || loanPeriodMonths || operativeAccountId);

  if (hasLoanDetails) {
    console.log('Visiting Loan details tab...');
    await accountPage.visitLoanTab('Loan Details', 'lasch');
    await captureEvidence(page, 'Loan details - before modification');

    if (loanAmount) {
      const updated = await accountPage.setTextByCandidates(
        ['loanAmt', 'sancLimAmt', 'santnAmt', 'loanLimitAmt', 'limitAmt'],
        loanAmount,
        'Loan amount'
      ) || await accountPage.setFieldValueByLabel('Loan Amount', loanAmount);
      expect(updated, 'Loan Amount field must be updated from Excel').toBeTruthy();
    }

    if (loanPeriodMonths) {
      await accountPage.setLoanPeriodMonths(loanPeriodMonths);
    }

    if (operativeAccountId) {
      const updated = await accountPage.setTextByCandidates(
        [
          'operacct', 'operativeAcctId', 'operAcctId', 'opAcctId', 'repayAcctId',
          'operativeAccountId', 'repaymentAccountId', 'loanRepayAccountId',
          'operatingAccountId', 'debitAccountId', 'repayAcId',
        ],
        operativeAccountId,
        'Operative a/c id'
      ) || await accountPage.setFieldValueByLabel('Operative A/c Id', operativeAccountId);
      expect(updated, 'Operative A/c Id field must be updated from Excel').toBeTruthy();
    }

    await captureEvidence(page, 'Loan details - after modification', {
      loanAmount,
      loanPeriodMonths,
      operativeAccountId,
    });
  }

  const noOfInstalments = configuredValue(STEP, 'No. Of Instalments', 'No. of Instalments');
  if (noOfInstalments) {
    console.log('Visiting Payment Plan tab...');
    await accountPage.visitLoanTab('Payment Plan', 'laparm');
    await captureEvidence(page, 'Payment Plan - before modification');
    await accountPage.setNumberOfInstalments(noOfInstalments);
    await captureEvidence(page, 'Payment Plan - after modification', { noOfInstalments });
  }

  const addressType = configuredValue(STEP, 'Address Type');
  if (addressType) {
    console.log('Visiting Related Party details tab...');
    await captureEvidence(page, 'Related Party - before opening');
    await accountPage.visitLoanTab('Related Party', 'relatedpartydetails');

    const phoneNumberBeforeAddressChange = await getRelatedPartyFieldValue(page, 'Phone No.');
    const emailIdBeforeAddressChange = await getRelatedPartyFieldValue(page, 'Email ID');
    await selectRelatedPartyAddressType(page, accountPage, addressType);
    await expect.poll(() => getRelatedPartyFieldValue(page, 'Phone No.')).toBe(phoneNumberBeforeAddressChange);
    await expect.poll(() => getRelatedPartyFieldValue(page, 'Email ID')).toBe(emailIdBeforeAddressChange);
    await captureEvidence(page, 'Related Party - after modification', { addressType });
  }

  const hasDocumentFields = hasConfiguredFields(
    STEP,
    /^(?:Document\s+)?Free (?:Text|Code)\s+\d+$/i
  );
  if (hasDocumentFields) {
    console.log('Visiting Document details tab...');
    await accountPage.visitLoanTab('Document', 'documentdetails');
    await captureEvidence(page, 'Document details - before modification');
    await accountPage.fillDynamicFreeFields(STEP, 'Document');
    await captureEvidence(page, 'Document details - after modification', {
      documentFreeText1: STEP['Document Free Text 1'],
      documentFreeText2: STEP['Document Free Text 2'],
    });
  }

  await applyAdditionalTabFields(page, accountPage, STEP, handledFields);

  // Step 12: Submit - the confirmation screen shows the modified A/c ID.
  console.log('Clicking Submit button...');
  await accountPage.submitForm();

  // If a Warning & Exception popup appears, click Accept/OK to continue.
  await accountPage.acceptWarningPopup();

  const modifiedAccountNumber = await accountPage.getGeneratedLoanAccountNumber();
  console.log(`=== MODIFIED LOAN ACCOUNT NUMBER (${scheme}):`, modifiedAccountNumber, '===');
  await captureEvidence(page, 'Retail loan modification result', {
    accountNumber: modifiedAccountNumber || loanAccountNumber,
  });

  // Click Accept to finalise the modification. This returns to the HACMLA
  // criteria screen, ready for the next account.
  console.log('Clicking Accept button...');
  await accountPage.clickAccept();

  console.log('Reopening HACMLA in Inquiry mode...');
  await accountPage.searchMenu(menuOption);
  await page.waitForTimeout(3000);
  await accountPage.selectFunction('Inquire');
  await accountPage.enterHacmAccountId(loanAccountNumber);
  await accountPage.clickGo();
  await accountPage.acceptWarningPopup();
  await page.waitForTimeout(5000);
  if (hasLoanDetails) {
    await accountPage.visitLoanTab('Loan Details', 'lasch');
    await assertLoanDetailsTab(page);
    await test.info().attach('loan-details-inquiry', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  }
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

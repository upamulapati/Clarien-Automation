import { Frame, Page } from '@playwright/test';
import {
  saveTopUpDepositAccount,
  saveTopUpDepositAccounts,
} from '../../helpers/sharedState';
import { TermDepositPage } from './TermDepositPage';

interface UiField {
  key: string;
  label: string;
  type:
    | 'text'
    | 'textarea'
    | 'date'
    | 'number'
    | 'percent'
    | 'currency'
    | 'dropdown'
    | 'radio'
    | 'checkbox';
  inputIndex?: number;
  skipGeneric?: boolean;
}

const GENERAL_TAB_FIELDS: UiField[] = [
  { key: 'accountName', label: 'A/c. Name', type: 'text' },
  { key: 'accountOpeningDate', label: 'A/c. Opening Date', type: 'date' },
  { key: 'accountShortName', label: 'A/c. Short Name', type: 'text' },
  { key: 'accountStatement', label: 'A/c. Statement', type: 'dropdown' },
  { key: 'accountReportCode', label: 'A/c. Report Code', type: 'text' },
  { key: 'feeLevelCode', label: 'Fee Level Code', type: 'dropdown' },
  { key: 'locationCode', label: 'Location Code', type: 'dropdown' },
  { key: 'customerRelationshipAccountManager', label: 'Customer Relationship A/c. Manager', type: 'text' },
  { key: 'accountManager', label: 'A/c. Manager', type: 'text' },
  { key: 'contactPhoneNo', label: 'Contact Phone No.', type: 'text' },
  { key: 'cashExceptionLimitDr', label: 'Cash Exception Limit (Dr.)', type: 'currency' },
  { key: 'clearingExceptionLimitDr', label: 'Clearing Exception Limit (Dr.)', type: 'currency' },
  { key: 'transferExceptionLimitDr', label: 'Transfer Exception Limit (Dr.)', type: 'currency' },
  { key: 'cashExceptionLimitCr', label: 'Cash Exception Limit (Cr.)', type: 'currency' },
  { key: 'clearingExceptionLimitCr', label: 'Clearing Exception Limit (Cr.)', type: 'currency' },
  { key: 'transferExceptionLimitCr', label: 'Transfer Exception Limit (Cr.)', type: 'currency' },
  { key: 'relativeStaffId', label: 'Relative Staff ID', type: 'text' },
  { key: 'preferentialCalendarBase', label: 'Preferential Calendar Base', type: 'dropdown' },
  { key: 'additionalCalendarBase', label: 'Additional Calendar Base', type: 'radio' },
  { key: 'accountInformationRelativeToStaff', label: 'A/c. Information Relative to Staff', type: 'radio' },
  { key: 'collectFees', label: 'Collect Fees', type: 'radio' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
  { key: 'preferredLanguageCode', label: 'Preferred Language Code', type: 'dropdown' },
];

const INTEREST_TAX_FIELDS: UiField[] = [
  { key: 'payInterest', label: 'Pay Interest', type: 'radio' },
  { key: 'accountPreferentialInterestCr', label: 'A/c. Preferential Interest (Cr.)', type: 'number' },
  { key: 'accountPegged', label: 'A/c. Pegged', type: 'radio' },
  { key: 'customerPreferentialInterestCr', label: 'Customer Preferential Interest (Cr.)', type: 'number' },
  { key: 'channelPrefInterestCr', label: 'Channel Pref. Interest (Cr.)', type: 'number' },
  { key: 'peggingReviewDate', label: 'Pegging Review Date', type: 'date' },
  { key: 'peggingFrequency', label: 'Pegging Frequency (MM/DD)', type: 'text' },
  { key: 'interestRateCode', label: 'Int. Rate Code', type: 'text' },
  { key: 'accruedContractedRateMin', label: 'Accrued/Contracted Rate', type: 'number', inputIndex: 0 },
  { key: 'accruedContractedRateMax', label: 'Accrued/Contracted Rate', type: 'number', inputIndex: 1 },
  { key: 'netInterestRate', label: 'Net Interest Rate', type: 'number' },
  { key: 'determineInterestRateBasedOn', label: 'Determine Interest Rate Based On', type: 'text' },
  { key: 'creditInterestPercentMin', label: 'Credit Interest Pmt. Min./Max.', type: 'number', inputIndex: 0, skipGeneric: true },
  { key: 'creditInterestPercentMax', label: 'Credit Interest Pmt. Min./Max.', type: 'number', inputIndex: 1, skipGeneric: true },
  { key: 'interestCreditAccountId', label: 'Interest Credit A/c. ID', type: 'text' },
  { key: 'treasuryRate', label: 'Treasury Rate', type: 'number' },
  { key: 'taxCategory', label: 'Tax Category', type: 'dropdown' },
  { key: 'withholdingTaxLevel', label: 'Withholding Tax Level', type: 'dropdown' },
  { key: 'withholdingTaxBorneBy', label: 'Withholding Tax Borne By', type: 'radio' },
  { key: 'withholdingTaxFloorLimit', label: 'Withholding Tax Floor Limit', type: 'currency' },
  { key: 'withholdingTaxPort', label: 'Withholding Tax Port', type: 'currency' },
  { key: 'taxDeductedAtSourceOperativeAccountId', label: 'Tax Deducted at Source Operative A/c. ID', type: 'text' },
];

const SCHEME_TAB_FIELDS: UiField[] = [
  { key: 'openingMode', label: 'Opening Mode', type: 'dropdown' },
  { key: 'valueDate', label: 'Value Date', type: 'date' },
  { key: 'instalmentBasis', label: 'Instalment Basis', type: 'dropdown' },
  { key: 'instalmentAmtAsPcntOfIda', label: 'Instalment Amt. as Pcnt. of IDA', type: 'percent' },
  { key: 'maturityDate', label: 'Maturity Date', type: 'date' },
  { key: 'breakDepositInMultiplesOf', label: 'Break Deposit in Multiples Of', type: 'currency' },
  { key: 'maturityValue', label: 'Maturity Value', type: 'currency' },
  { key: 'totalInterest', label: 'Total Interest', type: 'currency' },
  { key: 'penaltyChargeCode', label: 'Penalty Charge Code', type: 'dropdown' },
  { key: 'agentEmployeeType', label: 'Agent/Employee Code', type: 'radio' },
  { key: 'agentEmployeeCode', label: 'Agent/Employee Code', type: 'text' },
  { key: 'recoverInterestOnTaxDeducted', label: 'Recover Interest on Tax Deducted', type: 'radio' },
  { key: 'maxMissedContributionsAllowed', label: 'Max No. of Missed Contributions Allowed/Missed', type: 'number', inputIndex: 0 },
  { key: 'missedContributions', label: 'Max No. of Missed Contributions Allowed/Missed', type: 'number', inputIndex: 1 },
  { key: 'regularizeLienOnMaturity', label: 'Regularize Lien on Maturity', type: 'radio' },
  { key: 'printNomineeOnReceipt', label: 'Print Nominee on Receipt', type: 'radio' },
  { key: 'preferredNominationType', label: 'Preferred Nomination Type', type: 'radio' },
  { key: 'printReceipt', label: 'Print Receipt', type: 'radio' },
  { key: 'safeCustody', label: 'Safe Custody', type: 'radio' },
];

const RENEWAL_CLOSURE_FIELDS: UiField[] = [
  { key: 'autoClosure', label: 'Auto Closure', type: 'radio', skipGeneric: true },
  { key: 'closureForIrregularAc', label: "Closure for Irregular A/c's", type: 'radio' },
  { key: 'noOfRenewalAllowed', label: 'No. of Renewal Allowed/Renewals Done', type: 'number', inputIndex: 0 },
  { key: 'renewalsDone', label: 'No. of Renewal Allowed/Renewals Done', type: 'number', inputIndex: 1 },
  { key: 'autorenewalScheme', label: 'Autorenewal Scheme', type: 'text' },
  { key: 'autorenewalInterestTable', label: 'Autorenewal Interest Table', type: 'text' },
  { key: 'renewalOption', label: 'Renewal Option', type: 'dropdown' },
  { key: 'autorenewal', label: 'Autorenewal', type: 'radio', skipGeneric: true },
  { key: 'durationAutoClosureZeroBalanceMonths', label: 'Duration for Auto Closure if Zero Balance (MM/DD)', type: 'number', inputIndex: 0 },
  { key: 'durationAutoClosureZeroBalanceDays', label: 'Duration for Auto Closure if Zero Balance (MM/DD)', type: 'number', inputIndex: 1 },
  { key: 'renewalPeriodMonths', label: 'Renewal Period (MM/DD)', type: 'number', inputIndex: 0, skipGeneric: true },
  { key: 'renewalPeriodDays', label: 'Renewal Period (MM/DD)', type: 'number', inputIndex: 1, skipGeneric: true },
  { key: 'renewalInitialDepositAmt', label: 'Renewal Initial Deposit Amt.', type: 'currency' },
];

const TRANSACTION_FIELDS: UiField[] = [
  { key: 'tranCreationDuring', label: 'Tran. Creation During', type: 'radio' },
  { key: 'tranType', label: 'Tran. Type', type: 'radio' },
  { key: 'tranId', label: 'Tran. ID', type: 'text', inputIndex: 0 },
  { key: 'tranDate', label: 'Tran. ID', type: 'date', inputIndex: 1 },
  { key: 'forwardContractNo', label: 'Forward Contract No.', type: 'text' },
  { key: 'feeCcRateCode', label: 'Fee Cc. Rate Code/Rate', type: 'text', inputIndex: 0 },
  { key: 'feeCcRate', label: 'Fee Cc. Rate Code/Rate', type: 'number', inputIndex: 1 },
  { key: 'treasuryRefNo', label: 'Treasury Ref. No./Rate', type: 'text', inputIndex: 0 },
  { key: 'treasuryRate', label: 'Treasury Ref. No./Rate', type: 'number', inputIndex: 1 },
  { key: 'drAccountId', label: 'Dr. A/c. ID', type: 'text' },
  { key: 'paymentOption', label: 'Payment Option', type: 'radio' },
];

const RELATED_PARTY_FIELDS: UiField[] = [
  { key: 'designationCode', label: 'Designation Code', type: 'text' },
  { key: 'city', label: 'City', type: 'text' },
  { key: 'state', label: 'State', type: 'text' },
  { key: 'postalCode', label: 'Postal Code', type: 'text' },
  { key: 'country', label: 'Country', type: 'text' },
  { key: 'telephoneNoType', label: 'Telephone No. Type', type: 'text' },
  { key: 'telephoneNo', label: 'Telephone No.', type: 'text' },
  { key: 'telexNo', label: 'Telex No.', type: 'text' },
  { key: 'faxNo', label: 'Fax No.', type: 'text' },
  { key: 'emailIdType', label: 'E Mail ID Type', type: 'text' },
  { key: 'emailId', label: 'E Mail ID', type: 'text' },
  { key: 'printStatement', label: 'Print Statement', type: 'radio' },
  { key: 'printDepositAdvice', label: 'Print Deposit Advice', type: 'radio' },
  { key: 'intCertificate', label: 'Int. Certificate', type: 'radio' },
  { key: 'excludeFromCombinedStatement', label: 'Exclude from Combined Statement', type: 'radio' },
  { key: 'printAdviceForStandingOrder', label: 'Print Advice for Standing Order', type: 'radio' },
  { key: 'printLoanNotice', label: 'Print Loan Notice', type: 'radio' },
  { key: 'intRateChangeAdvice', label: 'Int. Rate Change Advice', type: 'radio' },
  { key: 'preferredLanguageCode', label: 'Preferred Language Code', type: 'text' },
  { key: 'markHolderForeignTaxReportable', label: 'Mark Holder Foreign Tax reportable', type: 'radio' },
  { key: 'record', label: 'Record', type: 'checkbox' },
];

const DOCUMENT_FIELDS: UiField[] = [
  { key: 'documentCode', label: 'Document Code', type: 'dropdown' },
  { key: 'receivedDate', label: 'Received Date', type: 'date' },
  { key: 'dueDate', label: 'Due Date', type: 'date' },
  { key: 'scanDetails', label: 'Scan Details', type: 'dropdown' },
  { key: 'freeText1', label: 'Free Text 1', type: 'text' },
  { key: 'freeText2', label: 'Free Text 2', type: 'text' },
  { key: 'freeText3', label: 'Free Text 3', type: 'text' },
];

const OTHERS_FIELDS: UiField[] = [
  { key: 'externalSystemPricingFor', label: 'External System Pricing For', type: 'dropdown' },
];

export class TopUpDepositPage extends TermDepositPage {
  constructor(page: Page) {
    super(page);
  }

  async createTopUpDepositsForAllSchemes(
    schemeCodes: string[],
    data: any
  ): Promise<Record<string, string>> {
    const generatedAccounts: Record<string, string> = {};
    for (const schemeCode of schemeCodes) {
      const acct = { ...data, schemeCode };
      try {
        const accountId = await this.createTopUpDeposit(schemeCode, acct);
        generatedAccounts[schemeCode] = accountId ?? 'NOT CAPTURED';
        if (accountId) {
          saveTopUpDepositAccount(schemeCode, accountId);
        }
      } catch (err) {
        console.log(`===== SCHEME ${schemeCode} FAILED =====`);
        console.log('Error:', err instanceof Error ? err.message : String(err));
        generatedAccounts[schemeCode] = 'FAILED';
        if (this.page.isClosed()) {
          console.log('Main page is closed — stopping remaining schemes.');
          break;
        }
        await this.page.waitForTimeout(5000).catch(() => {});
      }
    }

    saveTopUpDepositAccounts(generatedAccounts);
    this.printSummary(generatedAccounts);
    return generatedAccounts;
  }

  async createTopUpDeposit(schemeCode: string, data: any): Promise<string | null> {
    console.log(`\n===== Creating top-up deposit: ${schemeCode} =====`);
    await this.topUpCloseExtraPopups();
    await this.selectCoreServer();
    await this.searchMenu(data.screens?.create ?? data.menuOption ?? 'HOAACTU');
    await this.page.waitForTimeout(5000);

    await this.waitForHeaderInputs();
    const finwFrame = this.getFrame();

    // Fill header fields
    await finwFrame.locator('#cifId').fill(data.cifCode);
    await finwFrame.locator('#cifId').press('Tab');
    await this.page.waitForTimeout(2000);
    console.log(`CIF ID filled: ${data.cifCode}`);

    await this.topUpCloseExtraPopups();

    await finwFrame.locator('#schmCode, input[name="schmCode"]').first().fill(schemeCode);
    await finwFrame.locator('#schmCode, input[name="schmCode"]').first().press('Tab');
    await this.page.waitForTimeout(1000);
    console.log(`Scheme Code filled: ${schemeCode}`);

    await this.topUpClickGoButton(finwFrame);
    console.log('Clicked Go button');

    // General Details
    await this.topUpVisitTab(finwFrame, 'General Details');
    await this.topUpSetModeOfOperation(finwFrame, data.modeOfOperation);
    await this.fillGeneralTab(data);
    await this.setDispatchMode(finwFrame, data.dispatchMode);
    await this.setStatementFrequency(finwFrame, data);
    await this.capturePreActionEvidence('After filling General Details').catch(() => {});
    await this.topUpClickValidate(finwFrame);

    // Interest & Tax
    await this.topUpVisitTab(finwFrame, 'Interest & Tax');
    await this.fillInterestTaxTab(data);
    await this.capturePreActionEvidence('After filling Interest & Tax Details').catch(() => {});
    await this.topUpClickValidate(finwFrame);
    await this.keepAlive();

    // Scheme Details
    await this.topUpVisitTab(finwFrame, 'Scheme');
    await this.waitForFrameInput('#depAmt', 'Scheme tab');

    await this.fillSchemeTab(data);

    await this.fillField('#depAmt', this.normalizeFieldValue(data.initialDepositAmt, 'currency'));
    await this.fillField('#fixedInstallmentAmt', this.normalizeFieldValue(data.instalmentAmt, 'currency'));
    await this.fillField('#depPerdMths', this.normalizeFieldValue(data.depositPeriodMonths, 'number'), 500);
    await this.fillField('#depPerdDays', this.normalizeFieldValue(data.depositPeriodDays ?? '0', 'number'));
    await this.fillField('#repayAcct', this.normalizeFieldValue(data.repaymentAcctId, 'text'), 1000);
    await this.keepAlive();

    await this.topUpSetNominationNo(finwFrame);
    await this.capturePreActionEvidence('After filling Scheme Details').catch(() => {});
    await this.topUpClickValidate(finwFrame);

    // Flow and Renewal
    await this.topUpVisitTab(finwFrame, 'Flow');
    await this.topUpVisitTab(finwFrame, 'Renewal');
    await this.fillRenewalClosureTab(data);
    await this.capturePreActionEvidence('After filling Renewal Details').catch(() => {});
    await this.topUpClickValidate(finwFrame);

    // Document and Transaction
    await this.topUpVisitTab(finwFrame, 'Document');
    await this.fillDocumentTab(data);
    await this.capturePreActionEvidence('After filling Document Details').catch(() => {});

    await this.topUpVisitTab(finwFrame, 'Transaction');
    await this.fillTransactionTab(data);
    await this.capturePreActionEvidence('After filling Transaction Details').catch(() => {});
    await this.clickButtonByText('Calculate Fee').catch(() => {});
    await this.topUpClickGoButton(finwFrame);
    await this.capturePreActionEvidence('After Go button').catch(() => {});

    // Related Party and Submit
    await this.topUpVisitTab(finwFrame, 'Related Party');
    await this.fillRelatedPartyTab(data);
    await this.capturePreActionEvidence('After filling Related Party Details').catch(() => {});
    await this.capturePreActionEvidence('Before Submit').catch(() => {});
    await this.topUpClickSubmit(finwFrame);

    await this.page.waitForTimeout(4000).catch(() => {});
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000).catch(() => {});

    const knownValues = this.extractKnownAccountIds(data);
    const result = await this.scanForResult(knownValues);

    // Dismiss the creation confirmation so it cannot be re-scanned by the next instance.
    await this.clickAccept().catch(() => {});
    await this.clickOkButton().catch(() => {});
    await this.topUpCloseExtraPopups();
    await this.page.waitForTimeout(1000).catch(() => {});

    console.log('====================================');
    console.log(`SCHEME: ${schemeCode}`);
    console.log('GENERATED ACCOUNT ID:', result.accountId ?? 'NOT CAPTURED');
    console.log('CREATION STATUS:', result.status ?? 'No status captured');
    console.log('====================================');

    if (!this.page.isClosed()) {
      await this.page.locator('a:has-text("Menu")').first().click({ timeout: 5000 }).catch(() => {});
      await this.page.waitForTimeout(2000);
    }

    return result.accountId;
  }

  private getFrame(): Frame {
    const finwFrame = this.page.frame({ name: 'FINW' });
    if (!finwFrame) throw new Error('FINW frame not found');
    return finwFrame;
  }

  private async waitForHeaderInputs() {
    for (let i = 0; i < 20; i++) {
      const finwFrame = this.page.frame({ name: 'FINW' });
      if (finwFrame && !finwFrame.isDetached() && await finwFrame.locator('#cifId').count().catch(() => 0) > 0) {
        return;
      }
      await this.page.waitForTimeout(1000);
    }
    throw new Error('FINW #cifId never became ready');
  }

  private async waitForFrameInput(inputId: string, label: string): Promise<boolean> {
    for (let i = 0; i < 20; i++) {
      const finwFrame = this.page.frame({ name: 'FINW' });
      if (finwFrame && !finwFrame.isDetached() && await finwFrame.locator(inputId).count().catch(() => 0) > 0) {
        return true;
      }
      await this.page.waitForTimeout(1000);
    }
    console.log(`${label} not found — ${inputId} not present`);
    return false;
  }

  private async topUpCloseExtraPopups() {
    for (const p of this.page.context().pages()) {
      if (p !== this.page) await p.close().catch(() => {});
    }
  }

  private async topUpClickGoButton(finwFrame: Frame) {
    const btn = finwFrame.locator('button:has-text("Go"), input[value="Go" i], input[type="button"][value="Go" i]').first();
    if (await btn.count() > 0 && await btn.isVisible().catch(() => false)) {
      await btn.click();
    } else {
      await finwFrame.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('input, button'));
        const go = btns.find(b => (b as HTMLInputElement).value?.toLowerCase() === 'go');
        if (go) (go as HTMLElement).click();
      });
    }
    await this.page.waitForTimeout(4000);
  }

  private async topUpClickValidate(finwFrame: Frame) {
    const btn = finwFrame.locator(
      'input[type="button"][value="Validate" i], input[type="submit"][value="Validate" i], button:has-text("Validate")'
    ).first();
    if (await btn.count() > 0 && await btn.isVisible().catch(() => false)) {
      await btn.click();
    } else {
      await finwFrame.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('input, button'));
        const val = btns.find(b => (b as HTMLInputElement).value?.toLowerCase().includes('validate'));
        if (val) (val as HTMLElement).click();
      });
    }
    await this.page.waitForTimeout(2000);
    console.log('Clicked Validate');
  }

  private async topUpClickSubmit(finwFrame: Frame) {
    const btn = finwFrame.locator('#Submit, input[value="Submit" i], input[type="submit"][value="Submit" i], button:has-text("Submit")').first();
    if (await btn.count().catch(() => 0) > 0) {
      await btn.click().catch(() => {});
      console.log('Clicked Submit button');
    }
  }

  private async topUpVisitTab(finwFrame: Frame, label: string) {
    await this.capturePreActionEvidence(`Before tab: ${label}`).catch(() => {});
    const tab = finwFrame.locator(`a:has-text("${label}")`).first();
    if (await tab.count() > 0) {
      await tab.click();
      await this.page.waitForTimeout(2500);
      console.log(`Navigated to tab: ${label}`);
    } else {
      console.log(`Tab '${label}' not found — may already be active`);
    }
    await this.capturePreActionEvidence(`After tab: ${label}`).catch(() => {});
  }

  private async fillField(selector: string, value: string, waitMs = 800) {
    if (!value) return;
    const finwFrame = this.getFrame();
    const loc = finwFrame.locator(selector);
    try {
      if ((await loc.count()) === 0 || !(await loc.isVisible().catch(() => false))) {
        console.log(`fillField: element ${selector} not found or not visible, skipping`);
        return;
      }
      await loc.click({ clickCount: 3, timeout: 5000 });
      await loc.type(value);
      await loc.press('Tab');
      await this.page.waitForTimeout(waitMs);
    } catch (e) {
      console.log(`fillField: could not fill ${selector}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private getSectionData(data: any, sectionKey: string, fields: UiField[]): any {
    const section: any = {};
    const source = data?.[sectionKey] && typeof data[sectionKey] === 'object' ? { ...data[sectionKey] } : {};
    Object.assign(section, source);
    for (const field of fields) {
      if (
        (section[field.key] === undefined || section[field.key] === null || String(section[field.key]).trim() === '') &&
        data[field.key] !== undefined && data[field.key] !== null && String(data[field.key]).trim() !== ''
      ) {
        section[field.key] = data[field.key];
      }
    }
    return section;
  }

  private getGeneralData(data: any): any {
    return this.getSectionData(data, 'general', GENERAL_TAB_FIELDS);
  }

  private getInterestTaxData(data: any): any {
    return this.getSectionData(data, 'interestTax', INTEREST_TAX_FIELDS);
  }

  private normalizeFieldValue(raw: any, type: string): string {
    if (raw === undefined || raw === null) return '';
    if (type === 'currency') return this.normalizeCurrency(raw);
    if (type === 'number' || type === 'percent') return this.normalizeNumber(raw);
    if (type === 'date') return this.normalizeDate(raw);
    return String(raw).trim();
  }

  private normalizeNumber(raw: any): string {
    if (raw === undefined || raw === null) return '';
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) return '';
      return String(raw);
    }
    const s = String(raw).trim();
    if (!s || s === '-') return '';
    const numeric = s.replace(/[^0-9.-]/g, '');
    if (numeric === '' || numeric === '-') return '';
    const parsed = Number(numeric);
    if (!Number.isFinite(parsed)) return '';
    return numeric;
  }

  private normalizeCurrency(raw: any): string {
    if (raw === undefined || raw === null) return '';
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) return '';
      return raw.toFixed(2);
    }
    const s = String(raw).trim();
    if (!s || s === '-') return '';
    const numeric = s.replace(/[^0-9.-]/g, '');
    if (numeric === '' || numeric === '-') return '';
    const parsed = Number(numeric);
    if (!Number.isFinite(parsed)) return '';
    return parsed.toFixed(2);
  }

  private normalizeDate(raw: any): string {
    if (raw instanceof Date) return this.formatDate(raw);
    if (typeof raw === 'number') {
      const d = this.convertExcelSerialToDate(raw);
      return d ? this.formatDate(d) : String(raw);
    }
    const s = String(raw).trim();
    if (!s) return '';

    const ddMmYyyy = /^([0-9]{1,2})[-/.]([0-9]{1,2})[-/.]([0-9]{4})$/;
    const m1 = s.match(ddMmYyyy);
    if (m1) {
      return `${m1[1].padStart(2, '0')}-${m1[2].padStart(2, '0')}-${m1[3]}`;
    }

    const yyyyMmDd = /^([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})$/;
    const m2 = s.match(yyyyMmDd);
    if (m2) {
      return `${m2[3].padStart(2, '0')}-${m2[2].padStart(2, '0')}-${m2[1]}`;
    }

    const mmDdYyyy = /^([0-9]{1,2})\/([0-9]{1,2})\/([0-9]{4})$/;
    const m3 = s.match(mmDdYyyy);
    if (m3) {
      return `${m3[2].padStart(2, '0')}-${m3[1].padStart(2, '0')}-${m3[3]}`;
    }

    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return this.formatDate(parsed);
    return s;
  }

  private formatDate(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  }

  private convertExcelSerialToDate(serial: number): Date | null {
    if (serial > 1000000000) {
      return new Date(serial);
    }
    if (serial > 1) {
      return new Date(Math.round((serial - 25569) * 86400 * 1000));
    }
    return null;
  }

  private async fillSection(data: any, sectionKey: string, fields: UiField[], sectionLabel: string): Promise<void> {
    const section = this.getSectionData(data, sectionKey, fields);
    if (!section || Object.keys(section).length === 0) {
      console.log(`No ${sectionLabel} data provided; skipping field fill.`);
      return;
    }

    for (const field of fields) {
      if (field.skipGeneric) continue;

      const rawValue = section[field.key];
      if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') continue;

      const value = this.normalizeFieldValue(rawValue, field.type);
      if (!value || value === '-') continue;

      console.log(`Filling ${sectionLabel} field: ${field.label} (${field.key}) = ${value}`);
      let filled = false;
      if (field.type === 'dropdown') {
        filled = await this.selectOptionByLabel(field.label, value);
        if (!filled) {
          filled = await this.fillByLabel(field.label, value);
        }
      } else if (field.type === 'radio') {
        filled = await this.setRadioByLabel(field.label, value);
      } else if (field.type === 'checkbox') {
        filled = await this.setCheckboxByLabel(field.label, value);
      } else {
        filled = await this.fillByLabel(field.label, value, field.inputIndex);
      }

      if (!filled) {
        console.log(`Could not fill ${sectionLabel} field: ${field.label} (${field.key})`);
      }

      await this.page.waitForTimeout(200);
    }
  }

  private async fillGeneralTab(data: any): Promise<void> {
    await this.fillSection(data, 'general', GENERAL_TAB_FIELDS, 'General tab');
    await this.fillNameInPreferredLanguage(data);
  }

  private async fillNameInPreferredLanguage(data: any): Promise<void> {
    const general = this.getSectionData(data, 'general', GENERAL_TAB_FIELDS);
    let title = String(general.customerTitleCode ?? data.customerTitleCode ?? '').trim();
    let name = String(general.nameInPreferredLanguage ?? data.nameInPreferredLanguage ?? '').trim();

    // If the supplied name contains a title prefix and no separate title is given, split it.
    if (name && !title) {
      const titleMatch = name.match(/^(MR|MRS|MS|MISS|DR|PROF)\b\s*/i);
      if (titleMatch) {
        title = titleMatch[1].toUpperCase();
        name = name.substring(titleMatch[0].length).trim();
      }
    }

    // Remove a duplicate leading title when both fields are present.
    if (title && name.toUpperCase().startsWith((title + ' ').toUpperCase())) {
      name = name.substring(title.length + 1).trim();
    }

    const finwFrame = this.getFrame();
    const result = await finwFrame.evaluate(
      ({ titleVal, nameVal, labelText, hasName }: any) => {
        const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
        const labelNorm = normalize(labelText);
        const cells = Array.from(document.querySelectorAll('td, th'));
        const labelCell = cells.find((c) =>
          normalize((c as HTMLElement).textContent?.trim() || '').startsWith(labelNorm)
        ) as HTMLElement | undefined;
        if (!labelCell) return { ok: false, reason: 'label not found' };

        const row = labelCell.closest('tr');
        if (!row) return { ok: false, reason: 'no row' };

        const rect = labelCell.getBoundingClientRect();
        const inputs = Array.from(row.querySelectorAll('input, textarea')) as HTMLInputElement[];
        const visibleInputs = inputs.filter((el) => {
          if ((el as HTMLInputElement).type === 'hidden') return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left > rect.right;
        });

        if (visibleInputs.length < 2) {
          return { ok: false, reason: `only ${visibleInputs.length} visible inputs after label` };
        }

        const setVal = (el: HTMLInputElement, val: string) => {
          el.focus();
          el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.blur();
        };

        const titleOut = hasName ? titleVal : '';
        const nameOut = hasName ? nameVal : '';
        setVal(visibleInputs[0], titleOut);
        setVal(visibleInputs[1], nameOut);

        // Keep any hidden backend fields in sync.
        const hiddenInputs = Array.from(row.querySelectorAll('input[type="hidden"]')) as HTMLInputElement[];
        const titleHidden = hiddenInputs.find((el) => /natLangTitle/i.test(el.name + ' ' + el.id));
        const nameHidden = hiddenInputs.find((el) => /natLang(Desc|Name)/i.test(el.name + ' ' + el.id));
        if (titleHidden) setVal(titleHidden, titleOut);
        if (nameHidden) setVal(nameHidden, nameOut);

        return { ok: true, title: titleOut, name: nameOut };
      },
      { titleVal: title, nameVal: name, labelText: 'Name in Preferred Language', hasName: Boolean(name) }
    );
    console.log(`fillNameInPreferredLanguage result: ${JSON.stringify(result)}`);
  }

  private async fillCreditInterestPercent(data: any): Promise<void> {
    const interestTax = this.getSectionData(data, 'interestTax', INTEREST_TAX_FIELDS);
    const minVal = String(interestTax.creditInterestPercentMin ?? data.creditInterestPercentMin ?? '').trim();
    const maxVal = String(interestTax.creditInterestPercentMax ?? data.creditInterestPercentMax ?? '').trim();
    if (!minVal && !maxVal) return;

    const finwFrame = this.getFrame();
    const result = await finwFrame.evaluate(
      ({ min, max, labelText }: any) => {
        const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
        const labelNorm = normalize(labelText);
        const cells = Array.from(document.querySelectorAll('td, th'));
        const labelCell = cells.find((c) =>
          normalize((c as HTMLElement).textContent?.trim() || '').startsWith(labelNorm)
        ) as HTMLElement | undefined;
        if (!labelCell) return { ok: false, reason: 'label not found' };

        const row = labelCell.closest('tr');
        if (!row) return { ok: false, reason: 'no row' };

        const rect = labelCell.getBoundingClientRect();
        const inputs = Array.from(row.querySelectorAll('input, textarea')) as HTMLInputElement[];
        const visibleInputs = inputs.filter((el) => {
          if ((el as HTMLInputElement).type === 'hidden') return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left > rect.right;
        });

        if (visibleInputs.length < 2) {
          return { ok: false, reason: `only ${visibleInputs.length} visible inputs after label` };
        }

        const setVal = (el: HTMLInputElement, val: string) => {
          el.focus();
          el.value = val;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          el.blur();
        };

        if (min) setVal(visibleInputs[0], min);
        if (max) setVal(visibleInputs[1], max);

        // Keep hidden backend fields in sync where possible.
        const hiddenInputs = Array.from(row.querySelectorAll('input[type="hidden"]')) as HTMLInputElement[];
        if (hiddenInputs[0] && min) setVal(hiddenInputs[0], min);
        if (hiddenInputs[1] && max) setVal(hiddenInputs[1], max);

        return { ok: true };
      },
      { min: minVal, max: maxVal, labelText: 'Credit Interest Pmt. Min./Max.' }
    );
    console.log(`fillCreditInterestPercent result: ${JSON.stringify(result)}`);
    await this.page.waitForTimeout(200);
  }

  private async fillInterestTaxTab(data: any): Promise<void> {
    await this.fillSection(data, 'interestTax', INTEREST_TAX_FIELDS, 'Interest & Tax tab');
    await this.fillCreditInterestPercent(data);
  }

  private async fillSchemeTab(data: any): Promise<void> {
    return this.fillSection(data, 'scheme', SCHEME_TAB_FIELDS, 'Scheme tab');
  }

  private async fillRenewalClosureTab(data: any): Promise<void> {
    const section = this.getSectionData(data, 'renewalClosure', RENEWAL_CLOSURE_FIELDS);
    if (!section || Object.keys(section).length === 0) {
      console.log('No Renewal & Closure data provided; skipping field fill.');
      return;
    }

    const finwFrame = this.getFrame();

    // Set the Auto Closure / Auto Renewal toggles first; the renewal period
    // controls depend on them and Finacle will reset the period if these are
    // not correctly selected before the period is entered.
    await this.topUpSetAutoClosureNo(finwFrame);
    await this.topUpSetAutoRenewalUnlimited(finwFrame);

    await this.fillSection(data, 'renewalClosure', RENEWAL_CLOSURE_FIELDS, 'Renewal & Closure tab');

    const renewalPeriodMonths = String(section.renewalPeriodMonths ?? data.renewalPeriodMonths ?? '0').trim();
    const renewalPeriodDays = String(section.renewalPeriodDays ?? data.renewalPeriodDays ?? '0').trim();
    if (renewalPeriodMonths || renewalPeriodDays) {
      await this.fillRenewalPeriod(finwFrame, renewalPeriodMonths, renewalPeriodDays);
    }
  }

  private async fillRenewalPeriod(finwFrame: Frame, months: string, days: string): Promise<boolean> {
    try {
      const result = await finwFrame.evaluate(
        ({ m, d }: any) => {
          const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
          const labelNorm = normalize('Renewal Period (MM/DD)');
          const cells = Array.from(document.querySelectorAll('td, th'));
          const labelCell = cells.find((c) => {
            const t = normalize((c as HTMLElement).textContent?.trim() || '');
            return t.length > 0 && (t === labelNorm || t.startsWith(labelNorm));
          }) as HTMLElement | undefined;

          if (!labelCell) return { ok: false, reason: 'label not found' };

          const row = labelCell.closest('tr');
          if (!row) return { ok: false, reason: 'no row' };

          const labelRect = labelCell.getBoundingClientRect();
          const inputs = Array.from(row.querySelectorAll('input, textarea')) as HTMLInputElement[];
          const visibleInputs = inputs
            .filter((el) => {
              if ((el as HTMLInputElement).type === 'hidden' || el.disabled || el.readOnly) return false;
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && r.left > labelRect.right;
            })
            .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);

          if (visibleInputs.length < 2) {
            return { ok: false, reason: `only ${visibleInputs.length} visible inputs after label` };
          }

          const monthInput = visibleInputs[0];
          const dayInput = visibleInputs[1];

          const setInput = (input: HTMLInputElement, val: string) => {
            input.focus();
            input.value = val;
            input.setSelectionRange(val.length, val.length);
            input.dispatchEvent(new Event('focus', { bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keydown', { key: val, bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keypress', { key: val, bubbles: true }));
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new KeyboardEvent('keyup', { key: val, bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.blur();
          };

          setInput(monthInput, m);
          setInput(dayInput, d);

          // Keep Finacle hidden/backend fields in sync so the values are not reset.
          const syncHidden = (visible: HTMLInputElement, val: string) => {
            const hidden: HTMLInputElement[] = [];
            if (visible.id && visible.id.endsWith('_ui')) {
              const base = visible.id.replace(/_ui$/, '');
              const byId = document.querySelector(`input[type="hidden"][id="${base}"]`) as HTMLInputElement | null;
              const byName = document.querySelector(`input[type="hidden"][name="${base}"]`) as HTMLInputElement | null;
              if (byId) hidden.push(byId);
              if (byName) hidden.push(byName);
            }
            if (visible.name && visible.name.endsWith('_ui')) {
              const base = visible.name.replace(/_ui$/, '');
              const byId = document.querySelector(`input[type="hidden"][id="${base}"]`) as HTMLInputElement | null;
              const byName = document.querySelector(`input[type="hidden"][name="${base}"]`) as HTMLInputElement | null;
              if (byId) hidden.push(byId);
              if (byName) hidden.push(byName);
            }
            const isMonth = /mth|mnth|month/i.test(visible.id + ' ' + visible.name);
            const allHidden = Array.from(document.querySelectorAll('input[type="hidden"]')) as HTMLInputElement[];
            const related = allHidden.filter((h) => {
              const idname = (h.id + ' ' + h.name).toLowerCase();
              return /renew|renewal|renewprd|renewperiod|prd/.test(idname) &&
                (isMonth ? /mth|mnth|month/.test(idname) : /day|days/.test(idname));
            });
            for (const h of new Set([...hidden, ...related])) {
              h.value = val;
              h.dispatchEvent(new Event('input', { bubbles: true }));
              h.dispatchEvent(new Event('change', { bubbles: true }));
            }
          };

          syncHidden(monthInput, m);
          syncHidden(dayInput, d);

          return {
            ok: true,
            monthId: monthInput.id,
            monthName: monthInput.name,
            dayId: dayInput.id,
            dayName: dayInput.name,
          };
        },
        { m: months, d: days }
      );

      console.log(`fillRenewalPeriod result: ${JSON.stringify(result)}`);

      if (result.ok && result.monthId) {
        try {
          await finwFrame.locator(`[id="${result.monthId}"]`).first().fill(months, { force: true });
        } catch {}
      }
      if (result.ok && result.dayId) {
        try {
          await finwFrame.locator(`[id="${result.dayId}"]`).first().fill(days, { force: true });
        } catch {}
      }

      await this.page.waitForTimeout(200);
      return result.ok;
    } catch (e) {
      console.log(`fillRenewalPeriod error: ${e}`);
      return false;
    }
  }

  private async setRadioByNameAndValue(finwFrame: Frame, name: string, value: string): Promise<boolean> {
    const selector = `input[type="radio"][name="${name}"][value="${value}"]`;
    const loc = finwFrame.locator(selector).first();

    // Use a native Playwright click first so Finacle's own onchange/onclick
    // handlers fire and update its internal transaction state.
    try {
      if (await loc.count() > 0 && (await loc.isEnabled().catch(() => false))) {
        await loc.click({ timeout: 5000 });
        await this.page.waitForTimeout(300);
        const checked = await loc.evaluate((el) => (el as HTMLInputElement).checked).catch(() => false);
        if (checked) {
          console.log(`Set radio ${name} = ${value} (native click)`);
          return true;
        }
      }
    } catch (e) {
      // fall through to evaluate-based fallback
    }

    const result = await finwFrame.evaluate(
      ({ n, v }: { n: string; v: string }) => {
        const radios = Array.from(
          document.querySelectorAll(`input[type="radio"][name="${n}"]`)
        ) as HTMLInputElement[];
        const target = radios.find((r) => String(r.value).toUpperCase() === String(v).toUpperCase());
        if (!target) return { ok: false, reason: `no radio for ${n}=${v}` };

        // Try Finacle's own helper to sync the radio group.
        try {
          const setFn = (window as any).setRadioValue;
          if (typeof setFn === 'function') {
            const shortName = n.includes('.') ? n.split('.').pop()! : n;
            setFn(shortName, v);
          }
        } catch (_) {
          /* ignore */
        }

        target.checked = true;
        target.scrollIntoView({ block: 'nearest' });
        target.click();
        target.dispatchEvent(new Event('change', { bubbles: true }));
        target.dispatchEvent(new Event('click', { bubbles: true }));
        return { ok: true };
      },
      { n: name, v: value }
    ).catch((e) => ({ ok: false, reason: String(e) }));
    console.log(`Set radio ${name} = ${value}: ${JSON.stringify(result)}`);
    return (result as any).ok === true;
  }

  private async fillTransactionTab(data: any): Promise<void> {
    const finwFrame = this.getFrame();
    const tx = this.getSectionData(data, 'transaction', TRANSACTION_FIELDS);

    // The Transaction tab radios are rendered with multiple labels in a single
    // <td>, which breaks the generic label-based selector. Set them by their
    // Finacle radio group names and values directly.
    const creationDuring = this.normalizeFieldValue(tx.tranCreationDuring, 'text') || 'Opening';
    const creationValue = /^v/i.test(creationDuring) ? 'V' : 'O';
    await this.setRadioByNameAndValue(finwFrame, 'tutran.tranCreationFlag', creationValue);

    const tranType = this.normalizeFieldValue(tx.tranType, 'text') || 'Transfer';
    const typeValue = /^c/i.test(tranType) ? 'C' : 'T';
    await this.setRadioByNameAndValue(finwFrame, 'tutran.tranTypeFlag', typeValue);

    // Dr. A/c. ID is an autocomplete-style textbox: fill it and trigger the
    // validation handlers so Finacle resolves the account details.
    const drAccountId = this.normalizeFieldValue(tx.drAccountId, 'text') || '';
    if (drAccountId) {
      const drLocator = finwFrame.locator('#drAcctId').first();
      if (await drLocator.count() > 0 && (await drLocator.isEnabled().catch(() => false))) {
        await drLocator.fill(drAccountId);
        await drLocator.press('Tab');
        console.log(`Set Dr. A/c. ID (native UI): ${drAccountId}`);
      } else {
        await finwFrame.evaluate(({ acctId }) => {
          const input = document.querySelector('#drAcctId') as HTMLInputElement | null;
          if (!input) return false;
          input.value = acctId;
          input.dispatchEvent(new Event('focus', { bubbles: true }));
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.dispatchEvent(new Event('blur', { bubbles: true }));
          if (typeof (input as any).onchange === 'function') {
            (input as any).onchange(new Event('change'));
          }
          if (typeof (input as any).onblur === 'function') {
            (input as any).onblur(new Event('blur'));
          }
          return true;
        }, { acctId: drAccountId });
        console.log(`Set Dr. A/c. ID: ${drAccountId}`);
      }
      await this.page.waitForTimeout(1500);
    }

    // Transaction date is disabled after a Transfer selection; populate both the
    // visible date UI input and the hidden backend value.
    const tranDate = this.normalizeFieldValue(tx.tranDate, 'date') || '';
    if (tranDate) {
      const dateUiLocator = finwFrame.locator('#tranDate_ui').first();
      if (await dateUiLocator.count() > 0 && (await dateUiLocator.isEnabled().catch(() => false))) {
        await dateUiLocator.fill(tranDate);
        await dateUiLocator.press('Tab');
        console.log(`Set Tran. Date (native UI): ${tranDate}`);
      } else {
        await finwFrame.evaluate(({ dateVal }) => {
          const ui = document.querySelector('#tranDate_ui') as HTMLInputElement | null;
          if (ui) {
            ui.value = dateVal;
            ui.dispatchEvent(new Event('focus', { bubbles: true }));
            ui.dispatchEvent(new Event('input', { bubbles: true }));
            ui.dispatchEvent(new Event('change', { bubbles: true }));
            ui.dispatchEvent(new Event('blur', { bubbles: true }));
          }
          const hidden = document.querySelector('#tranDate') as HTMLInputElement | null;
          if (hidden) {
            hidden.value = dateVal;
            hidden.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return true;
        }, { dateVal: tranDate });
        console.log(`Set Tran. Date: ${tranDate}`);
      }
    }

    // Set the Payment Option after the debit account and date are populated.
    // Finacle's transaction UI can re-render these radios when dependent fields
    // change, so the selection is applied here and re-applied after the
    // remaining fields are filled.
    const paymentOption = this.normalizeFieldValue(tx.paymentOption, 'text') || 'Initial Deposit Amt. (IDA)';
    let paymentValue = 'I'; // Initial Deposit Amt. (IDA)
    if (/initial.*normal/i.test(paymentOption) || /id\s*&\s*ni/i.test(paymentOption)) {
      paymentValue = 'B';
    } else if (/normal.*installment/i.test(paymentOption) && !/initial/i.test(paymentOption)) {
      paymentValue = 'N';
    }
    const ensurePaymentOption = async () => {
      await this.setRadioByNameAndValue(finwFrame, 'tutran.pymntOption', paymentValue);
      await this.page.waitForTimeout(500);
    };
    await ensurePaymentOption();

    // Process remaining Transaction fields with the generic filler.
    const handled = new Set([
      'tranCreationDuring',
      'tranType',
      'paymentOption',
      'drAccountId',
      'tranDate',
    ]);
    const remainingFields = TRANSACTION_FIELDS.filter((f) => !handled.has(f.key));
    await this.fillSection(data, 'transaction', remainingFields, 'Transaction tab');

    // Re-apply the Payment Option in case the tab re-rendered while filling
    // the remaining Transaction fields.
    await ensurePaymentOption();
  }

  private async fillRelatedPartyTab(data: any): Promise<void> {
    return this.fillSection(data, 'relatedParty', RELATED_PARTY_FIELDS, 'Related Party tab');
  }

  private async fillDocumentTab(data: any): Promise<void> {
    return this.fillSection(data, 'document', DOCUMENT_FIELDS, 'Document tab');
  }

  private async fillOthersTab(data: any): Promise<void> {
    return this.fillSection(data, 'others', OTHERS_FIELDS, 'Others tab');
  }

  private async topUpSetModeOfOperation(finwFrame: Frame, value: string) {
    await finwFrame.evaluate(({ val }) => {
      const cells = Array.from(document.querySelectorAll('td'));
      const lbl = cells.find(c => (c.textContent?.trim() || '').startsWith('Mode of Operation'));
      if (!lbl) return;
      let sib = lbl.nextElementSibling;
      while (sib) {
        const inp = sib.querySelector('input[type="text"], input:not([type="hidden"])') as HTMLInputElement | null;
        if (inp && !inp.disabled) {
          inp.focus();
          inp.value = val;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
        sib = sib.nextElementSibling;
      }
    }, { val: value });
    await this.page.keyboard.press('Tab');
    await this.page.waitForTimeout(1000);
    console.log(`Mode of Operation set to: ${value}`);
  }

  private async setAccountStatement(finwFrame: Frame) {
    await finwFrame.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('td'));
      const lbl = cells.find(c => (c.textContent?.trim() || '').startsWith('A/c. Statement'));
      const sel = (lbl?.nextElementSibling?.querySelector('select') ?? document.querySelector('select[id*="acctStmt"], select[id*="acStmt"]')) as HTMLSelectElement | null;
      if (!sel) return;
      const opt = Array.from(sel.options).find(o => /statement/i.test(o.text) && !/no stmt/i.test(o.text));
      if (opt) {
        sel.value = opt.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    console.log('A/c Statement set to Statement');
  }

  private async setDispatchMode(finwFrame: Frame, value: string) {
    const result = await finwFrame.evaluate((val) => {
      const allSels = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
      const target = val.toLowerCase().replace(/\s+/g, ' ').trim();
      for (const sel of allSels) {
        const opt = Array.from(sel.options).find(o => o.text.toLowerCase().replace(/\s+/g, ' ').includes(target));
        if (opt) {
          sel.value = opt.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return `Selected "${opt.text}" in select id="${sel.id}"`;
        }
      }
      return `Dispatch Mode option not found for "${val}"`;
    }, value);
    console.log('Dispatch Mode result:', result);
  }

  private async setStatementFrequency(finwFrame: Frame, data: any) {
    await finwFrame.evaluate((opts) => {
      const cells = Array.from(document.querySelectorAll('td'));
      const lbl = cells.find(c => (c.textContent?.trim() || '') === 'Statement Frequency');
      if (!lbl) return;
      const row = lbl.closest('tr');
      if (!row) return;
      const sels = Array.from(row.querySelectorAll('select')) as HTMLSelectElement[];
      if (sels[0]) {
        const opt = Array.from(sels[0].options).find(o => o.text.toLowerCase().includes(opts.frequency.toLowerCase()));
        if (opt) { sels[0].value = opt.value; sels[0].dispatchEvent(new Event('change', { bubbles: true })); }
      }
      if (sels[1]) {
        const opt = Array.from(sels[1].options).find(o => o.text.toLowerCase().includes(opts.week.toLowerCase()));
        if (opt) { sels[1].value = opt.value; sels[1].dispatchEvent(new Event('change', { bubbles: true })); }
      }
      if (sels[2]) {
        const opt = Array.from(sels[2].options).find(o => new RegExp(opts.nextDay, 'i').test(o.text));
        if (opt) { sels[2].value = opt.value; sels[2].dispatchEvent(new Event('change', { bubbles: true })); }
      }
      const inp = row.querySelector('input[type="text"]') as HTMLInputElement | null;
      if (inp) { inp.value = opts.day; inp.dispatchEvent(new Event('change', { bubbles: true })); }
    }, { frequency: data.statementFrequency, week: data.statementWeek, nextDay: data.statementNextDay, day: data.statementDay });
    console.log('Statement Frequency set');
  }

  private async setCalendar(finwFrame: Frame, value: string) {
    await finwFrame.evaluate((val) => {
      const sels = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
      for (const sel of sels) {
        const opt = Array.from(sel.options).find(o => o.text.toLowerCase().includes(val.toLowerCase()));
        if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); break; }
      }
    }, value);
    await this.page.waitForTimeout(500);
    console.log(`Calendar set to: ${value}`);
  }

  private async setIntRateCode(finwFrame: Frame, value: string) {
    const locator = finwFrame.locator('td').filter({ hasText: /^Int\. Rate Code$/ }).first()
      .locator('xpath=following-sibling::td[1]//input[@type="text"]');
    if (await locator.count() > 0) {
      await locator.click({ clickCount: 3 });
      await locator.fill(value);
      await locator.press('Tab');
      console.log(`Int. Rate Code set to: ${value}`);
    } else {
      const inputId = await finwFrame.evaluate(() => {
        const cells = Array.from(document.querySelectorAll('td'));
        const lbl = cells.find(c => (c.textContent?.trim() || '') === 'Int. Rate Code');
        if (!lbl) return '';
        const inp = lbl.nextElementSibling?.querySelector('input[type="text"]') as HTMLInputElement | null;
        return inp?.id || inp?.name || '';
      });
      if (inputId) {
        const inp = finwFrame.locator(`#${inputId}, [name="${inputId}"]`).first();
        await inp.click({ clickCount: 3 });
        await inp.fill(value);
        await inp.press('Tab');
        console.log(`Int. Rate Code set via id: ${inputId}`);
      } else {
        console.log('Int. Rate Code input not found');
      }
    }
    await this.page.waitForTimeout(1500);
  }

  private async topUpSetNominationNo(finwFrame: Frame) {
    const result = await finwFrame.evaluate(() => {
      const radios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      const nomNo = radios.find(r => /nomin/i.test(r.name) && (r.value === 'N' || r.value === 'No' || r.value === 'false'));
      if (nomNo) {
        nomNo.click();
        nomNo.dispatchEvent(new Event('change', { bubbles: true }));
        return `Nomination No clicked: id=${nomNo.id}`;
      }
      const tds = Array.from(document.querySelectorAll('td'));
      const nomTd = tds.find(td => td.textContent?.trim() === 'Nomination');
      if (!nomTd) return 'Nomination td not found';
      const row = nomTd.closest('tr');
      const rowRadios = Array.from(row?.querySelectorAll('input[type="radio"]') || []) as HTMLInputElement[];
      if (rowRadios.length < 2) return `row has only ${rowRadios.length} radios`;
      const noR = rowRadios.find(r => r.value === 'N' || r.value === 'No') ?? rowRadios[1];
      noR.click();
      noR.dispatchEvent(new Event('change', { bubbles: true }));
      return `Nomination No fallback clicked: id=${noR.id}`;
    });
    console.log('Nomination result:', result);
    await this.page.waitForTimeout(300);
  }

  private async topUpSetAutoClosureNo(finwFrame: Frame) {
    await finwFrame.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('td, th'));
      const label = cells.find(c => (c.textContent?.trim() || '').startsWith('Auto Closure'));
      if (!label) return;
      const radios = Array.from(label.nextElementSibling?.querySelectorAll('input[type="radio"]') || []) as HTMLInputElement[];
      const noRadio = radios.find(r => r.value === 'N' || r.value === 'No') || radios[1];
      if (noRadio) {
        noRadio.checked = true;
        noRadio.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        noRadio.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    console.log('Auto Closure set to No');
  }

  private async topUpSetAutoRenewalUnlimited(finwFrame: Frame) {
    await finwFrame.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('td, th'));
      const label = cells.find(c => (c.textContent?.trim() || '').startsWith('Auto Renewal'));
      if (!label) return;
      const nextCell = label.nextElementSibling;
      const sel = nextCell?.querySelector('select') as HTMLSelectElement | null;
      if (sel) {
        const opt = Array.from(sel.options).find(o => /unlimited/i.test(o.text));
        if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return; }
      }
      const radios = Array.from(nextCell?.querySelectorAll('input[type="radio"]') || []) as HTMLInputElement[];
      const unlimitedRadio = radios.find(r => /unlimited/i.test(r.value) || r.value === 'U');
      if (unlimitedRadio) {
        unlimitedRadio.checked = true;
        unlimitedRadio.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        unlimitedRadio.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    console.log('Auto Renewal set to Unlimited');
  }

  private extractKnownAccountIds(data: any): Set<string> {
    const known = new Set<string>();
    const walk = (obj: any) => {
      if (obj === null || obj === undefined) return;
      const t = typeof obj;
      if (t === 'string' || t === 'number' || t === 'boolean') {
        known.add(String(obj).trim());
        return;
      }
      if (Array.isArray(obj)) {
        for (const item of obj) walk(item);
      } else if (t === 'object') {
        for (const v of Object.values(obj)) walk(v);
      }
    };
    walk(data);
    return known;
  }

  private async scanForResult(
    excludeValues?: Set<string>,
    maxWaitMs = 15000,
    intervalMs = 1500
  ): Promise<{ accountId: string | null; status: string | null }> {
    let accountId: string | null = null;
    let status: string | null = null;
    const deadline = Date.now() + maxWaitMs;

    const normalize = (s: string) => (s ?? '').replace(/[\s\xa0]+/g, ' ').trim();
    const excludeArray = [...(excludeValues ?? new Set<string>())];

    while (Date.now() < deadline) {
      // Newest pages first: the confirmation popup for this creation is usually the
      // most recently opened page, so it should take precedence over stale popups.
      const pages = [...this.page.context().pages()].reverse();
      for (const p of pages) {
        if (p.isClosed()) continue;
        for (const frame of p.frames()) {
          const result = await frame.evaluate(
            (args: { exclude: string[] }) => {
              const normalize = (s: string) => (s ?? '').replace(/[\s\xa0]+/g, ' ').trim();
              const body = normalize(document.body?.innerText ?? '');

              const labelPatterns = [
                /New\s*A\/c\.?\s*ID[:\s]+(\d{8,20})/i,
                /A\/c\.?\s*ID[:\s]+(\d{8,20})/i,
                /A\/c\.?\s*No\.?[:\s]+(\d{8,20})/i,
                /Account\s*(?:No|Number|ID)\.?[:\s]+(\d{8,20})/i,
                /(?:New\s*)?Account\s*Id[:\s]+(\d{8,20})/i,
                /Generated\s*(?:A\/c|Account)[:\s]+(\d{8,20})/i,
                /A\/c\.?\s*Number[:\s]+(\d{8,20})/i,
                /Foracid[:\s]+([A-Z]{2,}\d{3,}|\d{8,20})/i,
                /New\s+A\/c\.?\s*Foracid[:\s]+([A-Z]{2,}\d{3,}|\d{8,20})/i,
                /New\s+Account\s*Foracid[:\s]+([A-Z]{2,}\d{3,}|\d{8,20})/i,
              ];

              for (const pattern of labelPatterns) {
                const m = body.match(pattern);
                if (m) return { accountId: m[1].trim(), status: null };
              }

              const known = new Set(args.exclude || []);

              const isGeneratedAccountField = (id: string) => {
                const norm = id.toLowerCase().replace(/[^a-z0-9]/g, '');
                const generated = [
                  'foracid', 'newforacid', 'newacid', 'acid',
                  'accountid', 'acctid', 'newaccountid',
                  'accountno', 'acctnum', 'newaccountno',
                ];
                const excluded = [
                  'credit', 'repay', 'repayment', 'operative', 'operation',
                  'interest', 'intcr', 'intcracct', 'tax', 'tds',
                  'withhold', 'withholding', 'source', 'install', 'installment',
                  'maturity', 'penalty', 'fee', 'charge', 'deposit', 'principal',
                  'expense', 'income', 'disburse', 'payout', 'payer', 'payee',
                  'branch', 'bank', 'sol', 'country', 'currency', 'phone', 'mobile',
                  'email', 'postal', 'zip', 'city', 'state', 'fax', 'telex',
                  'cif', 'customer', 'title', 'name',
                ];
                const hasGenerated = generated.some((k) => norm.includes(k));
                const hasExcluded = excluded.some((k) => norm.includes(k));
                return hasGenerated && !hasExcluded;
              };

              const elements = Array.from(document.querySelectorAll('input, textarea, span, td, div, label, font')) as HTMLElement[];
              for (const el of elements) {
                const rawValue = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.textContent ?? '';
                const value = normalize(rawValue);
                const id = (el.id?.toLowerCase() ?? '') + ' ' + (el.getAttribute('name')?.toLowerCase() ?? '');
                if (
                  isGeneratedAccountField(id) &&
                  /^\d{8,20}$/.test(value) &&
                  !known.has(value)
                ) {
                  return { accountId: value, status: null };
                }
              }

              const allNumbers = body.match(/\b\d{8,20}\b/g) ?? [];
              const likelyCandidates = allNumbers.filter(
                (n) => n.length >= 9 && !/^0/.test(n) && !known.has(n)
              );
              const preferred = likelyCandidates[0] ?? null;

              const msgSelectors = [
                '#pageMsg', '#statusMsg', 'tr.alert td', 'td.alert',
                'td.successtext', 'td.errortext', '.successtext', '.errortext',
                'font[color="green"]', 'font[color="red"]', 'font[color="#006600"]',
                'span[id*="msg" i]', 'div[id*="msg" i]',
              ];
              let msg: string | null = null;
              for (const sel of msgSelectors) {
                const el = document.querySelector(sel);
                const t = el?.textContent?.replace(/\s+/g, ' ').trim();
                if (t && t.length > 3) { msg = t; break; }
              }
              if (!msg) {
                const match = body.match(/([^\n.]*(?:successfully|opened successfully|authoris|verified|error|failed)[^\n]*)/i);
                if (match) msg = match[1].replace(/\s+/g, ' ').trim();
              }

              return { accountId: preferred, status: msg };
            },
            { exclude: excludeArray }
          ).catch(() => ({ accountId: null as string | null, status: null as string | null }));
          if (result.accountId && !accountId) accountId = result.accountId;
          if (result.status && !status) status = result.status;
          if (accountId) return { accountId, status };
        }
      }
      await this.page.waitForTimeout(intervalMs).catch(() => {});
    }

    return { accountId, status };
  }

  private async keepAlive() {
    await this.page.evaluate(() =>
      fetch(window.location.href, { method: 'HEAD', credentials: 'include' }).catch(() => {})
    ).catch(() => {});
  }

  private printSummary(accounts: Record<string, string>) {
    console.log('');
    console.log('╔══════════════════════════════════════════════════╗');
    console.log('║       TOP-UP DEPOSIT — GENERATED ACCOUNT IDs      ║');
    console.log('╠══════════════════════════════════════════════════╣');
    for (const [scheme, acId] of Object.entries(accounts)) {
      console.log(`║  Scheme: ${scheme.padEnd(8)}  A/c ID: ${acId.padEnd(15)} ║`);
    }
    console.log('╚══════════════════════════════════════════════════╝');
    console.log('');
  }

  public async servicePackFlowEndDateValidation(schemeCode: string, data: any): Promise<{ flowEndDateModified: boolean; message: string; screenshot: Buffer }> {
    console.log(`\n===== Service Pack Flow End Date validation: ${schemeCode} =====`);
    await this.selectCoreServer();
    await this.searchMenu(data.screens?.create ?? data.menuOption ?? 'HOAACTU');
    await this.page.waitForTimeout(5000);

    await this.waitForHeaderInputs();
    const finwFrame = this.getFrame();

    await finwFrame.locator('#cifId').fill(data.cifCode);
    await finwFrame.locator('#cifId').press('Tab');
    await this.page.waitForTimeout(2000);
    await this.topUpCloseExtraPopups();

    await finwFrame.locator('#schmCode, input[name="schmCode"]').first().fill(schemeCode);
    await finwFrame.locator('#schmCode, input[name="schmCode"]').first().press('Tab');
    await this.page.waitForTimeout(1000);
    await this.topUpClickGoButton(finwFrame);

    // General Details
    await this.topUpVisitTab(finwFrame, 'General Details');
    await this.topUpSetModeOfOperation(finwFrame, data.modeOfOperation);
    await this.fillGeneralTab(data);
    await this.setDispatchMode(finwFrame, data.dispatchMode);
    await this.setStatementFrequency(finwFrame, data);
    await this.capturePreActionEvidence('After filling General Details').catch(() => {});
    await this.topUpClickValidate(finwFrame);

    // Scheme Details
    await this.topUpVisitTab(finwFrame, 'Scheme');
    await this.waitForFrameInput('#depAmt', 'Scheme tab');

    await this.fillField('#depAmt', data.initialDepositAmt);
    await this.fillField('#fixedInstallmentAmt', data.instalmentAmt);
    await this.fillField('#depPerdMths', data.depositPeriodMonths, 500);
    await this.fillField('#depPerdDays', '0');
    await this.fillField('#repayAcct', data.repaymentAcctId, 1000);
    await this.keepAlive();
    await this.topUpSetNominationNo(finwFrame);
    await this.topUpClickValidate(finwFrame);
    await this.page.waitForTimeout(2000);

    const maturityDate = await finwFrame.evaluate(() => {
      const text = document.body?.innerText || '';
      const match = text.match(/Maturity Date[\s:]*([\d\-/.]+)/i);
      return match ? match[1].trim() : '';
    });
    console.log(`Maturity Date from Scheme tab: ${maturityDate}`);

    // Flow Details - capture NI/INSTALLMENT INFLOW end date and compare with maturity
    await this.topUpVisitTab(finwFrame, 'Flow');
    await this.page.waitForTimeout(2000);

    const niEndDate = await finwFrame.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr, div[role="row"]'));
      const niRow = rows.find(row => {
        const text = (row.textContent?.trim() || '').toUpperCase();
        return text.includes('INSTALLMENT INFLOW') || (text.includes('NI') && text.includes('INFLOW'));
      });
      if (!niRow) return '';
      const dates = Array.from(((niRow as HTMLElement).innerText || '').matchAll(/(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/g)).map((m: RegExpMatchArray) => m[1]);
      return dates.length > 0 ? dates[dates.length - 1] : '';
    });
    console.log(`NI / INSTALLMENT INFLOW End Date from Flow tab: ${niEndDate}`);

    const normalizeDate = (d: string) => d.replace(/[^0-9]/g, '');
    const flowEndDateModified = !!maturityDate && !!niEndDate && normalizeDate(niEndDate) === normalizeDate(maturityDate);
    const message = flowEndDateModified ? 'Flow end date was modified' : 'Flow end date was not modified';
    console.log(message);

    const screenshot = await this.page.screenshot({ fullPage: true });

    return { flowEndDateModified, message, screenshot };
  }

  public async renewTopUpDeposit(screenCode: string, accountId: string, renewalDetails?: { renewalPeriodMonths: string; renewalPeriodDays: string; printRenewalConfirmation: string }): Promise<string | null> {
    console.log(`\n===== Renewing top-up deposit: ${accountId} =====`);
    return this.renewTermDeposit(screenCode, accountId, renewalDetails);
  }

  public async verifyTopUpRenewal(screenCode: string, accountId: string): Promise<string | null> {
    console.log(`\n===== Verifying top-up deposit renewal: ${accountId} =====`);
    return this.verifyTermDepositRenewal(screenCode, accountId);
  }
}

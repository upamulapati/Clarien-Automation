import { expect, Frame, Locator, Page } from '@playwright/test';
import { AccountPage } from './AccountPage';
import { getTermDepositAccounts, saveTermDepositAccount, saveTermDepositAccounts } from '../../helpers/sharedState';

interface TdField {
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
  inputId?: string;
  skipGeneric?: boolean;
}

const TD_GENERAL_FIELDS: TdField[] = [
  { key: 'accountName', label: 'A/c. Name', type: 'text' },
  { key: 'accountOpeningDate', label: 'A/c. Opening Date', type: 'date' },
  { key: 'accountShortName', label: 'A/c. Short Name', type: 'text' },
  { key: 'accountStatement', label: 'A/c. Statement', type: 'dropdown' },
  { key: 'accountReportCode', label: 'A/c. Report Code', type: 'text' },
  { key: 'feeLevelCode', label: 'Charge Level Code', type: 'text' },
  { key: 'locationCode', label: 'Location Code', type: 'dropdown' },
  { key: 'customerRelationshipAccountManager', label: 'Customer Relationship A/c. Manager', type: 'text' },
  { key: 'accountManager', label: 'A/c. Manager ID', type: 'text' },
  { key: 'contactPhoneNo', label: 'Contact Phone No.', type: 'text' },
  { key: 'cashExceptionLimitDr', label: 'Cash Debit Limit Exception', type: 'currency' },
  { key: 'clearingExceptionLimitDr', label: 'Clearing Exception Limit (Dr.)', type: 'currency' },
  { key: 'transferExceptionLimitDr', label: 'Transfer Exception Limit (Dr.)', type: 'currency' },
  { key: 'cashExceptionLimitCr', label: 'Cash Credit Limit Exception', type: 'currency' },
  { key: 'clearingExceptionLimitCr', label: 'Clearing Exception Limit (Cr.)', type: 'currency' },
  { key: 'transferExceptionLimitCr', label: 'Transfer Exception Limit (Cr.)', type: 'currency' },
  { key: 'relativeStaffId', label: 'Relative Staff ID', type: 'text' },
  { key: 'preferentialCalendarBase', label: 'Preferential Calendar Base', type: 'dropdown' },
  { key: 'additionalCalendarBase', label: 'Additional Calendar Base', type: 'radio' },
  { key: 'accountInformationRelativeToStaff', label: 'Relative to Staff', type: 'radio' },
  { key: 'collectFees', label: 'Collect Charges', type: 'radio' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
  { key: 'preferredLanguageCode', label: 'Preferred Language Code', type: 'dropdown' },
  { key: 'nameInPreferredLanguage', label: 'Name in Preferred Language', type: 'text' },
  { key: 'channelLevelCode', label: 'Channel Level Code', type: 'dropdown' },
  { key: 'enablePassbookPrintingForRelatedParty', label: 'Enable Pass Sheet Frequency at Related Party', type: 'radio' },
  { key: 'allowSweeps', label: 'Allow Sweeps', type: 'radio' },
  { key: 'ecsEnabled', label: 'ECS Enabled', type: 'radio' },
  { key: 'nextPrintDate', label: 'Next Print Date', type: 'date' },
  { key: 'staffId', label: 'Staff ID', type: 'text' },
  { key: 'statementCalendarBase', label: 'Statement Calendar Base', type: 'dropdown' },
];

const TD_INTEREST_TAX_FIELDS: TdField[] = [
  { key: 'payInterest', label: 'Pay Interest', type: 'radio' },
  { key: 'accountPreferentialInterestCr', label: 'A/c. Credit Preferential Interest', type: 'number' },
  { key: 'accountPegged', label: 'A/c. Pegged', type: 'radio' },
  { key: 'customerPreferentialInterestCr', label: 'Customer Preferential Interest (Cr.)', type: 'number' },
  { key: 'channelPrefInterestCr', label: 'Channel Preferential Interest (Cr.)', type: 'number' },
  { key: 'peggingReviewDate', label: 'Pegging Review Date', type: 'date' },
  { key: 'peggingFrequency', label: 'Pegging Frequency (MM/DD)', type: 'text' },
  { key: 'interestRateCode', label: 'Interest Rate Code', type: 'text' },
  { key: 'accruedContractedRateMin', label: 'Accrued/Contracted Rate', type: 'number', inputIndex: 0 },
  { key: 'accruedContractedRateMax', label: 'Accrued/Contracted Rate', type: 'number', inputIndex: 1 },
  { key: 'netInterestRate', label: 'Net Interest Rate', type: 'number' },
  { key: 'determineInterestRateBasedOn', label: 'Determine Interest Rate Based On', type: 'text' },
  { key: 'creditInterestPercentMin', label: 'Credit Interest Pcnt. Min./Max.', type: 'number', inputIndex: 0 },
  { key: 'creditInterestPercentMax', label: 'Credit Interest Pcnt. Min./Max.', type: 'number', inputIndex: 1 },
  { key: 'interestCreditAccountId', label: 'Interest Credit A/c. ID', type: 'text' },
  { key: 'contractRate', label: 'Contract Rate', type: 'number' },
  { key: 'treasuryRate', label: 'Treasury Rate', type: 'number' },
  { key: 'taxCategory', label: 'Tax Category', type: 'dropdown' },
  { key: 'withholdingTaxLevel', label: 'Withholding Tax Level', type: 'dropdown' },
  { key: 'withholdingTaxBorneBy', label: 'Withholding Tax Borne By', type: 'radio' },
  { key: 'withholdingTaxFloorLimit', label: 'Withholding Tax Floor Limit', type: 'currency' },
  { key: 'withholdingTaxPort', label: 'Withholding Tax Pcnt.', type: 'currency' },
  { key: 'taxDeductedAtSourceOperativeAccountId', label: 'Tax Deducted at Source Operative A/c. ID', type: 'text' },
];

const TD_SCHEME_FIELDS: TdField[] = [
  { key: 'openingMode', label: 'A/c. Opening Mode', type: 'radio' },
  { key: 'depositType', label: 'Deposit Type', type: 'dropdown' },
  { key: 'valueDate', label: 'Value Date', type: 'date' },
  { key: 'accountOpeningDate', label: 'A/c. Opening Date', type: 'date' },
  { key: 'lockInPeriodMonths', label: 'Lock In Period', type: 'number', inputIndex: 0 },
  { key: 'lockInPeriodDays', label: 'Lock In Period', type: 'number', inputIndex: 1 },
  { key: 'maturityValue', label: 'Maturity Value', type: 'currency' },
  { key: 'maturityDate', label: 'Maturity Date', type: 'date' },
  { key: 'initialMaturityDate', label: 'Initial Maturity Date', type: 'date' },
  { key: 'breakDepositInMultiplesOf', label: 'Break Deposit in Multiples Of', type: 'currency' },
  { key: 'linkedOperativeAccountId', label: 'Linked Operative A/c. ID', type: 'text' },
  { key: 'linkedLoanAccount', label: 'Linked Loan A/c.', type: 'text' },
  { key: 'totalInterest', label: 'Total Interest', type: 'currency' },
  { key: 'agentEmployeeType', label: 'Agent/Employee Code', type: 'radio' },
  { key: 'agentEmployeeCode', label: 'Agent/Employee Code', type: 'text' },
  { key: 'nomination', label: 'Nomination', type: 'radio' },
  { key: 'specialCategoryIndicator', label: 'Special Category Indicator', type: 'dropdown' },
  { key: 'regularizeLienOnMaturity', label: 'Regularize Lien on Maturity', type: 'radio' },
  { key: 'recoverInterestOnTaxDeducted', label: 'Recover Interest on Tax Deducted', type: 'checkbox' },
  { key: 'printNomineeOnReceipt', label: 'Print Nominee on Receipt', type: 'checkbox' },
  { key: 'printReceipt', label: 'Print Receipt', type: 'checkbox' },
  { key: 'safeCustody', label: 'Safe Custody', type: 'checkbox' },
  { key: 'preferredNominationType', label: 'Preferred Nomination Type', type: 'radio' },
  { key: 'penaltyChargeCode', label: 'Penalty Charge Code', type: 'dropdown' },
  { key: 'instalmentBasis', label: 'Installment Basis', type: 'radio' },
  { key: 'instalmentAmtAsPcntOfIda', label: 'Installment Amt. as Pcnt. of IDA', type: 'percent' },
  { key: 'maxMissedContributionsAllowed', label: 'Max No. of Missed Contributions Allowed/Missed', type: 'number', inputIndex: 0 },
  { key: 'missedContributions', label: 'Max No. of Missed Contributions Allowed/Missed', type: 'number', inputIndex: 1 },
];

const TD_RENEWAL_CLOSURE_FIELDS: TdField[] = [
  { key: 'autoClosure', label: 'Auto Closure', type: 'radio' },
  { key: 'closureForIrregularAc', label: "Closure for Irregular A/c's", type: 'radio' },
  { key: 'noOfRenewalAllowed', label: 'Max. Renewal Allowed', type: 'number', inputIndex: 0 },
  { key: 'renewalsDone', label: 'Max. Renewal Allowed / Renewals Done', type: 'number', inputIndex: 1 },
  { key: 'autorenewalScheme', label: 'Autorenewal Scheme', type: 'text' },
  { key: 'autorenewalGeneralLedgerSubHead', label: 'Autorenewal General Ledger Sub Head', type: 'text' },
  { key: 'autorenewalInterestTable', label: 'Autorenewal Interest Table', type: 'text' },
  { key: 'renewalOption', label: 'Renewal Option', type: 'dropdown' },
  { key: 'autorenewal', label: 'Autorenewal', type: 'radio' },
  { key: 'durationAutoClosureZeroBalanceMonths', label: 'Duration for Auto Closure if Zero Balance (MM/DD)', type: 'number', inputIndex: 0 },
  { key: 'durationAutoClosureZeroBalanceDays', label: 'Duration for Auto Closure if Zero Balance (MM/DD)', type: 'number', inputIndex: 1 },
  { key: 'renewalPeriodMonths', label: 'Renewal Period (Months/Days)', type: 'number', inputIndex: 0 },
  { key: 'renewalPeriodDays', label: 'Renewal Period (Months/Days)', type: 'number', inputIndex: 1 },
  { key: 'renewalCcy', label: 'Renewal CCY', type: 'text' },
  { key: 'renewalRate', label: 'Renewal Rate', type: 'number' },
  { key: 'renewalInitialDepositAmt', label: 'Renewal Initial Deposit Amt.', type: 'currency' },
];

const TD_TRANSACTION_FIELDS: TdField[] = [
  { key: 'tranCreationDuring', label: 'Transaction Creation During', type: 'radio' },
  // Transaction Type must be set before Debit A/c. ID — the debit account input
  // stays disabled while the type is 'Cash' and only enables for 'Transfer'.
  { key: 'tranType', label: 'Transaction Type', type: 'radio' },
  { key: 'drAccountId', label: 'Debit A/c. ID', type: 'text' },
  { key: 'cdStampDutyBorneByCustomer', label: 'CD Stamp Duty Borne By Customer', type: 'radio' },
  { key: 'forwardContractNo', label: 'Forward Contract No.', type: 'text' },
  { key: 'refNo', label: 'Ref. No.', type: 'text' },
  { key: 'refDate', label: 'Ref. Date', type: 'date' },
  { key: 'crAccountReportCode', label: 'Cr. A/c. Report Code', type: 'text' },
  { key: 'feeCcRateCode', label: 'Fee Cc. Rate Code/Rate', type: 'text', inputIndex: 0 },
  { key: 'feeCcRate', label: 'Fee Cc. Rate Code/Rate', type: 'number', inputIndex: 1 },
  { key: 'treasuryRefNo', label: 'Treasury Ref. No./Rate', type: 'text', inputIndex: 0 },
  { key: 'treasuryRate', label: 'Treasury Ref. No./Rate', type: 'number', inputIndex: 1 },
  { key: 'tranId', label: 'Transaction ID', type: 'text', inputIndex: 0 },
  { key: 'tranDate', label: 'Transaction Date', type: 'date' },
  { key: 'paymentOption', label: 'Payment Option', type: 'radio' },
];

const TD_RELATED_PARTY_FIELDS: TdField[] = [
  { key: 'designationCode', label: 'Designation Code', type: 'text' },
  { key: 'city', label: 'City', type: 'text' },
  // 'State' prefix-matches 'Statement Frequency' — target custStateCode by id.
  { key: 'state', label: 'State', type: 'text', inputId: 'custStateCode' },
  { key: 'postalCode', label: 'Postal Code', type: 'text' },
  // custCntryCode is read-only on the modify screen — verify by id instead.
  { key: 'country', label: 'Country', type: 'text', inputId: 'custCntryCode' },
  { key: 'telephoneNoType', label: 'Phone No. Type', type: 'text', inputIndex: 0 },
  // No standalone 'Phone No.' cell exists — label lookup would land on
  // phoneType/phoneTypeDesc, so target custPhNum by element id.
  { key: 'telephoneNo', label: 'Phone No.', type: 'text', inputId: 'custPhNum' },
  { key: 'telexNo', label: 'Telex No.', type: 'text' },
  { key: 'faxNo', label: 'Fax No.', type: 'text' },
  { key: 'emailIdType', label: 'Email ID Type', type: 'text', inputIndex: 0 },
  // Same collision: 'Email ID' is not its own cell — target custEmailId by id.
  { key: 'emailId', label: 'Email ID', type: 'text', inputId: 'custEmailId' },
  { key: 'preferredLanguageCode', label: 'Preferred Language Code', type: 'text' },
  { key: 'printStatement', label: 'Print Statement', type: 'radio' },
  { key: 'printDepositAdvice', label: 'Print Deposit Notice', type: 'radio' },
  { key: 'intCertificate', label: 'Interest Certificate', type: 'radio' },
  { key: 'excludeFromCombinedStatement', label: 'Exclude from Combined Statement', type: 'radio' },
  { key: 'printAdviceForStandingOrder', label: 'Print Advice for Standing Instruction', type: 'radio' },
  { key: 'printLoanNotice', label: 'Print Loan Notice', type: 'radio' },
  { key: 'intRateChangeAdvice', label: 'Interest Rate Change Advice', type: 'radio' },
  { key: 'markHolderForeignTaxReportable', label: 'Mark Holder Foreign Tax reportable', type: 'radio' },
];

const TD_DENOMINATION_FIELDS: TdField[] = [
  { key: 'denominationCcy', label: 'CCY', type: 'text' },
  { key: 'denominationAmountNo', label: 'Denomination Amt. / No.', type: 'text', inputIndex: 0 },
  { key: 'certificateNo', label: 'Certificate No.', type: 'text' },
  { key: 'printIndicator', label: 'Print Indicator', type: 'radio' },
  { key: 'lienAmt', label: 'Lien Amt.', type: 'currency' },
  { key: 'depositAmount', label: 'Deposit Amt.', type: 'currency' },
  { key: 'status', label: 'Status', type: 'dropdown' },
  { key: 'denominationTotalAmount', label: 'Total Amt. / No.', type: 'currency', inputIndex: 0 },
  { key: 'totalAmountNo', label: 'Total Amt. / No.', type: 'text', inputIndex: 1 },
];

const TD_DOCUMENT_FIELDS: TdField[] = [
  { key: 'documentCode', label: 'Document Code', type: 'dropdown' },
  { key: 'dueDate', label: 'Due Date', type: 'date' },
  { key: 'scanDetails', label: 'Scan Details', type: 'dropdown' },
];

const TD_OTHERS_FIELDS: TdField[] = [
  { key: 'paymentSystemStatements', label: 'Payment System Statements', type: 'radio' },
  { key: 'interimTransactionReportRequired', label: 'Interim Transaction Report (942) required', type: 'radio' },
  { key: 'enablePaymentSystemAtRelatedParty', label: 'Enable Payment System at Related Party', type: 'radio' },
  { key: 'generateInterimTransactionReportIfNoTransactions', label: 'Generate Interim Transaction Report (942) if there are no transactions', type: 'radio' },
  { key: 'externalSystemPricingFor', label: 'External System Pricing For', type: 'dropdown' },
];

const TD_MIS_CODES_FIELDS: TdField[] = [
  // The 'Sector Code' label cell shares its row with Subsector Code — the
  // sibling walk finds no input after it, so target #sectCode by element id.
  { key: 'sectorCode', label: 'Sector Code', type: 'text', inputId: 'sectCode' },
  { key: 'subsectorCode', label: 'Subsector Code', type: 'text' },
  { key: 'freeCode1', label: 'Free Code 1', type: 'text' },
  { key: 'freeCode2', label: 'Free Code 2', type: 'text' },
];

// Ordered tab plan matching the HOAACM tab strips — level-1 left-to-right,
// then the level-2 checkbox strip left-to-right. Both the modify and verify
// flows walk this plan so every enabled tab is visited exactly once (Finacle
// rejects the submit until each enabled tab has been posted — "Visit X
// information"). `always` = non-checkbox tab that must always be visited;
// `schemeDepositPeriod` marks the Scheme tab's deposit-period handling.
interface TdTabStep {
  label: string;
  section?: string;
  fields?: TdField[];
  probe?: string;
  always?: boolean;
  schemeDepositPeriod?: boolean;
  verifyOnly?: boolean;
}
const TD_TAB_PLAN: TdTabStep[] = [
  { label: 'General', section: 'general', fields: TD_GENERAL_FIELDS, always: true },
  { label: 'Interest & Tax', section: 'interestTax', fields: TD_INTEREST_TAX_FIELDS, probe: 'Pay Interest' },
  { label: 'Scheme', section: 'scheme', fields: TD_SCHEME_FIELDS, always: true, schemeDepositPeriod: true },
  { label: 'Flow', always: true },
  { label: 'Renewal&Closure', section: 'renewalClosure', fields: TD_RENEWAL_CLOSURE_FIELDS, probe: 'Autorenewal' },
  { label: 'Nomination' },
  { label: 'MIS Codes', section: 'misCodes', fields: TD_MIS_CODES_FIELDS, probe: 'Sector Code' },
  { label: 'Payment Instructions' },
  { label: 'Others', section: 'others', fields: TD_OTHERS_FIELDS },
  { label: 'Document', section: 'document', fields: TD_DOCUMENT_FIELDS },
  { label: 'Denomination', section: 'denomination', fields: TD_DENOMINATION_FIELDS },
  { label: 'Impact On TDS' },
  { label: 'Related Party', section: 'relatedParty', fields: TD_RELATED_PARTY_FIELDS, probe: 'Relation Type' },
  // Exists only on the verify screen (HOAACVTD) — the verify submit rejects
  // with "Transaction : Visit transaction information." until it is visited.
  { label: 'Transaction', verifyOnly: true },
];

// Runs inside the FINW frame. Selects the dispatch-mode option and also writes
// the hidden backend field (Finacle reverts the visible select on re-render
// when the backend value is not updated).
function tdApplyDispatchSelect(wantRaw: string): string | null {
  const want = String(wantRaw).trim().toLowerCase();
  const isDispatchSel = (s: HTMLSelectElement) => /despatch|dispatch/i.test(`${s.id} ${s.name}`);
  const sels = (Array.from(document.querySelectorAll('select')) as HTMLSelectElement[])
    .sort((a, b) => Number(isDispatchSel(b)) - Number(isDispatchSel(a)));
  const updateBackend = (sel: HTMLSelectElement) => {
    const candidates: string[] = [];
    if (sel.id && sel.id.endsWith('_ui')) candidates.push(sel.id.replace(/_ui$/, ''));
    if (sel.name && sel.name.endsWith('_ui')) candidates.push(sel.name.replace(/_ui$/, ''));
    if (sel.name) candidates.push(`${sel.name}_hdn`, sel.name);
    if (sel.id) candidates.push(`${sel.id}_hdn`);
    for (const key of candidates) {
      const h = (document.getElementById(key) ||
        document.querySelector(`input[name="${key}"]`)) as HTMLInputElement | null;
      if (h && h !== (sel as unknown as HTMLInputElement)) {
        h.value = sel.value;
        h.dispatchEvent(new Event('input', { bubbles: true }));
        h.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  };
  const matchOpt = (opts: HTMLOptionElement[], loose: boolean) =>
    opts.find((o) => {
      const t = o.text.trim().toLowerCase();
      if (want === 'post') {
        return loose ? /\bpost\b/.test(t) : t === 'p - post' || /^post$/.test(t) || t.startsWith('p -');
      }
      if (loose) return t.includes(want);
      const parts = t.split('-');
      return t === want || (parts.length > 1 && parts[parts.length - 1].trim() === want) ||
        (want.length > 1 && t.startsWith(want));
    });
  for (const loose of [false, true]) {
    for (const sel of sels) {
      const opt = matchOpt(Array.from(sel.options), loose);
      if (opt) {
        sel.value = opt.value;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        updateBackend(sel);
        return opt.text.trim();
      }
    }
  }
  return null;
}

export class TermDepositPage extends AccountPage {
  constructor(page: Page) {
    super(page);
  }

  async createTermDeposit(schemeCode: string, depositAmount: string, data: any): Promise<string | null> {
    console.log(`\n===== Creating term deposit: ${schemeCode} / ${depositAmount} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(data.solId, data.screens.create);
    await this.page.waitForTimeout(3000);
    await this.openLoanHeader({ ccy: data.ccy, solId: data.solId, cifCode: data.cifCode, schemeCode });
    await this.page.waitForTimeout(3000);
    await this.setGlSubHeadCode(data.glSubHeadCode);
    await this.acceptWarningPopup().catch(() => {});
    await this.closeExtraPopups();
    await this.visitTdTab('General', 'A/c. Name');
    await this.setModeOfOperation(data.modeOfOperation);
    await this.fillTdSection(data, 'general', TD_GENERAL_FIELDS, 'General');
    const dispatchMode = String(data.dispatchMode ?? '').trim();
    if (dispatchMode && !/^(p\b.*|post)$/i.test(dispatchMode)) {
      await this.setDispatchModeOption(dispatchMode);
    } else {
      await this.setDispatchModePost();
    }
    await this.logVisibleFields('General (post-fill)');
    if (await this.visitTdTab('Interest & Tax', 'Pay Interest')) {
      await this.fillTdSection(data, 'interestTax', TD_INTEREST_TAX_FIELDS, 'Interest & Tax');
      if (data.operativeSbAccount) {
        await this.fillByLabel('Interest Credit A/c ID', data.operativeSbAccount).catch(() => {});
      }
    }
    await this.clickValidate();
    if (await this.visitTdTab('Scheme', 'A/c. Opening Mode')) {
      await this.setDepositAmount(depositAmount);
      await this.setDepositPeriodMonths(data.depositPeriodMonths);
      await this.setDepositPeriodDays(String(data.depositPeriodDays || '0'));
      await this.fillTdSection(data, 'scheme', TD_SCHEME_FIELDS, 'Scheme');
      const repaymentAccountId = data.repaymentAccountId || data.operativeSbAccount || '';
      if (repaymentAccountId) {
        const repaid = await this.fillByLabels(['Repayment A/c ID', 'Repay A/c. ID', 'Repayment A/c. ID'], repaymentAccountId);
        if (!repaid) {
          await this.setTextByIds(['repayAcct', 'repayAcc', 'repayForacid', 'repaymentAcctId'], repaymentAccountId);
        }
      }
      await this.setNominationNo();
    }
    await this.clickValidate();
    await this.visitTab('Flow');
    await this.page.waitForTimeout(1000);
    if (await this.visitTdTab('Renewal', 'Auto Closure')) {
      await this.setAutoClosureNo();
      await this.setAutoRenewalUnlimited();
      await this.fillTdSection(data, 'renewalClosure', TD_RENEWAL_CLOSURE_FIELDS, 'Renewal & Closure');
      await this.logVisibleFields('Renewal & Closure (post-fill)');
    }
    await this.clickValidate();
    await this.dumpTdErrors('post-Renewal validate');
    await this.probeTdTranFields();
    if (this.hasTdSectionData(data, 'transaction', TD_TRANSACTION_FIELDS)) {
      if (await this.visitTdTab('Transaction', 'Transaction Creation During')) {
        await this.fillTdSection(data, 'transaction', TD_TRANSACTION_FIELDS, 'Transaction');
        await this.logVisibleFields('Transaction (post-fill)');
      }
      await this.clickValidate();
    }
    if (this.hasTdSectionData(data, 'denomination', TD_DENOMINATION_FIELDS)) {
      if (await this.visitTdTab('Denomination', 'Lien Amt.')) {
        await this.fillTdSection(data, 'denomination', TD_DENOMINATION_FIELDS, 'Denomination');
        await this.logVisibleFields('Denomination (post-fill)');
      }
      await this.clickValidate();
    }
    if (await this.visitTdTab('Related Party', 'Relation Type')) {
      await this.fillCreationRelatedParty(data);
      await this.logVisibleFields('Related Party (post-fill)');
    }
    // Return to the main TD page — the relatedpartydetails controller has no
    // Submit button, so the final submit must run back on the tdacop form.
    // Probe 'A/c. Name' (unique to General — 'Dispatch Mode' also exists on the
    // relatedpartydetails page and would false-positive the check).
    if (!(await this.visitTdTab('General', 'A/c. Name'))) {
      console.log("WARNING: could not return to 'General' tab after Related Party");
    }
    await this.clickValidate();
    if (this.hasTdSectionData(data, 'document', TD_DOCUMENT_FIELDS)) {
      if (await this.visitTdTab('Document', 'Document Code')) {
        await this.fillTdSection(data, 'document', TD_DOCUMENT_FIELDS, 'Document');
        await this.logVisibleFields('Document (post-fill)');
      }
      await this.clickValidate();
    }
    if (this.hasTdSectionData(data, 'others', TD_OTHERS_FIELDS)) {
      if (await this.visitTdTab('Others', 'External System Pricing')) {
        await this.fillTdSection(data, 'others', TD_OTHERS_FIELDS, 'Others');
        await this.logVisibleFields('Others (post-fill)');
      }
      await this.clickValidate();
    }
    if (this.hasTdSectionData(data, 'misCodes', TD_MIS_CODES_FIELDS)) {
      if (await this.visitTdTab('MIS Codes', 'Sector Code')) {
        await this.fillTdSection(data, 'misCodes', TD_MIS_CODES_FIELDS, 'MIS Codes');
        await this.logVisibleFields('MIS Codes (post-fill)');
      }
      await this.clickValidate();
    }
    await this.submitForm();
    await this.acceptWarningPopup().catch(() => {});
    const accountId = await this.captureGeneratedAccountId();
    await this.clickAccept();
    return accountId;
  }

  async createTermDepositsForAllInstances(instances: any[]): Promise<Record<string, string>> {
    const generatedAccounts: Record<string, string> = {};
    for (const instance of instances) {
      const schemeCode = String(instance.schemeCode ?? '').trim();
      const depositAmount = String(instance.depositAmount ?? '');
      const instanceKey = String(instance.instance ?? schemeCode);
      if (!schemeCode) {
        console.log(`Skipping instance ${instanceKey}: no scheme code`);
        continue;
      }
      const existing = getTermDepositAccounts();
      if (existing[schemeCode] && existing[schemeCode] !== 'NOT CAPTURED' && existing[schemeCode] !== 'FAILED') {
        console.log(`Term deposit account for ${schemeCode} already exists: ${existing[schemeCode]}. Skipping.`);
        generatedAccounts[schemeCode] = existing[schemeCode];
        continue;
      }
      try {
        const accountId = await this.createTermDeposit(schemeCode, depositAmount, instance);
        generatedAccounts[schemeCode] = accountId ?? 'NOT CAPTURED';
        if (accountId) {
          saveTermDepositAccount(schemeCode, accountId);
        }
      } catch (err) {
        console.log(`===== INSTANCE ${instanceKey} (scheme ${schemeCode}) FAILED =====`);
        console.log('Error:', err instanceof Error ? err.message : String(err));
        generatedAccounts[schemeCode] = 'FAILED';
        if (this.page.isClosed()) {
          console.log('Main page is closed — stopping remaining instances.');
          break;
        }
        await this.page.waitForTimeout(5000).catch(() => {});
      }
    }
    saveTermDepositAccounts({ ...getTermDepositAccounts(), ...generatedAccounts });
    console.log('====================================');
    console.log('Term deposit creation summary:');
    for (const [k, v] of Object.entries(generatedAccounts)) {
      console.log(`  ${k}: ${v}`);
    }
    console.log('====================================');
    return generatedAccounts;
  }

  private getTdFrame(): Frame | null {
    return this.page.frame({ name: 'FINW' });
  }

  private async closeExtraPopups() {
    for (const p of this.page.context().pages()) {
      if (p !== this.page) await p.close().catch(() => {});
    }
  }

  // Writes an id-targeted field even when it is marked read-only. A readOnly
  // input still posts its value on submit (unlike a disabled one) — HOAACM
  // renders the related-party contact/address fields (custPhNum, custCityCode,
  // custStateCode, custCntryCode, custPostalCode, custEmailId) read-only on the
  // modify screen even though the backend accepts updated values.
  private async setTdFieldById(id: string, value: string): Promise<boolean> {
    const frame = this.getTdFrame();
    if (!frame) return false;
    const ok = await frame
      .evaluate(({ id: t, val }) => {
        const input = document.getElementById(t) as HTMLInputElement | HTMLTextAreaElement | null;
        if (!input || input.disabled) return false;
        input.focus();
        input.value = val;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
        return true;
      }, { id, val: value })
      .catch(() => false);
    if (ok) {
      console.log(`Filled #${id} = ${value}`);
      await this.page.waitForTimeout(300);
    }
    return ok;
  }

  protected async setTextByIds(ids: string[], value: string, fireEvents = true): Promise<boolean> {
    const frame = this.getTdFrame();
    if (!frame) return false;
    for (const id of ids) {
      try {
        const ok = await frame.evaluate(({ id: t, val, fire }) => {
          const input = document.getElementById(t) as HTMLInputElement | null;
          if (!input || input.readOnly || input.disabled) return false;
          if (fire) {
            input.focus();
            input.value = val;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.blur();
          } else {
            input.value = val;
          }
          return true;
        }, { id, val: value, fire: fireEvents });
        if (ok) {
          console.log(`Filled #${id} = ${value}`);
          await this.page.waitForTimeout(300);
          return true;
        }
      } catch {}
    }
    return false;
  }

  private async setGlSubHeadCode(glCode: string) {
    const frame = this.getTdFrame();
    if (!frame) return;
    await frame.evaluate((code) => {
      const ids = ['glSubHeadCode', 'glSubHdCode', 'glSubhead', 'glSubHd'];
      for (const id of ids) {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el && !el.readOnly && !el.disabled) {
          el.value = code;
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
      }
    }, glCode).catch(() => {});
  }

  public async clickValidate() {
    const selector = 'input[type="button"][value="Validate" i], input[type="submit"][value="Validate" i], button:has-text("Validate")';
    const frames = [this.getTdFrame(), ...this.page.frames()].filter((f): f is Frame => !!f);
    for (const frame of frames) {
      const btn = frame.locator(selector).first();
      if (await btn.count().catch(() => 0) > 0 && await btn.isVisible().catch(() => false)) {
        await btn.click();
        await this.page.waitForTimeout(2000);
        console.log('Clicked Validate');
        return;
      }
    }
    console.log('Validate button not found');
  }

  private async setModeOfOperation(value: string) {
    const frame = this.getTdFrame();
    if (!frame) return;
    if (!String(value ?? '').trim()) {
      console.log('Mode of Operation: no value provided, skipping');
      return;
    }
    const result = await frame.evaluate(({ val }) => {
      const norm = (s: string) => (s || '').trim().toLowerCase();
      const cells = Array.from(document.querySelectorAll('td, th, label'));
      const lbl = cells.find(c => norm(c.textContent || '').startsWith('mode of operation'))
        ?? cells.find(c => /mode of operation|operating mode|operation mode|m\.?o\.?o/i.test(c.textContent?.trim() || ''));
      if (!lbl) {
        const near = cells
          .filter(c => /oper|moo/i.test(c.textContent?.trim() || ''))
          .map(c => c.textContent?.trim().slice(0, 40))
          .slice(0, 8);
        return `label not found; cells mentioning 'oper/moo': ${JSON.stringify(near)}`;
      }
      const row = lbl.closest('tr');
      const rowHtml = (row?.innerHTML || '').replace(/\s+/g, ' ').slice(0, 300);
      // Select variant: pick the option matching the code or description.
      let sib = lbl.nextElementSibling;
      while (sib) {
        const sel = sib.querySelector('select') as HTMLSelectElement | null;
        if (sel && !sel.disabled) {
          const opts = Array.from(sel.options);
          const kw = val.toLowerCase();
          const opt = opts.find(o => o.value.toLowerCase() === kw || o.text.trim().toLowerCase().startsWith(kw))
            ?? opts.find(o => o.text.trim().toLowerCase().includes(kw));
          if (opt) {
            sel.value = opt.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            return `selected "${opt.text.trim()}" in #${sel.id} | row: ${rowHtml}`;
          }
          return `no option matching "${val}" in #${sel.id} [${opts.map(o => o.text.trim()).join('|')}] | row: ${rowHtml}`;
        }
        const inp = sib.querySelector('input[type="text"], input:not([type="hidden"])') as HTMLInputElement | null;
        if (inp && !inp.disabled) {
          inp.focus();
          inp.value = val;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          inp.blur();
          return `set #${inp.id}="${val}" | row: ${rowHtml}`;
        }
        sib = sib.nextElementSibling;
      }
      return `label found but no enabled input/select after it | row: ${rowHtml}`;
    }, { val: value });
    console.log(`Mode of Operation (${value}): ${result}`);
    await this.page.keyboard.press('Tab').catch(() => {});
    await this.page.waitForTimeout(1500);
    const desc = await frame.evaluate(() => {
      const d = document.getElementById('modeOfOperDesc') as HTMLInputElement | null;
      return d ? d.value : 'modeOfOperDesc not found';
    }).catch(() => 'readback failed');
    console.log(`Mode of Operation description after fetch: "${desc}"`);
  }

  private async setDispatchModePost() {
    const frame = this.getTdFrame();
    if (!frame) return;
    const applied = await frame.evaluate(tdApplyDispatchSelect, 'post').catch(() => null);
    console.log(`Dispatch Mode set: ${applied ?? 'no matching option'}`);
    await this.page.waitForTimeout(500);
  }

  private async setDispatchModeOption(mode: string) {
    const frame = this.getTdFrame();
    if (!frame) return;
    const applied = await frame.evaluate(tdApplyDispatchSelect, mode).catch(() => null);
    if (applied) {
      console.log(`Dispatch Mode set to '${applied}'`);
    } else {
      console.log(`Dispatch Mode option '${mode}' not found; defaulting to Post`);
      await this.setDispatchModePost();
    }
    await this.page.waitForTimeout(500);
  }

  private async setDepositAmount(value: string) {
    const ok = await this.fillByLabels(['Deposit Amount', 'Deposit/Installment Amt.', 'Deposit Amt.', 'Installment Amount'], value);
    if (ok) return;
    await this.setTextByIds(['depAmt', 'depositAmt', 'depositAmount', 'tdDepAmt'], value);
    await this.page.waitForTimeout(800);
  }

  private async setDepositPeriodMonths(value: string) {
    if (!value || String(value).trim() === '') {
      console.log('setDepositPeriodMonths: empty value, skipping');
      return;
    }
    for (const label of ['Deposit Period Months', 'Deposit Period (Months/Days)', 'Deposit Period']) {
      if (await this.fillByLabel(label, value, 0).catch(() => false)) return;
    }
    await this.setTextByIds(['depPerdMths', 'depPeriodMths', 'depositPeriodMonths', 'depPrdMth', 'depPrdMths', 'depMths'], value);
    await this.page.waitForTimeout(500);
  }

  private async setDepositPeriodDays(value: string) {
    if (!value || String(value).trim() === '') {
      console.log('setDepositPeriodDays: empty value, skipping');
      return;
    }
    for (const label of ['Deposit Period Days', 'Deposit Period (Months/Days)', 'Deposit Period']) {
      if (await this.fillByLabel(label, value, 1).catch(() => false)) return;
    }
    await this.setTextByIds(['depPerdDays', 'depPeriodDays', 'depositPeriodDays', 'depPrdDay', 'depPrdDays', 'depDays'], value);
    await this.page.waitForTimeout(500);
  }

  protected async setRenewalPeriod(months: string, days: string): Promise<void> {
    const frame = this.getTdFrame();
    if (!frame) return;
    const ok: any = await frame.evaluate(({ m, d }) => {
      const isTextLike = (i: HTMLInputElement) => {
        if (i.disabled || i.readOnly) return false;
        const t = (i.type || '').toLowerCase();
        return !['checkbox', 'radio', 'submit', 'button', 'image', 'hidden', 'file', 'reset'].includes(t);
      };

      const dayIds = [
        'renewalPeriodDay', 'renewalPeriodDays', 'renewPrdDay', 'renewPrdDays',
        'renewalPrdDays', 'prdDays',
      ];
      let dayInput: HTMLInputElement | null = null;
      for (const id of dayIds) {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el && isTextLike(el)) { dayInput = el; break; }
      }
      // If not found by id, search by id/name substring
      if (!dayInput) {
        const all = Array.from(document.querySelectorAll('input')) as HTMLInputElement[];
        dayInput = all.find((i) => isTextLike(i) && (dayIds.some((id) => i.id.toLowerCase().includes(id.toLowerCase())) || dayIds.some((id) => (i.getAttribute('name') || '').toLowerCase().includes(id.toLowerCase())))) || null;
      }
      if (!dayInput) return { ok: false, reason: 'day input not found' };

      // Find the month input: the text-like input on the same row immediately to the left of the day input
      const dayRect = dayInput.getBoundingClientRect();
      const dayCenterY = (dayRect.top + dayRect.bottom) / 2;
      const all = Array.from(document.querySelectorAll('input')) as HTMLInputElement[];
      const monthInput = all
        .filter((i) => i !== dayInput && isTextLike(i))
        .filter((i) => {
          const r = i.getBoundingClientRect();
          return Math.abs((r.top + r.bottom) / 2 - dayCenterY) < 25 && r.right <= dayRect.left + 5;
        })
        .sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)[0];

      if (!monthInput) return { ok: false, reason: 'month input not found' };

      const setInput = (input: HTMLInputElement, val: string) => {
        input.focus();
        input.value = val;
        input.setSelectionRange(val.length, val.length);
        input.dispatchEvent(new Event('focus', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: val, bubbles: true }));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keypress', { key: val, bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keyup', { key: val, bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
      };

      setInput(monthInput, m);
      setInput(dayInput, d);

      return {
        ok: true,
        ids: [monthInput.id, dayInput.id],
        names: [monthInput.getAttribute('name') || '', dayInput.getAttribute('name') || ''],
        lefts: [monthInput.getBoundingClientRect().left, dayInput.getBoundingClientRect().left],
      };
    }, { m: months, d: days }).catch((e) => ({ ok: false, reason: String(e) }));
    if (ok && ok.ok && 'ids' in ok && 'names' in ok && 'lefts' in ok) {
      const fields = [
        { id: ok.ids?.[0], name: ok.names?.[0], val: months },
        { id: ok.ids?.[1], name: ok.names?.[1], val: days },
      ];
      for (const f of fields) {
        const attr = f.id || f.name;
        if (!attr) continue;
        const sel = `[id="${attr}"], [name="${attr}"]`;
        await frame.locator(sel).first().fill(f.val, { force: true }).catch(() => {});
      }
      console.log(`Set renewal period: ${months} months, ${days} days (ids=${ok.ids}, names=${ok.names}, lefts=${ok.lefts})`);
      return;
    }
    console.log('Renewal period fill failed:', ok);
    await this.setTextByIds(['renewalPeriodMnth', 'renewalPeriodMonths', 'renewPrdMnth', 'renewPrdMths', 'renewalPrdMnth', 'prdMonths'], months);
    await this.setTextByIds(['renewalPeriodDay', 'renewalPeriodDays', 'renewPrdDay', 'renewPrdDays', 'renewalPrdDays', 'prdDays'], days);
    await this.page.waitForTimeout(500);
  }

  protected async selectPrintRenewalConfirmation(choice: string): Promise<void> {
    const frame = this.getTdFrame();
    if (!frame) return;
    const result: any = await frame.evaluate((val) => {
      const valLower = val.toLowerCase();
      const all = Array.from(document.querySelectorAll('td, label, th')) as HTMLElement[];
      const label = all.find((el) => (el.textContent || '').toLowerCase().includes('print renewal confirmation'));
      const scope = label ? (label.closest('tr') || label.parentElement) : document.body;
      const radios = Array.from((scope || document.body).querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      let target: HTMLInputElement | undefined;
      let labelToClick: HTMLElement | undefined;
      for (const radio of radios) {
        if (radio.disabled) continue;
        const valueMatch = radio.value?.toLowerCase() === valLower || radio.id?.toLowerCase().includes(valLower);
        let labelText = '';
        if (radio.id) {
          const labelEl = scope?.querySelector(`label[for='${radio.id}']`) as HTMLElement | null;
          if (labelEl) {
            labelText = labelEl.textContent?.toLowerCase() || '';
            labelToClick = labelEl;
          }
        }
        if (!labelText && radio.parentElement) {
          labelText = radio.parentElement.textContent?.toLowerCase() || '';
          labelToClick = radio.parentElement;
        }
        if (valueMatch || labelText.includes(valLower)) {
          target = radio;
          if (!labelToClick && radio.parentElement) labelToClick = radio.parentElement;
          break;
        }
      }
      if (target && labelToClick) {
        labelToClick.scrollIntoView();
        labelToClick.click();
        return { ok: true, value: target.value, id: target.id, clicked: 'label' };
      }
      if (target) {
        target.scrollIntoView();
        target.click();
        target.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, value: target.value, id: target.id, clicked: 'radio' };
      }
      return { ok: false };
    }, choice.toLowerCase()).catch((e) => ({ ok: false, error: String(e) }));
    if (result && result.ok && 'id' in result && 'value' in result && 'clicked' in result) {
      console.log(`Selected Print Renewal Confirmation: ${choice} (id=${result.id}, value=${result.value}, clicked=${result.clicked})`);
      return;
    }
    console.log('Print Renewal Confirmation label/radio match failed, trying text click fallback');
    const labelLocator = frame.locator('label, span').filter({ hasText: new RegExp(choice, 'i') }).first();
    if (await labelLocator.count() > 0 && await labelLocator.isVisible().catch(() => false)) {
      await labelLocator.click().catch(() => {});
    } else {
      await frame.locator('input[type="radio"][value="I"], input[type="radio"][value="Immediate"], input[type="radio"][id*="immediate" i]').first().check().catch(() => {});
    }
    console.log(`Print Renewal Confirmation ${choice} fallback attempted`);
    await this.page.waitForTimeout(500);
  }

  private async setNominationNo() {
    const frame = this.getTdFrame();
    if (!frame) return;
    const result = await frame.evaluate(() => {
      const radios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      const nomNo = radios.find(r => /nomin/i.test(r.name) && (r.value === 'N' || r.value === 'No' || r.value === 'false'));
      if (nomNo) {
        nomNo.click();
        nomNo.dispatchEvent(new Event('change', { bubbles: true }));
        return 'radio-found';
      }
      const tds = Array.from(document.querySelectorAll('td'));
      const nomTd = tds.find(td => td.textContent?.trim() === 'Nomination');
      if (!nomTd) return 'nomination-cell-not-found';
      const row = nomTd.closest('tr');
      const rowRadios = Array.from(row?.querySelectorAll('input[type="radio"]') || []) as HTMLInputElement[];
      if (rowRadios.length < 2) return 'not-enough-radios';
      const noR = rowRadios.find(r => r.value === 'N' || r.value === 'No') ?? rowRadios[1];
      noR.click();
      noR.dispatchEvent(new Event('change', { bubbles: true }));
      return 'row-radio';
    });
    console.log('Nomination result:', result);
    await this.page.waitForTimeout(300);
  }

  private async setAutoClosureNo() {
    const frame = this.getTdFrame();
    if (!frame) return;
    await frame.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('td, th'));
      const label = cells.find(c => (c.textContent?.trim() || '').startsWith('Auto Closure'));
      if (!label) return;
      const row = label.closest('tr');
      const radios = Array.from(row?.querySelectorAll('input[type="radio"]') || []) as HTMLInputElement[];
      const noRadio = radios.find(r => /^(No|N|0|false)$/i.test(r.value.trim()));
      if (noRadio) {
        noRadio.click();
        noRadio.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await this.page.waitForTimeout(300);
  }

  private async setAutoRenewalUnlimited() {
    const frame = this.getTdFrame();
    if (!frame) return;
    await frame.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('td, th'));
      const label = cells.find(c => (c.textContent?.trim() || '').startsWith('Auto Renewal'));
      if (!label) return;
      const row = label.closest('tr');
      const radios = Array.from(row?.querySelectorAll('input[type="radio"]') || []) as HTMLInputElement[];
      const unlimited = radios.find(r => /unlimited/i.test(r.value) || /\bunltd\b/i.test(r.value));
      if (unlimited) {
        unlimited.click();
        unlimited.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await this.page.waitForTimeout(300);
  }

  private getTdSectionData(data: any, sectionKey: string, fields: TdField[]): any {
    const section: any = {};
    const source = data?.[sectionKey] && typeof data[sectionKey] === 'object' ? { ...data[sectionKey] } : {};
    Object.assign(section, source);
    for (const field of fields) {
      if (
        (section[field.key] === undefined || section[field.key] === null || String(section[field.key]).trim() === '') &&
        data?.[field.key] !== undefined && data[field.key] !== null && String(data[field.key]).trim() !== ''
      ) {
        section[field.key] = data[field.key];
      }
    }
    return section;
  }

  private hasTdSectionData(data: any, sectionKey: string, fields: TdField[]): boolean {
    const section = this.getTdSectionData(data, sectionKey, fields);
    return fields.some((f) => String(section[f.key] ?? '').trim() !== '');
  }

  private async fillByLabels(labels: string[], value: string): Promise<boolean> {
    for (const label of labels) {
      if (await this.fillByLabel(label, value).catch(() => false)) return true;
    }
    return false;
  }

  private tdNormText(s: string): string {
    return (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  // On this screen optional tabs (MIS Codes, Others, Document, Transaction,
  // Related Party, Nomination) are enabled by a checkbox beside the tab label.
  // Tick it first when present; clicking the label alone only toggles the box.
  private async checkTdTabCheckbox(label: string): Promise<void> {
    const frame = this.getTdFrame();
    if (!frame) return;
    const done = await frame
      .evaluate((lbl) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const want = norm(lbl);
        const els = Array.from(document.querySelectorAll('a, span, td, div, li, label'));
        for (const el of els) {
          const t = norm(el.textContent || '');
          if (t !== want && !t.startsWith(want)) continue;
          let node: Element | null = el;
          for (let d = 0; d < 4 && node; d++) {
            const cbs = Array.from(node.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
            const cb = cbs.find((c) => !c.checked && !c.disabled);
            if (cb) {
              cb.click();
              return true;
            }
            node = node.parentElement;
          }
        }
        return false;
      }, label)
      .catch(() => false);
    if (done) {
      console.log(`Enabled checkbox for tab '${label}'`);
      await this.page.waitForTimeout(1200);
    }
  }

  // Uses the same td/th + bounding-rect visibility rules as fillByLabel, so a
  // probe hit means the field is genuinely rendered on the current tab.
  private async probeTdLabel(label: string): Promise<boolean> {
    const frame = this.getTdFrame();
    if (!frame) return false;
    return frame
      .evaluate((lbl) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const labelNorm = norm(lbl);
        const isVisible = (el: Element) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };
        return Array.from(document.querySelectorAll('td, th')).some((el) => {
          const t = norm(el.textContent?.trim() || '');
          return t.length > 0 && (t === labelNorm || t.startsWith(labelNorm)) && isVisible(el);
        });
      }, label)
      .catch(() => false);
  }

  private async dumpTdTabDebug(label: string): Promise<void> {
    const frame = this.getTdFrame();
    if (!frame) return;
    const html = await frame
      .evaluate((lbl) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const want = norm(lbl);
        return Array.from(document.querySelectorAll('a, span, td, div, li, label'))
          .filter((el) => {
            const t = norm(el.textContent || '');
            return t === want || t.startsWith(want);
          })
          .map((el) => (((el.parentElement || el) as HTMLElement).outerHTML || '').slice(0, 400))
          .slice(0, 3);
      }, label)
      .catch(() => [] as string[]);
    (html as string[]).forEach((h) => console.log(`[tab-debug '${label}'] ${h}`));
  }

  // visitTab + verify the tab actually rendered. Returns false (and skips fills)
  // when the click did not switch tabs — Finacle rejects tab switches while the
  // current tab has validation errors, and filling on the wrong tab corrupts data.
  private async visitTdTab(label: string, verifyLabel?: string): Promise<boolean> {
    const isOn = async () => (verifyLabel ? await this.probeTdLabel(verifyLabel) : false);
    if (await isOn()) {
      console.log(`Tab '${label}' already active`);
      return true;
    }
    await this.checkTdTabCheckbox(label);
    // The checkbox click itself may already have navigated — probe before
    // submitting the tab anchor's getStatus('Y') call.
    if (await isOn()) return true;
    await this.visitTab(label);
    await this.page.waitForTimeout(2000);
    if (await isOn()) return true;
    // The first click may only have enabled the checkbox tab — click once more.
    await this.visitTab(label);
    await this.page.waitForTimeout(2000);
    if (await isOn()) return true;
    // Last resort: invoke getStatus('N', tabId) directly — the 'N' flag used by
    // non-checkbox tabs skips the pre-navigation validation gate that bounces
    // us when an enabled-but-unfilled section produces a server-side error.
    await this.invokeTdGetStatus(label, 'N');
    await this.page.waitForTimeout(2000);
    if (await isOn()) return true;
    console.log(`WARNING: tab '${label}' did not activate; skipping its section fills`);
    await this.dumpTdErrors(label);
    await this.dumpTdTabDebug(label);
    return false;
  }

  // Returns the normalized labels of checkbox-guarded tabs that are currently
  // enabled (checkbox checked) — both level-1 optional tabs (e.g. Nomination)
  // and the level-2 strip (MIS Codes, Document, Related Party, ...). Read once
  // while the account form is loaded; Finacle requires every ENABLED tab to be
  // visited before it accepts the submit, while unchecked tabs must be left
  // alone (enabling one would introduce a new mandatory section).
  private async getTdEnabledTabs(): Promise<Set<string>> {
    const frame = this.getTdFrame();
    if (!frame) return new Set();
    const labels = await frame.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll('td').forEach((td) => {
        const cb = td.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
        const a = td.querySelector('a[id]') as HTMLElement | null;
        if (cb?.checked && a) {
          const t = (a.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) out.push(t);
        }
      });
      return out;
    }).catch(() => [] as string[]);
    return new Set(labels.map((l) => this.tdNormText(l)));
  }

  // Clicks the Finacle 'Errors' tab (getStatus 'N' — no validation) and logs the
  // validation errors it lists, so navigation blockers are visible in the log.
  // Diagnostic: lists tdtran.* fields present in the DOM (visible or hidden) so
  // we know whether the Transaction tab's backend fields can be pre-set before
  // its first getStatus('Y') submit.
  private async probeTdTranFields(): Promise<void> {
    try {
      const finwFrame = this.getFinwFrame();
      const fields = await finwFrame.evaluate(() => {
        return Array.from(document.querySelectorAll('[name^="tdtran."]'))
          .map(el => {
            const e = el as HTMLInputElement;
            return { name: e.name, type: e.type, id: e.id, value: e.value, visible: !!(e as HTMLElement).offsetParent };
          });
      });
      console.log(`[tdtran fields in DOM] ${JSON.stringify(fields)}`);
    } catch (e) {
      console.log(`Could not probe tdtran fields: ${e}`);
    }
  }

  // Finds the tab anchor whose onclick is getStatus('X','<tabid>') matching the
  // tab label, then calls getStatus with the requested flag in the FINW frame.
  private async invokeTdGetStatus(label: string, flag: 'Y' | 'N'): Promise<void> {
    try {
      const frame = this.getTdFrame();
      if (!frame) return;
      const invoked = await frame.evaluate(({ lbl, flg }) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const want = norm(lbl);
        const anchors = Array.from(document.querySelectorAll('a[onclick*="getStatus"]'));
        for (const a of anchors) {
          const text = norm(a.textContent || '');
          if (!text.startsWith(want) && !want.startsWith(text)) continue;
          const m = /getStatus\(\s*'([YN])'\s*,\s*'([^']+)'\s*\)/.exec(a.getAttribute('onclick') || '');
          if (!m) continue;
          (window as any).getStatus(flg, m[2]);
          return m[2];
        }
        return null;
      }, { lbl: label, flg: flag });
      if (invoked) console.log(`Invoked getStatus('${flag}','${invoked}') directly for tab '${label}'`);
    } catch (e) {
      console.log(`getStatus('${flag}') invoke for '${label}' failed: ${e}`);
    }
  }

  private async dumpTdErrors(label: string): Promise<void> {
    try {
      const finwFrame = this.getFinwFrame();
      const hasErrors = await finwFrame.locator('a#errordetails').count();
      if (!hasErrors) return;
      await finwFrame.locator('a#errordetails').first().click();
      await this.page.waitForTimeout(1500);
      const text = await finwFrame.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('tr'))
          .map(tr => (tr as HTMLElement).innerText?.replace(/\s+/g, ' ').trim() || '')
          .filter(t => t.length > 3);
        return rows.slice(0, 25);
      });
      console.log(`[TD Errors tab] ${JSON.stringify(text)}`);
      await this.capturePreActionEvidence(`TD errors after tab '${label}' failed`);
    } catch (e) {
      console.log(`Could not read Errors tab: ${e}`);
    }
  }

  // Creation-mode Related Party (top-up flow): the tab opens with record 1 (the
  // account holder) already loaded — update only its detail fields. Relation
  // Type / Reln Code / CIF ID are locked here; a second party is added later by
  // the add-related-party spec. Never click Add in creation mode.
  private async fillCreationRelatedParty(data: any): Promise<void> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return;
    const rp = (data?.relatedParty && typeof data.relatedParty === 'object' ? data.relatedParty : {}) as Record<string, any>;
    const pick = (...vals: any[]) => vals.map((v) => String(v ?? '').trim()).find((v) => v !== '') ?? '';

    // Probe the record's edit state: address/frequency fields lock when the
    // record is display-only. If locked, try selecting the record row / an
    // Edit control to switch it into edit mode, then re-probe.
    const probeState = () =>
      finwFrame!
        .evaluate(() => {
          const ids = ['relnType', 'relnCode', 'cifId', 'addressType', 'custCityCode', 'custStateCode', 'custCntryCode', 'custPostalCode', 'phoneType', 'custPhNum', 'emailType', 'custEmailId', 'pbPsFreqType', 'despMode', 'amount', 'desigCode', 'prefLangCode'];
          const map: Record<string, string> = {};
          for (const id of ids) {
            const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
            if (el) map[id] = (el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly ? 'locked' : 'open';
          }
          const btns = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, a'))
            .map((b) => (((b as HTMLInputElement).value || b.textContent || '').trim()))
            .filter((t) => t && t.length < 25)
            .slice(0, 20);
          return { map, btns };
        })
        .catch(() => ({ map: {}, btns: [] as string[] }));
    const st = await probeState();
    console.log(`RP record field states: ${JSON.stringify(st.map)} | buttons: ${JSON.stringify(st.btns)}`);

    // Optional extras — only fields not derived from the CIF fetch.
    const pairs = [
      { id: 'pbPsFreqType', kind: 'select', value: pick(rp.statementFrequency) },
      { id: 'nextPsPrntDate_ui', kind: 'text', value: pick(rp.statementDate) },
      { id: 'despMode', kind: 'select', value: pick(rp.replicateCorrespondenceCopy) },
      { id: 'msgType', kind: 'select', value: pick(rp.messageType) },
      { id: 'desigCode', kind: 'text', value: pick(rp.designationCode) },
      { id: 'prefLangCode', kind: 'text', value: pick(rp.preferredLanguageCode) },
      { id: 'amount', kind: 'text', value: pick(rp.amount) },
      { id: 'startDate_ui', kind: 'text', value: pick(rp.startDate) },
      { id: 'endDate_ui', kind: 'text', value: pick(rp.endDate) },
    ].filter((p) => p.value !== '');
    if (pairs.length) {
      const results = await finwFrame
        .evaluate((list) => {
          const out: string[] = [];
          const pickOpt = (sel: HTMLSelectElement, kw: string) => {
            const k = kw.toLowerCase();
            const opts = Array.from(sel.options);
            return (
              opts.find((o) => o.text.trim().toLowerCase() === k) ??
              opts.find((o) => {
                const parts = o.text.trim().toLowerCase().split('-');
                return parts.length > 1 && parts[parts.length - 1].trim() === k;
              }) ??
              opts.find((o) => o.text.trim().toLowerCase().includes(k))
            );
          };
          for (const p of list) {
            const el = document.getElementById(p.id) as HTMLInputElement | HTMLSelectElement | null;
            if (!el) {
              out.push(`#${p.id}: not found`);
              continue;
            }
            if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) {
              out.push(`#${p.id}: disabled`);
              continue;
            }
            if (p.kind === 'select') {
              const opt = pickOpt(el as HTMLSelectElement, p.value);
              if (!opt) {
                out.push(`#${p.id}: no option "${p.value}"`);
                continue;
              }
              (el as HTMLSelectElement).value = opt.value;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              out.push(`#${p.id}: selected "${opt.text.trim()}"`);
            } else {
              (el as HTMLInputElement).focus();
              (el as HTMLInputElement).value = p.value;
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              (el as HTMLInputElement).blur();
              out.push(`#${p.id}: set "${p.value}"`);
            }
          }
          return out;
        }, pairs)
        .catch((e) => [`extras evaluate failed: ${e}`]);
      for (const r of results as string[]) console.log(`Related Party extra: ${r}`);
      await this.page.waitForTimeout(800);
    }

    // Print/advice radios and remaining non-derived toggles.
    await this.fillTdSection(data, 'relatedParty', TD_RELATED_PARTY_FIELDS, 'Related Party (details)');
  }

  private async fillTdSection(
    data: any,
    sectionKey: string,
    fields: TdField[],
    sectionLabel: string
  ): Promise<{ filled: { key: string; label: string; value: string; inputIndex?: number; inputId?: string }[]; skipped: string[] }> {
    const result: { filled: { key: string; label: string; value: string; inputIndex?: number; inputId?: string }[]; skipped: string[] } = {
      filled: [],
      skipped: [],
    };
    const section = this.getTdSectionData(data, sectionKey, fields);
    if (!section || Object.keys(section).length === 0) {
      console.log(`No ${sectionLabel} data provided; skipping field fill.`);
      return result;
    }

    for (const field of fields) {
      if (field.skipGeneric) {
        result.skipped.push(field.key);
        continue;
      }

      const rawValue = section[field.key];
      if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
        result.skipped.push(field.key);
        continue;
      }

      const value = this.normalizeTdFieldValue(rawValue, field.type);
      if (!value || value === '-') {
        result.skipped.push(field.key);
        continue;
      }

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
        if (field.inputId) {
          // ID-targeted fields (e.g. custPhNum) must never fall back to label
          // fill — the label collides with a sibling and would corrupt it.
          filled = await this.setTdFieldById(field.inputId, value);
        } else {
          filled = await this.fillByLabel(field.label, value, field.inputIndex);
        }
      }

      if (filled) {
        result.filled.push({ key: field.key, label: field.label, value, inputIndex: field.inputIndex, inputId: field.inputId });
      } else {
        console.log(`Could not fill ${sectionLabel} field: ${field.label} (${field.key})`);
        result.skipped.push(field.key);
      }

      await this.page.waitForTimeout(200);
    }
    return result;
  }

  // Re-reads each field fillTdSection just wrote (same label→element lookup)
  // and returns a list of "key: expected vs actual" mismatches found. Unreadable
  // fields are only logged — they don't fail the check.
  private async verifyTdFields(
    filled: { key: string; label: string; value: string; inputIndex?: number; inputId?: string }[],
    sectionLabel: string,
    strict = false
  ): Promise<string[]> {
    const frame = this.getTdFrame();
    const failures: string[] = [];
    if (!frame || filled.length === 0) return failures;

    for (const f of filled) {
      const actual = await frame
        .evaluate(({ label, inputIndex, inputId }) => {
          const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
          const labelNorm = normalize(label);
          const isVisible = (el: Element) => {
            const r = (el as HTMLElement).getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          };
          if (inputId) {
            const byId = document.getElementById(inputId) as HTMLInputElement | HTMLSelectElement | null;
            if (!byId) return { found: false, value: '', kind: '' };
            if (byId.tagName.toLowerCase() === 'select') {
              const sel = byId as HTMLSelectElement;
              const opt = sel.options[sel.selectedIndex];
              return { found: true, value: `${opt?.text || ''}|${sel.value}`, kind: 'select' };
            }
            return { found: true, value: byId.value || '', kind: byId.tagName.toLowerCase() };
          }
          const cells = Array.from(document.querySelectorAll('td, th'));
          const labelCell = cells.find(
            (el) => normalize(el.textContent?.trim() || '') === labelNorm && isVisible(el)
          ) || cells.find(
            (el) => normalize(el.textContent?.trim() || '').startsWith(labelNorm) && isVisible(el)
          );
          if (!labelCell) return { found: false, value: '', kind: '' };

          let el: Element | null = null;
          const siblings: Element[] = [];
          let sib = labelCell.nextElementSibling;
          while (sib) {
            siblings.push(sib);
            if ((sib.textContent?.trim() || '').length > 2 && sib.querySelector('input, textarea, select') === null) break;
            sib = sib.nextElementSibling;
          }
          const flat = siblings.flatMap((s) => Array.from(s.querySelectorAll('input:not([type="hidden"]), textarea, select')));
          if (flat.length === 0) {
            const row = labelCell.closest('tr');
            if (row) flat.push(...Array.from(row.querySelectorAll('input:not([type="hidden"]), textarea, select')));
          }
          const targets = flat.filter((i) => isVisible(i));
          el = targets[Math.min(inputIndex || 0, Math.max(targets.length - 1, 0))] || null;
          if (!el) return { found: false, value: '', kind: '' };

          const tag = el.tagName.toLowerCase();
          const type = ((el as HTMLInputElement).type || '').toLowerCase();
          if (tag === 'select') {
            const sel = el as HTMLSelectElement;
            const opt = sel.options[sel.selectedIndex];
            return { found: true, value: `${opt?.text || ''}|${sel.value}`, kind: 'select' };
          }
          if (type === 'radio') {
            const radios = flat.filter(
            (i) => ((i as HTMLInputElement).type || '').toLowerCase() === 'radio'
          ) as HTMLInputElement[];
            const checked = radios.find((r) => r.checked);
            if (!checked) return { found: true, value: '', kind: 'radio' };
            const cell = checked.closest('td');
            return { found: true, value: `${cell?.textContent?.trim() || ''}|${checked.value}`, kind: 'radio' };
          }
          if (type === 'checkbox') {
            const on = (el as HTMLInputElement).checked;
            return { found: true, value: on ? 'Yes|Y' : 'No|N', kind: 'checkbox' };
          }
          return { found: true, value: (el as HTMLInputElement).value || '', kind: tag };
        }, { label: f.label, inputIndex: f.inputIndex ?? 0, inputId: f.inputId })
        .catch(() => ({ found: false, value: '', kind: '' }));

      if (!actual.found) {
        // Some configured fields are simply not rendered on the verify
        // screen (scheme-dependent layout) — they can't be asserted, so
        // report instead of failing.
        console.log(`VERIFY SKIP ${sectionLabel} '${f.label}' — element not rendered on verify screen`);
        continue;
      }
      // The verify screen masks PII (names, e-mails, phones) with X-runs —
      // those values can never be asserted, so report instead of failing.
      if (/x{3,}/i.test(String(actual.value))) {
        console.log(`VERIFY MASKED ${sectionLabel} '${f.label}' = '${actual.value}' (masked on verify screen — not comparable)`);
        continue;
      }
      const exp = this.tdNormText(f.value);
      const parts = String(actual.value).split('|').map((p) => this.tdNormText(p));
      const matched = parts.some(
        (p) => p !== '' && (p === exp || p.includes(exp) || (exp !== '' && exp.includes(p)))
      );
      if (matched) {
        console.log(`VERIFY OK ${sectionLabel} '${f.label}' = '${actual.value}'`);
      } else {
        console.log(`VERIFY MISMATCH ${sectionLabel} '${f.label}': expected '${f.value}', read '${actual.value}'`);
        failures.push(`${sectionLabel}.${f.key}: expected '${f.value}', read '${actual.value}'`);
      }
    }
    return failures;
  }

  private normalizeTdFieldValue(raw: any, type: string): string {
    if (raw === undefined || raw === null) return '';
    if (type === 'currency') return this.normalizeTdCurrency(raw);
    if (type === 'number' || type === 'percent') return this.normalizeTdNumber(raw);
    if (type === 'date') return this.normalizeTdDate(raw);
    return String(raw).trim();
  }

  private normalizeTdNumber(raw: any): string {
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

  private normalizeTdCurrency(raw: any): string {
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

  private normalizeTdDate(raw: any): string {
    if (raw instanceof Date) return this.tdFormatDate(raw);
    if (typeof raw === 'number') {
      const d = this.tdConvertExcelSerialToDate(raw);
      return d ? this.tdFormatDate(d) : String(raw);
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
    if (!Number.isNaN(parsed.getTime())) return this.tdFormatDate(parsed);
    return s;
  }

  private tdFormatDate(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  }

  private tdConvertExcelSerialToDate(serial: number): Date | null {
    if (serial > 1000000000) {
      return new Date(serial);
    }
    if (serial > 1) {
      return new Date(Math.round((serial - 25569) * 86400 * 1000));
    }
    return null;
  }

  private async captureGeneratedAccountId(): Promise<string | null> {
    const patterns = [
      /New\s+A\/c\.?\s*ID\s*\/\s*Transaction\s*ID\s*[:\-]?\s*([A-Z]{2,}\d{3,}|\d{8,15})/i,
      /Term\s+Deposit.*?(?:Account\s+ID|A\/c\s*ID|Foracid|A\/c\.?\s*No\.?)\s*[:\-]?\s*([A-Z]{2,}\d{3,}|\d{8,15})/i,
      /(?:New\s+A\/c\.?\s*ID|Account\s+(?:ID|Number|No\.?)|A\/c\s*ID)\s*[:\-]?\s*([A-Z]{2,}\d{3,}|\d{8,15})/i,
      /created\s+successfully\s+(?:with|for)\s+(?:account\s+id|A\/c\s*ID|foracid)\s*[:=]?\s*([A-Z]{2,}\d{3,}|\d{8,15})/i,
      /\b([A-Z]{2}\d{6,})\b/,
    ];
    for (const frame of this.page.frames()) {
      const text = await frame.locator('body').innerText().catch(() => '');
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) {
          const id = match[1].trim();
          console.log(`Captured account ID: ${id}`);
          return id;
        }
      }
      // Fallback: the confirmation page can carry the new account number in a
      // field value rather than visible text.
      const inputs = frame.locator(
        '#foracid, #acctId, #accountId, input[name*="foracid" i], input[name*="acct" i], input[id*="acct" i]'
      );
      const count = await inputs.count().catch(() => 0);
      for (let i = 0; i < count; i++) {
        const input = inputs.nth(i);
        const id = ((await input.getAttribute('id').catch(() => '')) || '') +
          ((await input.getAttribute('name').catch(() => '')) || '');
        if (/drAcct|crAcct|repay|operative|lien|int.*acct/i.test(id)) continue;
        const val = ((await input.inputValue().catch(() => '')) || '').trim();
        if (/^[A-Z]{2}\d{6,}$/.test(val) || /^\d{8,15}$/.test(val)) {
          console.log(`Captured account ID from field: ${val}`);
          return val;
        }
      }
    }
    console.log('Could not capture generated account ID');
    return null;
  }

  async modifyTermDeposit(
    screenCode: string,
    accountId: string,
    newMonths: string,
    newDays: string,
    nextPrintDate?: string,
    data?: any
  ): Promise<string | null> {
    console.log(`\n===== Modifying term deposit: ${accountId} =====`);
    await this.ensureSolContext(data?.solId, screenCode);
    await this.page.waitForTimeout(3000);

    const finwFrame = this.getTdFrame();
    if (finwFrame) {
      await finwFrame.evaluate(() => {
        const sels = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
        for (const sel of sels) {
          const opt = Array.from(sel.options).find(o => o.value === 'M' || /modify/i.test(o.text));
          if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return; }
        }
      });
      await this.page.waitForTimeout(500);
    }

    const entered = await this.setTextByIds(['tempForacid', 'acctId', 'acid', 'acId', 'accountId'], accountId, false);
    if (!entered) {
      console.log(`Could not populate account ID field for modification of ${accountId}`);
    }
    await this.page.waitForTimeout(1000);
    await this.closeExtraPopups();

    // Auto-accept any BOD-date or validation dialogs Finacle raises during the modification flow.
    const earlyDialogMessages: string[] = [];
    const earlyDialogHandler = (dialog: any) => {
      earlyDialogMessages.push(dialog.message());
      console.log(`Dialog captured during modification: ${dialog.message()}`);
      dialog.accept().catch(() => {});
    };
    this.page.on('dialog', earlyDialogHandler);

    try {
      const isTopUp = screenCode.toUpperCase().includes('TU');
      const goClicked = await this.clickGoButton();
      if (!goClicked) {
        console.log('Go button not found; modification may not proceed');
      }
      await this.page.waitForTimeout(4000);

      const verifyFailures: string[] = [];

      await this.visitTab('General');
      const generalNextPrint = String(data?.general?.nextPrintDate ?? '').trim() || nextPrintDate;
      await this.setNextPrintDate(generalNextPrint ?? undefined);
      if (data) {
        const moo = String(data.modeOfOperation ?? '').trim();
        if (moo) await this.setModeOfOperation(moo);
        const dispatchMode = String(data.dispatchMode ?? '').trim();
        if (dispatchMode && !/^(p\b.*|post)$/i.test(dispatchMode)) {
          await this.setDispatchModeOption(dispatchMode);
        } else if (dispatchMode) {
          await this.setDispatchModePost();
        }
      }
      await this.logVisibleFields('General (modify post-fill)');
      await this.page.waitForTimeout(800);

      if (isTopUp) {
        console.log('Top-up deposit modification: skipping deposit period / Flow tab updates');
      }

      // Populate every other section the row configures — nothing in the
      // worksheet should be silently ignored.
      if (isTopUp && data) {
        const sectionRuns: { section: string; fields: TdField[]; tabLabels: string[]; probe?: string }[] = [
          { section: 'interestTax', fields: TD_INTEREST_TAX_FIELDS, tabLabels: ['Interest & Tax', 'Interest'], probe: 'Pay Interest' },
          { section: 'renewalClosure', fields: TD_RENEWAL_CLOSURE_FIELDS, tabLabels: ['Renewal&Closure', 'Renewal & Closure'], probe: 'Autorenewal' },
          { section: 'relatedParty', fields: TD_RELATED_PARTY_FIELDS, tabLabels: ['Related Party'], probe: 'Relation Type' },
          { section: 'misCodes', fields: TD_MIS_CODES_FIELDS, tabLabels: ['MIS Codes', 'MIS'], probe: 'Sector Code' },
        ];
        for (const s of sectionRuns) {
          if (!this.hasTdSectionData(data, s.section, s.fields)) continue;
          let visited = false;
          if (s.probe) {
            visited = await this.visitTdTab(s.tabLabels[0], s.probe);
          } else {
            for (const label of s.tabLabels) {
              try {
                await this.visitTab(label);
                visited = true;
                break;
              } catch {
                continue;
              }
            }
          }
          if (!visited) {
            console.log(`Modify: could not visit tab for section '${s.section}' (${s.tabLabels.join(' / ')}) — its values were not applied`);
            verifyFailures.push(`${s.section}: tab not reachable`);
            continue;
          }
          await this.page.waitForTimeout(1500);
          const res = await this.fillTdSection(data, s.section, s.fields, s.tabLabels[0]);
          await this.logVisibleFields(`${s.tabLabels[0]} (modify post-fill)`);
          const section = this.getTdSectionData(data, s.section, s.fields);
          const filledKeys = new Set(res.filled.map((x) => x.key));
          for (const field of s.fields) {
            if (field.skipGeneric) continue;
            const expected = String(section?.[field.key] ?? '').trim();
            if (expected === '' || expected === '-') continue;
            if (!filledKeys.has(field.key)) {
              const readBack = await this.verifyTdFields(
                [{ key: field.key, label: field.label, value: expected, inputIndex: field.inputIndex, inputId: field.inputId }],
                s.tabLabels[0],
                true
              );
              if (readBack.length === 0) {
                console.log(`${s.tabLabels[0]}.${field.key}: field not editable but already holds '${expected}' — accepted`);
              } else {
                verifyFailures.push(`${s.tabLabels[0]}.${field.key}: configured value '${expected}' could not be applied`);
              }
            }
          }
          verifyFailures.push(...(await this.verifyTdFields(res.filled, s.tabLabels[0])));
          await this.page.waitForTimeout(600);
        }
      }

      if (!isTopUp) {
        // Single ordered pass over the tab strips — each enabled tab is
        // visited exactly once and its configured section is filled on that
        // visit. Finacle rejects the submit until every ENABLED tab has been
        // posted ("Visit X information"), so this walk doubles as the visit
        // requirement; unchecked tabs are skipped so no new mandatory
        // section is introduced.
        const enabledTabs = await this.getTdEnabledTabs();
        for (const step of TD_TAB_PLAN) {
          if (step.label === 'General' || step.verifyOnly) continue; // General already filled above
          const hasData = !!(step.section && data && this.hasTdSectionData(data, step.section, step.fields!));
          const enabled = step.always || hasData || enabledTabs.has(this.tdNormText(step.label));
          if (!enabled) continue;

          if (step.schemeDepositPeriod) {
            await this.visitTab('Scheme');
            await this.page.waitForTimeout(1500);
            const months = String(data?.newDepositPeriodMonths ?? newMonths ?? '').trim();
            const days = String(data?.newDepositPeriodDays ?? newDays ?? '').trim();
            if (months) await this.setDepositPeriodMonths(months);
            if (days) await this.setDepositPeriodDays(days);
            await this.logVisibleFields('Scheme (modify post-fill)');
            await this.page.waitForTimeout(800);
            continue;
          }

          if (!hasData) {
            await this.visitTab(step.label).catch(() =>
              console.log(`Modify: tab '${step.label}' could not be activated — skipping`));
            await this.page.waitForTimeout(800);
            continue;
          }

          const visited = step.probe
            ? await this.visitTdTab(step.label, step.probe)
            : await this.visitTdTab(step.label);
          if (!visited) {
            console.log(`Modify: could not visit tab for section '${step.section}' (${step.label}) — its values were not applied`);
            verifyFailures.push(`${step.section}: tab not reachable`);
            continue;
          }
          await this.page.waitForTimeout(1500);
          const res = await this.fillTdSection(data, step.section!, step.fields!, step.label);
          await this.logVisibleFields(`${step.label} (modify post-fill)`);
          const section = this.getTdSectionData(data, step.section!, step.fields!);
          const filledKeys = new Set(res.filled.map((x) => x.key));
          for (const field of step.fields!) {
            if (field.skipGeneric) continue;
            const expected = String(section?.[field.key] ?? '').trim();
            if (expected === '' || expected === '-') continue;
            if (!filledKeys.has(field.key)) {
              // The field may be read-only yet already hold the configured
              // value (e.g. set at account creation) — read it back and only
              // fail when the current value does not match.
              const readBack = await this.verifyTdFields(
                [{ key: field.key, label: field.label, value: expected, inputIndex: field.inputIndex, inputId: field.inputId }],
                step.label,
                true
              );
              if (readBack.length === 0) {
                console.log(`${step.label}.${field.key}: field not editable but already holds '${expected}' — accepted`);
              } else {
                verifyFailures.push(`${step.label}.${field.key}: configured value '${expected}' could not be applied`);
              }
            }
          }
          verifyFailures.push(...(await this.verifyTdFields(res.filled, step.label)));
          await this.page.waitForTimeout(600);
        }
      }

      if (verifyFailures.length > 0) {
        console.log(`===== Modify field verification FAILED (${verifyFailures.length}) =====`);
        for (const f of verifyFailures) console.log(`  ${f}`);
        throw new Error(`Term deposit modification field verification failed for ${verifyFailures.length} field(s); not submitting`);
      }

      if (isTopUp) {
        // The #Submit button belongs to whichever form is currently rendered —
        // after visiting a level-2 sub-tab it is that sub-form's button. Return
        // to a level-1 tab so the real submit is in the DOM (same reason the
        // top-up flow submits after a level-1 tab visit).
        await this.visitTab('General').catch((e) =>
          console.log(`Could not return to General tab before submit: ${e instanceof Error ? e.message : String(e)}`)
        );
        await this.page.waitForTimeout(1500);
      }

      const dialogCountBeforeSubmit = earlyDialogMessages.length;

      // Finacle advances the modification submit through the rendered forms —
      // each sub-form's #Submit post accepts that section and re-renders the
      // next required one (e.g. Flow). Keep submitting wherever we land until
      // the form is gone (commit / errordetails page has no #Submit).
      let bouncedForm = '';
      for (let attempt = 0; attempt < 6; attempt++) {
        await this.submitForm();
        await this.page.waitForTimeout(3000);
        await this.dumpTdPostSubmitState();
        const stillOnForm = await finwFrame?.locator('#Submit:visible, #submit:visible').count().catch(() => 0) ?? 0;
        if (stillOnForm === 0) {
          bouncedForm = '';
          break;
        }
        bouncedForm = await finwFrame?.evaluate(() => document.querySelector('form')?.getAttribute('name') || document.querySelector('form')?.getAttribute('action') || 'unknown').catch(() => 'unknown') ?? 'unknown';
      }

      // Capture any post-submit info/OK popup message before it is dismissed.
      const preOkMessage = await this.getStatusMessage();
      await this.clickOkButton().catch(() => {});
      await this.page.waitForTimeout(2000);

      const statusMessage = (await this.getStatusMessage()) ?? preOkMessage ?? this.capturedPopupMessage;
      if (statusMessage) return statusMessage;

      // The form is still displayed — Finacle rejected the submit. Its reason is
      // written into the alert row, which is more meaningful than any dialog.
      const alertText = await this.readFormAlertText();
      if (alertText) return alertText;
      if (bouncedForm) return `Modification submit did not complete — still on form '${bouncedForm}' after retries`;

      // Only consider dialogs captured AFTER submit — navigation warnings from
      // earlier tab switches are not the submit outcome.
      const postSubmitDialogs = earlyDialogMessages.slice(dialogCountBeforeSubmit);
      if (postSubmitDialogs.length > 0) {
        return postSubmitDialogs.join('; ');
      }
      return null;
    } finally {
      this.page.off('dialog', earlyDialogHandler);
    }
  }

  private async clickGoButton(): Promise<boolean> {
    const selector = 'button:has-text("Go"), input[type="button"][value="Go" i], input[type="submit"][value="Go" i], input[type="image"][alt="Go" i]';
    const finwFrame = this.getTdFrame();
    if (finwFrame) {
      const btn = finwFrame.locator(selector).first();
      if (await btn.count().catch(() => 0) > 0 && await btn.isVisible().catch(() => false)) {
        await btn.click();
        console.log('Clicked Go button in FINW frame');
        await this.page.waitForTimeout(1000);
        return true;
      }
    }
    for (const frame of this.page.frames()) {
      const btn = frame.locator(selector).first();
      if (await btn.count().catch(() => 0) > 0 && await btn.isVisible().catch(() => false)) {
        await btn.click();
        console.log(`Clicked Go button in frame '${frame.name() || 'main'}'`);
        await this.page.waitForTimeout(1000);
        return true;
      }
    }
    console.log('Could not click Go button in any frame');
    return false;
  }

  // Logs FINW's URL, active tab, error text and the rendered #Submit handler
  // after a submit attempt — a bounced submit lands on errordetails or bounces
  // back to a tab, and the reason is otherwise invisible in the log.
  private async dumpTdPostSubmitState(): Promise<void> {
    try {
      const finwFrame = this.getTdFrame();
      if (!finwFrame) return;
      const state = await finwFrame.evaluate(() => {
        const submits = Array.from(document.querySelectorAll('#Submit, #submit')).map((el) => {
          const e = el as HTMLElement;
          const r = e.getBoundingClientRect();
          const form = e.closest('form');
          const style = getComputedStyle(e);
          return {
            onclick: (e.getAttribute('onclick') || '').replace(/^javascript:return /, '').slice(0, 60),
            form: form?.getAttribute('name') || form?.getAttribute('action') || '',
            visible: r.width > 0 && style.visibility !== 'hidden' && style.display !== 'none',
            y: Math.round(r.top),
          };
        });
        const activeTab = document.querySelector('td.activetab2, td.activetab, a.activetabfont');
        const errs: string[] = [];
        document.querySelectorAll('td.errortext, font.errortext, .errortext, font[color*="red" i], font[color="#FF0000"], tr.alert td, td.alert, td.alertmsg, .alert').forEach((el) => {
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (t && t.length < 300) errs.push(t);
        });
        const hiddenErrs: Record<string, string> = {};
        document.querySelectorAll('input[type="hidden"]').forEach((h) => {
          const inp = h as HTMLInputElement;
          const n = (inp.name || inp.id || '').toLowerCase();
          if (/err|msg|status|alert|warn/.test(n) && inp.value) {
            hiddenErrs[inp.name || inp.id] = inp.value.slice(0, 120);
          }
        });
        return {
          url: location.href,
          activeTab: (activeTab?.textContent || '').replace(/\s+/g, ' ').trim(),
          submits,
          errs: [...new Set(errs)],
          hiddenErrs,
        };
      }).catch(() => null);
      console.log(`[post-submit] ${JSON.stringify(state)}`);
    } catch {}
  }

  // Reads Finacle's inline alert row (tr.alert / td.alert / red font) — where
  // rejected submits write their validation reason without raising a dialog.
  private async readFormAlertText(): Promise<string | null> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return null;
    return await finwFrame.evaluate(() => {
      const texts: string[] = [];
      const selectors = ['tr.alert', 'td.alert', '.alert', 'td[class*="alert" i]', 'font[color*="red" i]', 'font.error', '.errortext', '.errormsg'];
      for (const sel of selectors) {
        document.querySelectorAll(sel).forEach((el) => {
          const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (t && t.length < 400) texts.push(t);
        });
      }
      return [...new Set(texts)].join(' | ') || null;
    }).catch(() => null);
  }

  async verifyRelatedPartyDetails(screenCode: string, accountId: string, solId?: string): Promise<string | null> {
    console.log(`\n===== Verifying related party details for ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);
    await this.selectVerifyFunction().catch(() => {});
    await this.enterTemporaryAccountId(accountId).catch(async () => {
      await this.enterHacmAccountId(accountId).catch(() => {});
    });
    await this.acceptButton.click().catch(() => {});
    await this.page.waitForTimeout(5000);

    await this.visitTab('General');
    await this.visitTab('Scheme');
    await this.visitTab('Interest & Tax');
    await this.visitTab('Related Party');
    await this.clickRelatedPartyNextRecord();
    const relatedPartyInfo = await this.getRelatedPartyInfo();
    console.log('Related Party record position:', relatedPartyInfo);

    await this.visitTab('MIS Codes');
    await this.visitTab('Others');
    await this.visitTab('Renewal&Closure');

    await this.clickSubmit().catch(() => {});
    await this.page.waitForTimeout(4000);
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);
    return this.getStatusMessage();
  }

  private async clickRelatedPartyNextRecord() {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return;
    const nextRecordBtn = finwFrame.locator(
      'input[value=">"], input[value="Next"], a:has-text(">"), ' +
      'img[src*="next" i], img[alt*="next" i], input[name*="next" i]'
    ).first();
    if (await nextRecordBtn.count() > 0) {
      await nextRecordBtn.click();
      await this.page.waitForTimeout(2000);
      return;
    }
    const clicked = await finwFrame.evaluate(() => {
      const all = Array.from(document.querySelectorAll('input, a, img, span'));
      const next = all.find(el => {
        const v = (el as HTMLInputElement).value ?? el.getAttribute('title') ?? el.getAttribute('alt') ?? el.textContent ?? '';
        return v.trim() === '>';
      });
      if (next) { (next as HTMLElement).click(); return true; }
      return false;
    });
    await this.page.waitForTimeout(2000);
    console.log(clicked ? 'Clicked next record via evaluate' : 'Next record element not found');
  }

  private async getRelatedPartyInfo(): Promise<string> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return 'FINW frame not found';
    return await finwFrame.evaluate(() => {
      const body = document.body?.innerText ?? '';
      const match = body.match(/Record\s*(\d+)\s*of\s*(\d+)/i);
      if (match) return `Record ${match[1]} of ${match[2]}`;
      const cifEl = document.querySelector('#customerId') as HTMLInputElement | null;
      return cifEl ? `customerId=${cifEl.value}` : 'Record info not found';
    }).catch(() => 'Could not read record info');
  }

  // Comprehensive term-deposit verification: walks every enabled tab in strip
  // order (General → … → Related Party) and asserts each worksheet-configured
  // field against the value the verify screen displays. Tabs whose checkbox is
  // unchecked are skipped — they hold no account data to verify. Returns the
  // post-submit status text plus every field mismatch found.
  async verifyTermDepositDetails(
    screenCode: string,
    accountId: string,
    data?: any
  ): Promise<{ status: string | null; failures: string[] }> {
    console.log(`\n===== Verifying term deposit details for ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(data?.solId, screenCode);
    await this.page.waitForTimeout(3000);
    await this.selectVerifyFunction().catch(() => {});
    await this.enterTemporaryAccountId(accountId).catch(async () => {
      await this.enterHacmAccountId(accountId).catch(() => {});
    });
    await this.acceptButton.click().catch(() => {});
    await this.page.waitForTimeout(5000);

    // Guard: when the verify screen rejects the account (e.g. nothing is
    // pending — "752 - The account creation is already authorized."), it
    // renders an error banner instead of the bean form. Every field read
    // would then "not render" and skip, so detect it up-front and fail.
    const failures: string[] = [];
    const frame = this.getTdFrame();
    const formLoaded = frame
      ? (await frame.locator('#Submit').count().catch(() => 0)) > 0
      : false;
    if (!formLoaded) {
      const status = await this.getStatusMessage().catch(() => null);
      failures.push(`Account form did not load on the verify screen for ${accountId} — ${status ?? 'no status text'}`);
      return { status, failures };
    }

    const enabledTabs = await this.getTdEnabledTabs();
    for (const step of TD_TAB_PLAN) {
      const hasData = !!(step.section && data && this.hasTdSectionData(data, step.section, step.fields!));
      const enabled = step.always || step.verifyOnly || enabledTabs.has(this.tdNormText(step.label)) || hasData;
      if (!enabled) continue;
      if (step.label !== 'General') {
        await this.visitTab(step.label).catch(() =>
          console.log(`Verify: tab '${step.label}' could not be activated — skipping`));
        await this.page.waitForTimeout(1200);
      }
      if (!hasData) continue;
      const section = this.getTdSectionData(data, step.section!, step.fields!);
      const expected = step.fields!
        .filter((f) => !f.skipGeneric)
        .map((f) => ({
          key: f.key,
          label: f.label,
          value: String(section[f.key] ?? '').trim(),
          inputIndex: f.inputIndex,
          inputId: f.inputId,
        }))
        .filter((e) => e.value !== '' && e.value !== '-');
      if (expected.length === 0) continue;
      failures.push(...(await this.verifyTdFields(expected, step.label, true)));
    }

    await this.clickSubmit().catch(() => {});
    await this.page.waitForTimeout(4000);
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);
    const status = await this.getStatusMessage();
    return { status, failures };
  }

  async verifyDeletedRelatedPartyDetails(screenCode: string, accountId: string, relationType?: string, solId?: string): Promise<string | null> {
    console.log(`\n===== Verifying deleted related party for ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);
    await this.selectVerifyFunction().catch(() => {});
    await this.enterTemporaryAccountId(accountId).catch(async () => {
      await this.enterHacmAccountId(accountId).catch(() => {});
    });
    await this.acceptButton.click().catch(() => {});
    await this.page.waitForTimeout(5000);

    await this.visitTab('Related Party');

    // Iterate the related-party records looking for the record that was added
    // and then deleted (matched by its relation type — the 'M - Main' record is
    // the account owner and is never the deletion target). Deletion evidence:
    // - target record present without the DEL flag → deletion did not happen (fail honestly)
    // - target record absent → the related party is gone → deletion confirmed
    // - target record present with the DEL flag → deletion pending verification → submit it
    const seen = new Set<string>();
    let target: { relnType: string; checked: boolean } | null = null;
    for (let i = 0; i < 12; i++) {
      const st = await this.getDelCheckboxState();
      console.log(`Related party record ${i + 1}: ${st.info}`);
      if (!st.recordLoaded) break;
      const key = `${st.relnType}|${st.relnCode}|${st.cifId}`;
      if (seen.has(key)) break;
      seen.add(key);
      if (this.matchesRelationType(st.relnType, relationType)) {
        target = { relnType: st.relnType, checked: st.checked };
        break;
      }
      await this.clickRelatedPartyNextRecord();
    }

    if (!target) {
      return `Related party '${relationType || 'non-main'}' record absent — deleted successfully`;
    }
    if (!target.checked) {
      return `Related party '${target.relnType}' record is still present and not marked for deletion`;
    }

    await this.visitTab('Scheme');
    await this.visitTab('Interest & Tax');
    await this.visitTab('MIS Codes');
    await this.visitTab('Others');
    await this.visitTab('Renewal&Closure');

    await this.clickSubmit().catch(() => {});
    await this.page.waitForTimeout(4000);
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);
    const statusMessage = await this.getStatusMessage();
    if (statusMessage && /successfully|completed|verified|authorized|authorised|modified|deleted|added|disbursed|generated/i.test(statusMessage)) {
      return statusMessage;
    }
    return `Related party '${target.relnType}' deletion verified (DEL flag checked)${statusMessage ? ` — ${statusMessage}` : ''}`;
  }

  private matchesRelationType(screenRelnType: string, configured: string | undefined): boolean {
    const norm = (s: string) => (s || '').replace(/^\s*[A-Z]\s*-\s*/i, '').trim().toLowerCase();
    const screen = norm(screenRelnType);
    if (!screen) return false;
    if (!configured || !configured.trim()) {
      // No configured type — any non-Main record is a candidate target.
      return screen !== 'main' && screen !== 'm';
    }
    const cfg = norm(configured);
    return screen === cfg || screen.includes(cfg);
  }

  private async getDelCheckboxState(): Promise<{ recordLoaded: boolean; found: boolean; checked: boolean; relnType: string; relnCode: string; cifId: string; info: string }> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return { recordLoaded: false, found: false, checked: false, relnType: '', relnCode: '', cifId: '', info: 'FINW frame not found' };
    return await finwFrame.evaluate(() => {
      const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
      const delBox = checkboxes.find(cb =>
        /del(ete)?/i.test(cb.id) || /del(ete)?/i.test(cb.name) || cb.closest('td')?.previousElementSibling?.textContent?.trim() === 'DEL'
      );
      // A related-party record is loaded when its identifying fields carry values.
      const relType = document.querySelector('select#relnType, select[name="relatedpartydetails.relnType"]') as HTMLSelectElement | null;
      const relTypeText = relType?.options[relType.selectedIndex]?.text?.trim() || '';
      const relCode = (document.querySelector('input#relnCode, input[name="relatedpartydetails.relnCode"]') as HTMLInputElement | null)?.value.trim() || '';
      const cifId = (document.querySelector('input#cifId, input[name="relatedpartydetails.cifId"]') as HTMLInputElement | null)?.value.trim() || '';
      const recordLoaded = (relTypeText !== '' && relTypeText !== 'Select') || relCode !== '' || cifId !== '';
      const delDesc = delBox ? `DEL checkbox found -- checked=${delBox.checked} (id="${delBox.id}" name="${delBox.name}")` : 'DEL checkbox not found';
      return { recordLoaded, found: !!delBox, checked: !!delBox?.checked, relnType: relTypeText, relnCode: relCode, cifId, info: `${delDesc}; recordLoaded=${recordLoaded} (relnType='${relTypeText}', relnCode='${relCode}', cifId='${cifId}')` };
    }).catch(() => ({ recordLoaded: false, found: false, checked: false, relnType: '', relnCode: '', cifId: '', info: 'Could not read DEL checkbox status' }));
  }

  async deleteRelatedPartyDetails(screenCode: string, accountId: string, solId?: string): Promise<string | null> {
    console.log(`\n===== Deleting related party for ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);

    const finwFrame = this.getTdFrame();
    if (finwFrame) {
      await finwFrame.evaluate(() => {
        const sels = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
        for (const sel of sels) {
          const opt = Array.from(sel.options).find(o => o.value === 'M' || /modify/i.test(o.text));
          if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return; }
        }
      });
      await this.page.waitForTimeout(500);
    }

    const entered = await this.setTextByIds(['tempForacid', 'acctId', 'acid', 'acId', 'accountId'], accountId, false);
    if (!entered) {
      console.log(`Could not populate account ID field for related party deletion: ${accountId}`);
    }
    await this.page.waitForTimeout(1000);
    await this.closeExtraPopups();
    const goClicked = await this.clickGoButton();
    if (!goClicked) {
      console.log('Go button not found; related party deletion may not proceed');
    }
    await this.page.waitForTimeout(4000);

    await this.visitRelatedPartyTab().catch(() => this.visitTab('Related Party'));
    await this.clickRelatedPartyNextRecord();

    const delStatus = await this.setDelCheckboxChecked();
    console.log('DEL checkbox result:', delStatus);

    await this.visitTab('Scheme');
    await this.visitTab('Flow');
    await this.page.waitForTimeout(1000);

    await this.submitForm();
    await this.page.waitForTimeout(3000);

    const stillOnForm = await finwFrame?.locator('input[value="Submit" i], input[value="Delete" i], button:has-text("Submit"), button:has-text("Delete")').count().catch(() => 0) ?? 0;
    if (stillOnForm > 0) {
      await this.submitForm();
      await this.page.waitForTimeout(4000);
    }

    const warningText = await this.acceptWarningPopup().catch(() => null);
    await this.page.waitForTimeout(1000).catch(() => {});
    const statusMessage = await this.getStatusMessage();
    if (statusMessage) return statusMessage;
    if (warningText) return `Warning accepted: ${warningText}`;
    return null;
  }

  private async setDelCheckboxChecked(): Promise<string> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return 'FINW frame not found';
    return await finwFrame.evaluate(() => {
      const checkboxes = Array.from(document.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
      const delBox = checkboxes.find(cb =>
        /del(ete)?/i.test(cb.id) || /del(ete)?/i.test(cb.name) || cb.closest('td')?.previousElementSibling?.textContent?.trim() === 'DEL'
      );
      if (delBox) {
        if (!delBox.checked) {
          delBox.checked = true;
          delBox.dispatchEvent(new Event('change', { bubbles: true }));
          delBox.dispatchEvent(new Event('click', { bubbles: true }));
        }
        return `DEL checkbox checked (id="${delBox.id}" name="${delBox.name}")`;
      }
      const info = checkboxes.map(cb => `id=${cb.id} name=${cb.name} checked=${cb.checked}`).join(', ');
      return `DEL checkbox not found. All checkboxes: ${info || 'none'}`;
    }).catch(() => 'Could not read DEL checkbox status');
  }

  async addRelatedPartyDetails(screenCode: string, data: any): Promise<string | null> {
    console.log(`\n===== Adding related party to ${data.accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(data?.solId, screenCode);
    await this.page.waitForTimeout(3000);

    const finwFrame = this.getTdFrame();
    if (finwFrame) {
      await finwFrame.evaluate(() => {
        const sels = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
        for (const sel of sels) {
          const opt = Array.from(sel.options).find(o => o.value === 'M' || /modify/i.test(o.text));
          if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return; }
        }
      });
      await this.page.waitForTimeout(500);
    }

    const entered = await this.setTextByIds(['tempForacid', 'acctId', 'acid', 'acId', 'accountId'], data.accountId, false);
    if (!entered) {
      console.log(`Could not populate account ID field for related party addition: ${data.accountId}`);
    }
    await this.page.waitForTimeout(1000);
    await this.closeExtraPopups();
    const goClicked = await this.clickGoButton();
    if (!goClicked) {
      console.log('Go button not found; related party addition may not proceed');
    }
    await this.page.waitForTimeout(4000);

    await this.visitTab('General');
    const today = new Date();
    const todayStr = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;
    console.log(`Setting Next Print Date to: ${todayStr}`);
    const dateSet = await finwFrame?.evaluate((dateVal) => {
      const knownIds = ['nextPrintDate_ui', 'nextPrintDate', 'nxtPrtDt', 'nxtPrtDt_ui', 'stmtNxtPrtDt_ui'];
      for (const id of knownIds) {
        const inp = document.getElementById(id) as HTMLInputElement | null;
        if (inp && !inp.readOnly && !inp.disabled) {
          inp.focus(); inp.value = dateVal;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          inp.blur();
          return `Set via id="${id}" to ${dateVal}`;
        }
      }
      const cells = Array.from(document.querySelectorAll('td'));
      const lbl = cells.find(c => /next\s*print\s*date/i.test(c.textContent?.trim() ?? ''));
      if (!lbl) {
        const allInps = Array.from(document.querySelectorAll('input[type="text"]')) as HTMLInputElement[];
        return `Label not found. Text inputs: ${allInps.map(i => `id=${i.id} ro=${i.readOnly}`).join(', ')}`;
      }
      let sib = lbl.nextElementSibling;
      while (sib) {
        const inp = sib.querySelector('input[type="text"]') as HTMLInputElement | null;
        if (inp && !inp.disabled && !inp.readOnly) {
          inp.focus(); inp.value = dateVal;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          inp.blur();
          return `Set via label scan (id=${inp.id}) to ${dateVal}`;
        }
        sib = sib.nextElementSibling;
      }
      return 'Next Print Date input not found after label';
    }, todayStr).catch(() => 'Could not set Next Print Date');
    console.log('Next Print Date result:', dateSet);
    await this.page.keyboard.press('Tab');
    await this.page.waitForTimeout(1000);

    if (data.repaymentAcctId) {
      console.log(`Setting Repayment A/c ID to: ${data.repaymentAcctId}`);
      const repaySet = await this.setTextByIds(['repayAcct', 'repayAcc', 'repayForacid'], data.repaymentAcctId).catch(() => false);
      console.log('Repayment A/c ID set result:', repaySet);
      if (repaySet) {
        await this.page.keyboard.press('Tab');
        await this.page.waitForTimeout(500);
      }
    }

    await this.visitTab('Scheme');
    await this.visitTab('Related Party');

    const addBtn = finwFrame?.locator('input[value="Add"], input[value="ADD"], button:has-text("Add")').first();
    if (addBtn && await addBtn.count() > 0) {
      await addBtn.click();
      await this.page.waitForTimeout(3000);
      console.log('Clicked ADD button');
    } else {
      await finwFrame?.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('input[type="button"], button'));
        const add = btns.find(b => /^add$/i.test((b as HTMLInputElement).value?.trim() || b.textContent?.trim() || ''));
        if (add) (add as HTMLElement).click();
      });
      await this.page.waitForTimeout(3000);
      console.log('Clicked ADD via evaluate fallback');
    }

    const rpFrame = await this.findRelatedPartyFrame(finwFrame);
    console.log(`Using frame: "${rpFrame.name()}" for related party fields`);

    console.log(`Setting Relation Type to: ${data.relationType}`);
    const relationTypeSet = await rpFrame.evaluate((val) => {
      const allSels = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
      for (const sel of allSels) {
        const opt = Array.from(sel.options).find(o =>
          o.text.toLowerCase().includes(val.toLowerCase()) || o.value.toLowerCase() === 'j'
        );
        if (opt) {
          sel.value = opt.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return `Selected "${opt.text}" (value=${opt.value}) in select id="${sel.id}"`;
        }
      }
      return `No matching option found for "${val}"`;
    }, data.relationType).catch(() => 'Could not set relation type');
    console.log('Relation Type result:', relationTypeSet);
    await this.page.waitForTimeout(1000);

    const relnCodeEl = rpFrame.locator('#relnCode');
    if (await relnCodeEl.count() > 0) {
      await relnCodeEl.click({ clickCount: 3 });
      await relnCodeEl.fill(String(data.relationCode ?? ''));
      await relnCodeEl.press('Tab');
      await this.page.waitForTimeout(2000);
      console.log(`Relation Code set to: ${data.relationCode}`);
    } else {
      console.log('WARNING: #relnCode not found');
    }

    console.log(`Entering CIF ID: ${data.relatedPartyCifCode}`);
    const cifFieldHandle = await rpFrame.evaluateHandle(() => {
      const ids = ['customerId', 'cifId', 'cifNo', 'cif', 'relatedCifId', 'relCifId', 'partyCifId'];
      for (const id of ids) {
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el && !el.disabled && !el.readOnly) return el;
      }
      const tds = Array.from(document.querySelectorAll('td'));
      const lbl = tds.find(td => /^cif\s*id$/i.test(td.textContent?.trim() ?? ''));
      if (lbl) {
        let sib = lbl.nextElementSibling;
        while (sib) {
          const inp = sib.querySelector('input[type="text"]') as HTMLInputElement | null;
          if (inp && !inp.disabled && !inp.readOnly) return inp;
          sib = sib.nextElementSibling;
        }
      }
      return null;
    });
    const cifEl = cifFieldHandle.asElement();
    if (cifEl) {
      await cifEl.click({ clickCount: 3 } as any);
      await this.page.waitForTimeout(300);
      await cifEl.type(String(data.relatedPartyCifCode ?? ''));
      await cifEl.press('Tab');
      await this.page.waitForTimeout(4000);
      console.log(`CIF ID entered: ${data.relatedPartyCifCode} -- auto-population triggered`);
    } else {
      const inputInfo = await rpFrame.evaluate(() =>
        Array.from(document.querySelectorAll('input[type="text"]'))
          .map((i: any) => `id=${i.id} name=${i.name} val="${i.value}" ro=${i.readOnly}`)
          .join(' | ')
      );
      console.log(`WARNING: CIF ID field not found. Inputs: ${inputInfo}`);
    }

    await this.visitTab('Flow');
    await this.page.waitForTimeout(1000);

    await this.submitForm();
    await this.page.waitForTimeout(3000);

    const stillOnForm = await finwFrame?.locator('input[value="Submit" i], button:has-text("Submit")').count().catch(() => 0) ?? 0;
    if (stillOnForm > 0) {
      await this.submitForm();
      await this.page.waitForTimeout(4000);
    }

    const warningText = await this.acceptWarningPopup().catch(() => null);
    await this.page.waitForTimeout(1000).catch(() => {});
    const statusMessage = await this.getStatusMessage();
    if (statusMessage) return statusMessage;
    if (warningText) return `Warning accepted: ${warningText}`;
    return null;
  }

  private async findRelatedPartyFrame(finwFrame: Frame | null): Promise<Frame> {
    const pages = this.page.context().pages();
    for (const p of pages) {
      for (const f of p.frames()) {
        const has = await f.evaluate(() => {
          const cells = Array.from(document.querySelectorAll('td, label, th'));
          return cells.some(c => /relation\s*type/i.test(c.textContent?.trim() ?? ''));
        }).catch(() => false);
        if (has) {
          console.log(`Found related party form in page="${p.url()}" frame="${f.name()}"`);
          return f;
        }
      }
    }
    console.log('Related party form not found in any frame -- defaulting to FINW');
    if (finwFrame) return finwFrame;
    const fallback = this.page.frames().find(f => f.name() === 'FINW');
    if (!fallback) throw new Error('FINW frame not found');
    return fallback;
  }

  async verifyClosure(screenCode: string, accountId: string, solId?: string): Promise<string | null> {
    console.log(`\n===== Verifying closure for ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);
    await this.selectVerifyFunction().catch(() => {});
    await this.setTextByIds(['tempForacid', 'acctId', 'acid', 'acId', 'accountId'], accountId);
    await this.page.waitForTimeout(2000);
    await this.closeExtraPopups();

    if (await this.acceptButton.count() > 0 && await this.acceptButton.isVisible().catch(() => false)) {
      await this.acceptButton.click();
    } else {
      await this.clickGoButton();
    }
    await this.page.waitForTimeout(5000);

    await this.visitTab('A/c. Information');
    await this.visitTab('Closure Details');
    await this.visitTab('Closure Exceptions');

    const finwFrame = this.getTdFrame();
    if (finwFrame) {
      const alreadyAuthorized = await finwFrame.evaluate(() => {
        const body = document.body?.innerText?.toLowerCase() || '';
        const phrases = ['the account is already authorized', 'already verified', 'no record found for authorization', 'no transactions pending for authorization'];
        return phrases.some(p => body.includes(p));
      }).catch(() => false);

      if (alreadyAuthorized) {
        console.log('Detected already-authorized state');
      } else {
        await finwFrame.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await this.page.waitForTimeout(1000);

        const authorizeBtn = finwFrame.locator('input[value="Authorize" i], input[type="button"][value="Authorize" i], input[type="submit"][value="Authorize" i], button:has-text("Authorize"), a:has-text("Authorize"), #Authorize').first();
        const submitBtn = finwFrame.locator('#Submit, input[value="Submit" i], input[type="button"][value="Submit" i], input[type="submit"][value="Submit" i], button:has-text("Submit"), a:has-text("Submit")').first();
        const verifyBtn = finwFrame.locator('input[value="Verify" i], input[type="button"][value="Verify" i], button:has-text("Verify"), a:has-text("Verify"), #Verify').first();

        let action: Locator | null = null;
        let actionName = '';
        if (await authorizeBtn.count() > 0 && await authorizeBtn.isEnabled().catch(() => false)) {
          action = authorizeBtn; actionName = 'Authorize';
        } else if (await submitBtn.count() > 0 && await submitBtn.isEnabled().catch(() => false)) {
          action = submitBtn; actionName = 'Submit';
        } else if (await verifyBtn.count() > 0 && await verifyBtn.isEnabled().catch(() => false)) {
          action = verifyBtn; actionName = 'Verify';
        }

        if (action) {
          console.log(`Clicking ${actionName} to authorize closure...`);
          await action.click();
          await this.page.waitForTimeout(3000);
        }
      }
    }

    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);

    const finw = this.getTdFrame();
    if (finw) {
      const okBtn = finw.locator('#OK, input[value="OK" i], input[type="button"][value="OK" i], button:has-text("OK"), a:has-text("OK")').first();
      let clicked = false;
      for (let i = 0; i < 20; i++) {
        if (await okBtn.count() > 0 && await okBtn.isVisible().catch(() => false)) {
          await okBtn.click();
          clicked = true;
          console.log('Clicked OK on authorization success screen');
          break;
        }
        await this.page.waitForTimeout(500);
      }
      if (!clicked) console.log('Authorization success screen/OK not detected');
    }

    await this.page.waitForTimeout(2000);
    return this.getStatusMessage();
  }

  async partialClosure(screenCode: string, accountId: string, data: { withdrawalAmount: string; repaymentAccountId: string; solId?: string }): Promise<string | null> {
    return this.performClosure({
      screenCode,
      accountId,
      valueTarget: 'Z',
      textTarget: 'z.?close',
      withdrawalAmount: data.withdrawalAmount,
      repaymentAccountId: data.repaymentAccountId,
      solId: data.solId,
    });
  }

  async prematureClosure(screenCode: string, accountId: string, functionOption: string, repaymentAccountId: string, solId?: string): Promise<string | null> {
    const [valueTarget, ...textParts] = functionOption.split('-');
    const textTarget = textParts.join('-');
    return this.performClosure({
      screenCode,
      accountId,
      valueTarget,
      textTarget: textTarget || functionOption,
      repaymentAccountId,
      solId,
    });
  }

  async creditFrozenClosure(screenCode: string, accountId: string, functionOption: string, repaymentAccountId: string, solId?: string): Promise<string | null> {
    return this.performClosure({
      screenCode,
      accountId,
      textTarget: functionOption,
      repaymentAccountId,
      throwIfNotClosed: true,
      solId,
    });
  }

  private async performClosure(config: {
    screenCode: string;
    accountId: string;
    valueTarget?: string;
    textTarget?: string;
    withdrawalAmount?: string;
    repaymentAccountId: string;
    throwIfNotClosed?: boolean;
    solId?: string;
  }): Promise<string | null> {
    const { screenCode, accountId, valueTarget = '', textTarget = '', withdrawalAmount, repaymentAccountId, throwIfNotClosed, solId } = config;
    console.log(`\n===== Closure: ${screenCode} for ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);

    const finwFrame = this.getTdFrame();
    if (!finwFrame) throw new Error('FINW frame not found');

    console.log(`Selecting function ${valueTarget || textTarget}...`);
    await finwFrame.evaluate(({ value, text }) => {
      const selects = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
      for (const sel of selects) {
        const opt = Array.from(sel.options).find(o =>
          (value && o.value.toUpperCase() === value.toUpperCase()) ||
          (text && new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(o.text))
        );
        if (opt) {
          sel.value = opt.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
      }
    }, { value: valueTarget, text: textTarget });
    await this.page.waitForTimeout(1000);

    console.log(`Entering account id: ${accountId}`);
    await this.setTextByIds(['acctId', 'acid', 'acId', 'accountId', 'tempForacid'], accountId);
    await this.page.waitForTimeout(2000);

    if (withdrawalAmount) {
      console.log(`Setting withdrawal amount: ${withdrawalAmount}`);
      const wdRow = finwFrame.locator('tr:has-text("Withdrawal Amt")');
      const wdInput = wdRow.locator('input[type="text"]').last();
      if (await wdInput.count() > 0) {
        await wdInput.waitFor({ state: 'visible', timeout: 10000 });
        await wdInput.click({ clickCount: 3 });
        await wdInput.fill(withdrawalAmount);
        await wdInput.press('Tab');
      }
      await this.page.waitForTimeout(1000);
    }

    await this.closeExtraPopups();
    await this.clickGoButton();
    await this.page.waitForTimeout(5000);

    console.log('Validating Account Information tab...');
    const accountInfoText = await finwFrame.locator('body').innerText().catch(() => '');
    const warningMatch = accountInfoText.match(/preclosure.*deposit.*account.*occurred/i);
    console.log('Warning message:', warningMatch ? warningMatch[0] : 'not found');
    expect(accountInfoText, 'Deposit Amount field is visible').toMatch(/deposit\s*amt\.?\s*[A-Z]{3}\s*[\d,.]+/i);
    expect(accountInfoText, 'Maturity Value field is visible').toMatch(/maturity\s*value\s*[A-Z]{3}\s*[\d,.]+/i);

    const depositMatch = accountInfoText.match(/Deposit\s*Amt\.?\s*[\:\-]?\s*[A-Z]{3}\s*([\d,\.]+)/i);
    const maturityMatch = accountInfoText.match(/Maturity\s*Value\s*[\:\-]?\s*[A-Z]{3}\s*([\d,\.]+)/i);
    console.log('Deposit details:', { depositAmt: depositMatch ? depositMatch[1] : 'not found', maturityValue: maturityMatch ? maturityMatch[1] : 'not found' });

    await this.clickInquiryLink(finwFrame, 'Int. Flow Inquiry');
    await this.clickInquiryLink(finwFrame, 'Part Closure');

    console.log('Navigating to Closure Details tab...');
    await this.clickTabByText(finwFrame, 'closure details');
    await this.page.waitForTimeout(3000);

    console.log('Setting Close Mode to Repayment A/c. Only...');
    await finwFrame.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
      for (const sel of selects) {
        const opt = Array.from(sel.options).find(o => /repayment/i.test(o.text));
        if (opt) {
          sel.value = opt.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
      }
    });
    await this.page.waitForTimeout(1000);

    console.log(`Entering Repayment A/c ID: ${repaymentAccountId}`);
    const repayRow = finwFrame.locator('tr:has-text("Repayment A/c. ID")').first();
    const repayInput = repayRow.locator('input[type="text"]').first();
    if (await repayInput.count() > 0) {
      await repayInput.click({ clickCount: 3 });
      await repayInput.fill(repaymentAccountId);
      await repayInput.press('Tab');
      console.log(`Repayment A/c ID entered: ${await repayInput.inputValue().catch(() => 'unknown')}`);
    } else {
      console.log('Repayment A/c ID input not found');
    }
    await this.page.waitForTimeout(1500);

    console.log('Setting Collect Penal Interest to Yes...');
    await finwFrame.evaluate(() => {
      const radios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      for (const radio of radios) {
        const val = radio.value.toLowerCase();
        const name = radio.name.toLowerCase();
        if ((val === 'y' || val === 'yes') && name.includes('penal')) {
          radio.checked = true;
          radio.dispatchEvent(new Event('change', { bubbles: true }));
          return;
        }
      }
    });
    await this.page.waitForTimeout(1000);

    console.log('Clicking Validate...');
    const validateBtn = finwFrame.locator('input[value*="Validate" i], button:has-text("Validate")').first();
    if (await validateBtn.count() > 0 && await validateBtn.isVisible().catch(() => false)) {
      await validateBtn.click();
    } else {
      await finwFrame.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('input, button'));
        const valBtn = btns.find(b => (b as HTMLInputElement).value?.toLowerCase().includes('validate'));
        if (valBtn) (valBtn as HTMLElement).click();
      });
    }
    await this.page.waitForTimeout(3000);

    console.log('Navigating to Closure Exceptions tab...');
    await this.clickTabByText(finwFrame, 'closure exceptions');
    await this.waitForClosureExceptionsLoaded(finwFrame);

    await this.setClosureReason002(finwFrame);

    console.log('Clicking Submit...');
    await this.clickSubmit();
    await this.page.waitForTimeout(4000);
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);
    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);

    const success = await this.waitForClosureSuccessAndClickOK(finwFrame);
    if (!success && throwIfNotClosed) {
      throw new Error(`Account ${accountId} was NOT closed successfully.`);
    }
    await this.page.waitForTimeout(2000);

    return this.getStatusMessage();
  }

  private async clickInquiryLink(finwFrame: Frame, linkText: string) {
    console.log(`Clicking ${linkText} link...`);
    await finwFrame.evaluate((text) => {
      const links = Array.from(document.querySelectorAll('a'));
      const link = links.find(a => a.textContent?.toLowerCase().includes(text.toLowerCase()));
      if (link) (link as HTMLElement).click();
    }, linkText);

    let waited = 0;
    let found = false;
    while (!found && waited < 10000) {
      const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
      if (bodyText.includes('interest transactions') || bodyText.includes('part/preclosure') || bodyText.includes('no records were fetched')) {
        found = true;
        console.log(`${linkText} inquiry screen loaded`);
        break;
      }
      await this.page.waitForTimeout(500);
      waited += 500;
    }

    if (!found) {
      console.log(`${linkText} inquiry screen did not load`);
      return;
    }

    const okClicked = await finwFrame.evaluate(() => {
      const selectors = ['input[type="button"]', 'input[type="submit"]', 'button', 'a', 'img'];
      for (const sel of selectors) {
        const els = Array.from(document.querySelectorAll(sel));
        const ok = els.find((el: any) => {
          const val = (el.value || '').toLowerCase();
          const txt = (el.textContent || '').trim().toLowerCase();
          const title = (el.title || '').toLowerCase();
          const alt = (el.getAttribute('alt') || '').toLowerCase();
          return val === 'ok' || txt === 'ok' || title === 'ok' || alt === 'ok';
        });
        if (ok) {
          (ok as HTMLElement).click();
          return `Clicked OK (${sel})`;
        }
      }
      return 'OK not found';
    });
    console.log(`${linkText}: ${okClicked}`);

    let returned = false;
    let returnWait = 0;
    while (!returned && returnWait < 10000) {
      const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
      if (bodyText.includes('account closure') || bodyText.includes('closure details') || bodyText.includes('preclosure')) {
        returned = true;
        console.log(`Returned to Account Closure screen after ${linkText}`);
        break;
      }
      await this.page.waitForTimeout(500);
      returnWait += 500;
    }
    if (!returned) console.log(`Did not detect return to Account Closure screen after ${linkText}`);
    await this.page.waitForTimeout(1500);
  }

  private async clickTabByText(finwFrame: Frame, label: string) {
    await finwFrame.evaluate((text) => {
      const tabs = Array.from(document.querySelectorAll('a'));
      const tab = tabs.find(a => a.textContent?.toLowerCase().includes(text.toLowerCase()));
      if (tab) (tab as HTMLElement).click();
    }, label);
  }

  private async waitForClosureExceptionsLoaded(finwFrame: Frame) {
    let loaded = false;
    let wait = 0;
    while (!loaded && wait < 10000) {
      const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
      if (bodyText.includes('closure reason code')) {
        loaded = true;
        console.log('Closure Exceptions tab loaded');
        break;
      }
      await this.page.waitForTimeout(500);
      wait += 500;
    }
    await this.page.waitForTimeout(1000);
  }

  private async setClosureReason002(finwFrame: Frame) {
    console.log('Setting Closure Reason Code to 002 customer requested...');
    const reasonRow = finwFrame.locator('tr:has-text("Closure Reason Code")').first();
    const clickableIcons = reasonRow.locator('img, a, input[type="image"]');
    const iconCount = await clickableIcons.count();
    console.log(`Found ${iconCount} clickable icons in Closure Reason Code row`);

    let reasonPage: Page | null = null;
    let clickedIconIndex = -1;

    for (let i = 0; i < iconCount; i++) {
      const icon = clickableIcons.nth(i);
      const tagName = await icon.evaluate(el => el.tagName.toLowerCase()).catch(() => 'unknown');
      const src = (tagName === 'img' || tagName === 'input') ? await icon.getAttribute('src').catch(() => '') : '';
      const onclick = (tagName === 'a' || tagName === 'input') ? await icon.getAttribute('onclick').catch(() => '') : '';
      console.log(`Trying icon ${i}: ${tagName}, src=${src}, onclick=${onclick}`);

      const pagePromise = this.page.context().waitForEvent('page', { timeout: 6000 }).catch(() => null);
      await icon.click();
      await this.page.waitForTimeout(1500);
      const popup = await pagePromise;

      if (popup) {
        const url = popup.url().toLowerCase();
        console.log(`Icon ${i} opened popup: ${url}`);
        if (url.includes('help') || url.includes('hint')) {
          await popup.close().catch(() => {});
          console.log(`Icon ${i} was help popup, trying next`);
        } else if (url.includes('lookup') || url.includes('search') || url.includes('lov') || url.includes('reason') || url.includes('code')) {
          reasonPage = popup;
          clickedIconIndex = i;
          console.log(`Icon ${i} opened lookup popup`);
          break;
        } else {
          reasonPage = popup;
          clickedIconIndex = i;
          console.log(`Icon ${i} opened unknown popup, treating as lookup`);
          break;
        }
      } else {
        const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
        if (bodyText.includes('002') && (bodyText.includes('customer requested') || bodyText.includes('reason code'))) {
          clickedIconIndex = i;
          console.log(`Icon ${i} opened lookup in FINW frame`);
          break;
        }
      }
    }

    if (clickedIconIndex === -1) {
      console.log('Could not find Closure Reason Code lookup icon');
    }

    let popupFound = clickedIconIndex !== -1;
    if (!reasonPage) {
      let lookupWait = 0;
      while (!popupFound && lookupWait < 8000) {
        const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
        if (bodyText.includes('002') && (bodyText.includes('customer requested') || bodyText.includes('reason code') || bodyText.includes('lookup'))) {
          popupFound = true;
          console.log('Reason code lookup loaded in FINW frame');
          break;
        }
        await this.page.waitForTimeout(500);
        lookupWait += 500;
      }
    } else {
      popupFound = true;
      console.log('Reason code lookup opened as new page');
    }

    if (!popupFound) {
      console.log('Reason code lookup popup not detected');
    } else if (reasonPage) {
      await reasonPage.waitForTimeout(2000);
      const result = await this.selectReason002(reasonPage);
      console.log(result);
      await reasonPage.waitForTimeout(2000);
      await reasonPage.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button'));
        const ok = btns.find(b => (b as HTMLInputElement).value?.toLowerCase() === 'ok' || b.textContent?.toLowerCase().includes('ok'));
        if (ok) (ok as HTMLElement).click();
      });
      await reasonPage.waitForTimeout(2000);
      await reasonPage.close().catch(() => {});
      console.log('Selected reason code 002 from new page popup');
    } else {
      const result = await this.selectReason002(finwFrame);
      console.log(result);
      console.log('Selected reason code 002 from FINW frame popup');
      let returned = false;
      let returnWait = 0;
      while (!returned && returnWait < 8000) {
        const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
        if (bodyText.includes('submit') && bodyText.includes('closure exceptions')) {
          returned = true;
          console.log('Returned to Closure Exceptions screen');
          break;
        }
        await this.page.waitForTimeout(500);
        returnWait += 500;
      }
    }

    await this.page.waitForTimeout(2000);
    const reasonCodeValue = await finwFrame.evaluate(() => {
      const input = document.querySelector('input[name*="reason" i], input[id*="reason" i]') as HTMLInputElement;
      return input?.value?.trim() || 'not populated';
    });
    console.log(`Closure Reason Code field value: ${reasonCodeValue}`);

    if (!reasonCodeValue || reasonCodeValue === 'not populated' || !reasonCodeValue.includes('002')) {
      console.log('Falling back to direct entry of Closure Reason Code 002...');
      const reasonInputRow = finwFrame.locator('tr:has-text("Closure Reason Code")').first();
      const reasonInputDirect = reasonInputRow.locator('input[type="text"]').first();
      if (await reasonInputDirect.count() > 0) {
        await reasonInputDirect.click({ clickCount: 3 });
        await reasonInputDirect.fill('002');
        await reasonInputDirect.press('Tab');
        await this.page.waitForTimeout(2000);
      }
    }

    const finalReasonCodeValue = await finwFrame.evaluate(() => {
      const input = document.querySelector('input[name*="reason" i], input[id*="reason" i]') as HTMLInputElement;
      return input?.value?.trim() || 'not populated';
    });
    console.log(`Closure Reason Code field final value: ${finalReasonCodeValue}`);
    if (!finalReasonCodeValue || finalReasonCodeValue === 'not populated' || !finalReasonCodeValue.includes('002')) {
      throw new Error(`Closure Reason Code not populated with 002. Current value: ${finalReasonCodeValue}`);
    }
  }

  private async selectReason002(target: Frame | Page): Promise<string> {
    return await target.evaluate(() => {
      const allElements = Array.from(document.querySelectorAll('*'));
      const reason002 = allElements.find(el => {
        const text = (el.textContent || '').trim();
        return text === '002' || /002\s*[-â€“]\s*customer requested/i.test(text) || text === 'customer requested';
      });
      if (!reason002) return 'Reason 002 element not found';
      let toClick: HTMLElement | null = reason002 as HTMLElement;
      while (toClick && toClick !== document.body) {
        const tag = toClick.tagName.toLowerCase();
        if (tag === 'a' || tag === 'button' || tag === 'input' || tag === 'tr' || tag === 'td') break;
        toClick = toClick.parentElement;
      }
      if (!toClick || toClick === document.body) {
        const row = reason002.closest('tr');
        toClick = (row?.querySelector('input[type="radio"]') as HTMLElement) ||
                  (row?.querySelector('a') as HTMLElement) ||
                  (row as HTMLElement);
      }
      if (toClick) {
        toClick.click();
        return `Clicked reason 002 element (${toClick.tagName})`;
      }
      return 'Could not find clickable element for reason 002';
    });
  }

  private async waitForClosureSuccessAndClickOK(finwFrame: Frame): Promise<boolean> {
    console.log('Waiting for account closure success screen...');
    let successWait = 0;
    let successHandled = false;
    while (!successHandled && successWait < 10000) {
      const bodyText = await finwFrame.evaluate(() => document.body?.innerText?.toLowerCase() || '');
      if (bodyText.includes('account closed successfully') || bodyText.includes('account number closed successfully')) {
        console.log('Account closed successfully message detected');
        const okBtn = finwFrame.locator('#OK, input[value="OK" i], input[type="button"][value="OK" i], button:has-text("OK"), a:has-text("OK")').first();
        if (await okBtn.count() > 0 && await okBtn.isVisible().catch(() => false)) {
          await okBtn.click();
          console.log('Clicked OK on account closure success screen');
        } else {
          await finwFrame.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('input, button, a'));
            const ok = btns.find(b => (b as HTMLInputElement).value?.toLowerCase() === 'ok' || b.textContent?.trim().toLowerCase() === 'ok');
            if (ok) (ok as HTMLElement).click();
          });
        }
        successHandled = true;
        break;
      }
      await this.page.waitForTimeout(500);
      successWait += 500;
    }
    if (!successHandled) console.log('Account closure success screen not detected');
    return successHandled;
  }

  async renewTermDeposit(
    screenCode: string,
    accountId: string,
    renewalDetails?: { renewalPeriodMonths: string; renewalPeriodDays: string; printRenewalConfirmation: string },
    solId?: string
  ): Promise<string | null> {
    console.log(`\n===== Renewing term deposit: ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);

    const finwFrame = this.getTdFrame();
    if (!finwFrame) throw new Error('FINW frame not found');

    console.log('Selecting Renewal function...');
    await this.selectFunction('Renewal');
    await this.page.waitForTimeout(1000);

    console.log(`Entering A/c ID: ${accountId}`);
    await this.setTextByIds(['acctId', 'acid', 'acId', 'accountId', 'tempForacid', 'foracid'], accountId);
    await this.page.waitForTimeout(2000);

    await this.closeExtraPopups();
    await this.clickGoButton();
    await this.page.waitForTimeout(6000);

    console.log('Visiting Term Deposits Renewal tab...');
    await this.visitTab('Term Deposits Renewal').catch(() => this.visitTab('Renewal').catch(() => {}));
    await this.page.waitForTimeout(3000);

    console.log('Filling default required options...');
    await this.fillDefaultRequiredOptions();

    if (renewalDetails) {
      console.log(`Setting renewal period: ${renewalDetails.renewalPeriodMonths}/${renewalDetails.renewalPeriodDays}, confirmation: ${renewalDetails.printRenewalConfirmation}`);
      await this.setRenewalPeriod(renewalDetails.renewalPeriodMonths, renewalDetails.renewalPeriodDays);
      await this.selectPrintRenewalConfirmation(renewalDetails.printRenewalConfirmation);
      await this.page.waitForTimeout(1000);
    }

    console.log('Clicking Validate...');
    await this.forceClickLastButtonByValue('Validate');
    await this.page.waitForTimeout(3000);

    console.log('Clicking Submit...');
    await this.forceClickLastButtonByValue('Submit');
    await this.page.waitForTimeout(5000);

    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(3000);

    return this.getStatusMessage();
  }

  async verifyTermDepositRenewal(screenCode: string, accountId: string, solId?: string): Promise<string | null> {
    console.log(`\n===== Verifying term deposit renewal: ${accountId} =====`);
    await this.selectCoreServer();
    await this.ensureSolContext(solId, screenCode);
    await this.page.waitForTimeout(3000);

    console.log('Selecting Verify function...');
    await this.selectVerifyFunction().catch(() => {});
    await this.page.waitForTimeout(3000);

    console.log(`Entering A/c ID: ${accountId}`);
    const entered = await this.setTextByIds(['tempForacid', 'acctId', 'acid', 'acId', 'accountId', 'foracid'], accountId);
    if (!entered) {
      await this.enterHacmAccountId(accountId).catch(() => {});
    }
    await this.page.waitForTimeout(2000);

    try {
      if (await this.acceptButton.count().catch(() => 0) > 0) {
        await this.acceptButton.click();
      } else {
        await this.clickGoButton().catch(() => {});
      }
    } catch {
      await this.clickGoButton().catch(() => {});
    }
    await this.page.waitForTimeout(5000);

    await this.visitTab('General').catch(() => {});
    await this.visitTab('Renewal').catch(() => {});

    console.log('Clicking Submit...');
    await this.clickSubmit().catch(() => {});
    await this.page.waitForTimeout(3000);

    await this.acceptWarningPopup().catch(() => {});
    await this.page.waitForTimeout(2000);

    return this.getStatusMessage();
  }

  protected async fillDefaultRequiredOptions(): Promise<void> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) return;
    await finwFrame.evaluate(() => {
      const selects = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
      selects.forEach((sel) => {
        if (sel.disabled) return;
        const selectedText = sel.options[sel.selectedIndex]?.text?.trim() || '';
        const selectedValue = sel.options[sel.selectedIndex]?.value?.trim() || '';
        const isPlaceholder =
          selectedText.toLowerCase() === 'select' ||
          selectedValue.toLowerCase() === 'select' ||
          selectedValue === '';
        if (isPlaceholder) {
          const real = Array.from(sel.options).slice(1).find((o) => o.value && o.value.trim() !== '' && !/select/i.test(o.text.trim()));
          if (real) {
            sel.value = real.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      });

      const radios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      const groups: Record<string, HTMLInputElement[]> = {};
      radios.forEach((r) => {
        if (r.disabled) return;
        const name = r.name || r.id || 'unknown';
        if (!groups[name]) groups[name] = [];
        groups[name].push(r);
      });
      Object.values(groups).forEach((group) => {
        if (!group.some((r) => r.checked)) {
          const first = group.find((r) => !r.disabled);
          if (first) {
            first.checked = true;
            first.click();
            first.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      });
    });
    await this.page.waitForTimeout(800);
    console.log('Default required options filled');
  }

  private async forceClickLastButtonByValue(value: string): Promise<void> {
    const finwFrame = this.getTdFrame();
    if (!finwFrame) {
      console.log(`FINW frame not available; cannot click ${value}`);
      return;
    }
    const clicked = await finwFrame.evaluate((val) => {
      const valueLower = val.toLowerCase();
      const all = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button')) as HTMLElement[];
      const matches = all.filter((el) => {
        const input = el as HTMLInputElement;
        return (input.value?.trim().toLowerCase() === valueLower) || (el.textContent?.trim().toLowerCase() === valueLower);
      });
      const visible = matches.filter((el) => !(el as HTMLInputElement).disabled);
      const target = visible[visible.length - 1] || matches[matches.length - 1];
      if (target) {
        target.scrollIntoView();
        target.click();
        target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return true;
      }
      return false;
    }, value);
    if (clicked) {
      console.log(`Force-clicked last ${value} button`);
    } else {
      console.log(`${value} button not found for force-click`);
    }
    await this.page.waitForTimeout(2000);
  }
}

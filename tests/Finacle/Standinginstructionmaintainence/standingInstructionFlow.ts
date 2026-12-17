import { Page } from '@playwright/test';
import { STANDING_INSTRUCTION_TEST_DATA } from '../../config/excelTestData';
import { getSharedValue } from '../../helpers/sharedState';
import { SavingsBankAccountPage } from '../../pages/SavingsBankAccountPage';

export function findStandingInstructionScenario(operation: string, menuOption?: string): any {
  const rows = STANDING_INSTRUCTION_TEST_DATA.standingInstructionTestData ?? [];
  const op = operation.toLowerCase();
  return rows.find((s: any) => {
    const func = String(s.function || s.data?.function || '').toLowerCase();
    const name = String(s.name || '').toLowerCase();
    const matchesOp = func === op || func.includes(op) || name.includes(op);
    if (!matchesOp) return false;

    const rowMenuOption = String(s.menuOption || s.data?.menuOption || 'HSSIM').toLowerCase();
    if (menuOption) {
      return rowMenuOption === menuOption.toLowerCase();
    }
    // When no menu option is supplied, default to HSSIM so existing HSSIM specs
    // are not polluted by HSIM rows that use the same function names.
    return rowMenuOption !== 'hsim';
  }) ?? (menuOption ? { data: { menuOption } } : { data: {} });
}

function resolveStandingInstructionId(scenario: any): string {
  const data = scenario?.data ?? {};
  const instanceNumber = String(
    process.env.INSTANCE || scenario?.instance || data?.instance || '1'
  );

  const direct =
    data.standingInstructionId ||
    data.upstreamOutput ||
    data.siSerialNumber ||
    scenario?.standingInstructionId ||
    scenario?.upstreamOutput;
  if (direct) return String(direct).trim();

  const sharedInstance = getSharedValue<string>(
    (state: any) => state?.standinginstructions?.instances?.[instanceNumber]?.standingInstructionId
  );
  if (sharedInstance) return sharedInstance.trim();

  const sharedGlobal = getSharedValue<string>('standingInstructionId');
  if (sharedGlobal) return sharedGlobal.trim();

  return '';
}

async function executeHsimScenario(
  page: Page,
  scenario: any,
  operation: 'Add' | 'Modify' | 'Cancel' | 'Verify' | 'Delete' | string
): Promise<{ statusMessage: string | null; siNumber: string | null }> {
  const siPage = new SavingsBankAccountPage(page);
  const data = scenario.data ?? {};

  const functionText = String(data.function || operation);
  const op = functionText.toLowerCase();
  const isAdd = op === 'add' || op.startsWith('a -') || op.includes('add');
  const isModify = op === 'modify' || op.startsWith('m -') || op.includes('modify');
  const isVerify = op === 'verify' || op.startsWith('v -') || op.includes('verify');
  const isDataFill = isAdd || isModify;

  const getValue = (value: any, defaultValue?: any) =>
    isAdd ? (value || defaultValue) : value;

  // Step 1: Select core server and navigate to HSIM.
  console.log('Selecting Core Server...');
  await siPage.selectCoreServer();

  const menuOption = String(data.menuOption || 'HSIM');
  console.log(`Ensuring SOL context ${data.solId || '(not provided)'} before opening ${menuOption}...`);
  await siPage.ensureSolContext(data.solId, menuOption);
  await page.waitForTimeout(3000);
  await siPage.captureSiScreen(`HSIM ${operation} - Function screen before input`);

  // Step 2: Select the required function and (for non-Add) enter existing SI serial.
  console.log(`Selecting Function (${functionText})...`);
  await siPage.selectSiDropdown(functionText);
  await page.waitForTimeout(1000);

  if (!isAdd) {
    const existingSi = resolveStandingInstructionId(scenario);
    if (!existingSi) {
      throw new Error(`Existing Standing Instructions Srl. No. is required for ${operation}`);
    }
    console.log(`Entering Standing Instructions Srl. No.: ${existingSi}`);
    await siPage.enterSiSerialNumber(existingSi);
  }
  await siPage.captureSiScreen(`HSIM ${operation} - Function screen after input`);

  console.log('Clicking Go button...');
  await siPage.clickGo();
  await page.waitForTimeout(3000);

  // Step 3: Header Details tab.
  console.log('Visiting Header Details tab...');
  await siPage.visitLoanTab('Header Details');
  await siPage.logVisibleFields(`HSIM ${operation} - Header Details`);
  await siPage.captureSiScreen(`HSIM ${operation} - Header Details before filling`);

  if (isDataFill) {
    console.log('Filling Header Details...');
    await siPage.setSiType(getValue(data.siType, 'customer'));
    await siPage.setSiSolId(getValue(data.solId, ''));
    await siPage.setSiCifId(getValue(data.cifCode, ''));
    await siPage.selectSiOptionById('siFreqType', getValue(data.siFreqType, 'Monthly'));
    await siPage.selectSiOptionById('siFreqStartDD', getValue(data.siFreqStartDD, '01'));
    await siPage.selectSiOptionById('siFreqHldyStat', getValue(data.siFreqHldyStat, 'S - Skip'));
    await siPage.selectSiOptionById('siFreqCalBase', getValue(data.siFreqCalBase, 'Gregorian'));
    await siPage.selectSiDropdown(getValue(data.executionTime, 'Before Change'));

    const appDate = await siPage.getApplicationDate();
    const nextExecDate = isAdd
      ? (data.nextExecutionDate || appDate || '01-01-2027')
      : data.nextExecutionDate;
    await siPage.setSiNextExecutionDate(nextExecDate);

    await siPage.setSiFlag('holiday', getValue(data.validateCcyHoliday, 'No'));
    await siPage.setSiFlag('autopost', getValue(data.autopost, 'Yes'));
    await siPage.setSiFlag('carry forward', getValue(data.carryFrwdIfFailed, 'Yes'));
    await siPage.setSiAcceptanceEvent(data.acceptanceEvent);
    await siPage.setSiHeaderDebitAccountId(getValue(data.headerDebitAccountId, '') || (isAdd ? data.debitAccount : ''));
  }
  await siPage.captureSiScreen(`HSIM ${operation} - Header Details after filling`);

  // Step 4: SubInstruction Details tab.
  console.log('Visiting SubInstruction Details tab...');
  await siPage.visitSiInstructionDetails();
  await page.waitForTimeout(2000);
  await siPage.logVisibleFields(`HSIM ${operation} - SubInstruction Details`);
  await siPage.captureSiScreen(`HSIM ${operation} - SubInstruction Details before filling`);

  if (isDataFill || isVerify) {
    if (isAdd) {
      // Debit leg
      await siPage.captureSiScreen(`HSIM ${operation} - Debit leg before filling`);
      await siPage.fillSiSubInstructionRow({
        amountIndicator: getValue(data.amountIndicator, 'F - Fixed'),
        partTransactionType: getValue(data.debitPartTransactionType || data.partTransactionType, 'Dr.'),
        currency: getValue(data.debitCurrency || data.currency, 'BMD'),
        fixedAmount: getValue(data.debitAmount || data.amount, '50'),
      });
      await siPage.captureSiScreen(`HSIM ${operation} - Debit leg after filling`);
      await siPage.openSiPartTranDetails();
      await siPage.captureSiScreen(`HSIM ${operation} - Debit Part Transaction Details before filling`);
      await siPage.fillSiPartTranDetail({
        accountId: getValue(data.debitAccount, ''),
        amountType: getValue(data.amountType, 'F - FIXED'),
        amount: getValue(data.debitAmount || data.amount, '50'),
        intent: getValue(data.debitIntent || data.intent, '999'),
        particulars: getValue(data.debitParticulars || data.particulars, ''),
        collectFee: getValue(data.debitCollectFees || data.collectFees, 'No'),
        advancePayment: getValue(data.debitAdvancePayment || data.advancePayment, 'No'),
      });
      await siPage.captureSiScreen(`HSIM ${operation} - Debit Part Transaction Details after filling`);
      await siPage.clickHsimAccept();

      // Credit leg
      await siPage.clickSiAdd();
      await siPage.captureSiScreen(`HSIM ${operation} - Credit leg before filling`);
      await siPage.fillSiSubInstructionRow({
        amountIndicator: getValue(data.amountIndicator, 'F - Fixed'),
        partTransactionType: getValue(data.creditPartTransactionType || data.partTransactionType, 'Cr.'),
        currency: getValue(data.creditCurrency || data.currency, 'BMD'),
        fixedAmount: getValue(data.creditAmount || data.amount, '50'),
      });
      await siPage.captureSiScreen(`HSIM ${operation} - Credit leg after filling`);
      await siPage.openSiPartTranDetails();
      await siPage.captureSiScreen(`HSIM ${operation} - Credit Part Transaction Details before filling`);
      await siPage.fillSiPartTranDetail({
        accountId: getValue(data.creditAccount, ''),
        amountType: getValue(data.amountType, 'F - FIXED'),
        amount: getValue(data.creditAmount || data.amount, '50'),
        intent: getValue(data.creditIntent || data.intent, '999'),
        particulars: getValue(data.creditParticulars || data.particulars, ''),
        collectFee: getValue(data.creditCollectFees || data.collectFees, 'No'),
        advancePayment: getValue(data.creditAdvancePayment || data.advancePayment, 'No'),
      });
      await siPage.captureSiScreen(`HSIM ${operation} - Credit Part Transaction Details after filling`);
      await siPage.clickHsimAccept();
    } else if (isModify) {
      const fillModifyLeg = async (type: 'debit' | 'credit') => {
        const account = type === 'debit'
          ? (data.debitAccount || data.headerDebitAccountId)
          : data.creditAccount;
        const partTranType = type === 'debit'
          ? getValue(data.debitPartTransactionType || data.partTransactionType, 'Dr.')
          : getValue(data.creditPartTransactionType || data.partTransactionType, 'Cr.');
        const currency = type === 'debit'
          ? getValue(data.debitCurrency || data.currency, 'BMD')
          : getValue(data.creditCurrency || data.currency, 'BMD');
        const amount = type === 'debit'
          ? getValue(data.debitAmount || data.amount, '150')
          : getValue(data.creditAmount || data.amount, '150');
        const intent = type === 'debit'
          ? getValue(data.debitIntent || data.intent, '999')
          : getValue(data.creditIntent || data.intent, '999');
        const particulars = type === 'debit'
          ? getValue(data.debitParticulars || data.particulars, '')
          : getValue(data.creditParticulars || data.particulars, '');
        const collectFee = type === 'debit'
          ? getValue(data.debitCollectFees || data.collectFees, 'No')
          : getValue(data.creditCollectFees || data.collectFees, 'No');
        const advancePayment = type === 'debit'
          ? getValue(data.debitAdvancePayment || data.advancePayment, 'No')
          : getValue(data.creditAdvancePayment || data.advancePayment, 'No');

        let selected = false;
        if (account) {
          selected = await siPage.selectSiPartTranRowByAccount(String(account));
        }
        if (!selected) {
          selected = await siPage.selectSiPartTranRowByType(type);
        }
        if (!selected) {
          console.warn(`Could not select ${type} part-tran record for modify; skipping leg`);
          return false;
        }

        await siPage.captureSiScreen(`HSIM ${operation} - ${type} leg before filling`);
        await siPage.fillSiSubInstructionRow({
          amountIndicator: getValue(data.amountIndicator, 'F - Fixed'),
          partTransactionType: partTranType,
          currency,
          fixedAmount: amount,
        });
        await siPage.captureSiScreen(`HSIM ${operation} - ${type} leg after filling`);

        // Open the SI Part Transaction Details section/popup so the per-leg
        // detail fields (A/c. ID, Amt. Type, Intent, Particulars, Collect Fee,
        // Advance Payment) are rendered and can be filled.
        await siPage.openSiPartTranDetails();
        await siPage.captureSiScreen(`HSIM ${operation} - ${type} Part Transaction Details before filling`);

        const currentState = await siPage.getSiPartTranState();
        const detailAccountId = getValue(account, '') || currentState.accountId || '';

        await siPage.fillSiPartTranDetail({
          accountId: detailAccountId,
          amountType: getValue(data.amountType, 'F - FIXED'),
          amount,
          intent,
          particulars,
          collectFee,
          advancePayment,
        });
        await siPage.captureSiScreen(`HSIM ${operation} - ${type} Part Transaction Details after filling`);

        const clickedBtn = await siPage.clickSiUpdatePartTran();
        console.log(`Modify ${type} leg saved via button:`, clickedBtn);
        return true;
      };

      await fillModifyLeg('debit');
      if (await siPage.isOnSiInstructionDetails()) {
        await fillModifyLeg('credit');
      } else if (await siPage.isOnSiSubInstructionList()) {
        console.log('Modify Submit advanced to Sub Instruction List after debit; credit leg will be handled separately if needed');
      } else {
        await siPage.visitSiInstructionDetails();
        if (await siPage.isOnSiInstructionDetails()) {
          await fillModifyLeg('credit');
        }
      }
    } else if (isVerify) {
      const verifyLeg = async (type: 'debit' | 'credit') => {
        const account = type === 'debit'
          ? (data.debitAccount || data.headerDebitAccountId)
          : data.creditAccount;

        let selected = false;
        if (account) {
          selected = await siPage.selectSiPartTranRowByAccount(String(account));
        }
        if (!selected) {
          selected = await siPage.selectSiPartTranRowByType(type);
        }
        if (!selected) {
          console.warn(`Could not select ${type} part-tran record for verify; skipping leg`);
          return false;
        }

        // Verify is read-only: visit the detail form and return without saving.
        await siPage.captureSiScreen(`HSIM ${operation} - ${type} leg before details`);
        await siPage.openSiPartTranDetails();
        await siPage.captureSiScreen(`HSIM ${operation} - ${type} Part Transaction Details visited`);
        await siPage.clickSiBackButton();
        console.log(`Verify ${type} leg visited and returned via Back`);
        return true;
      };

      await verifyLeg('debit');
      if (await siPage.isOnSiInstructionDetails()) {
        await verifyLeg('credit');
      } else if (await siPage.isOnSiSubInstructionList()) {
        console.log('Verify advanced to Sub Instruction List after debit; credit leg will be handled separately if needed');
      } else {
        await siPage.visitSiInstructionDetails();
        if (await siPage.isOnSiInstructionDetails()) {
          await verifyLeg('credit');
        }
      }
    }
  }

  // Step 5: Sub Instruction List tab and Submit.
  console.log('Visiting Sub Instruction List tab...');
  await siPage.visitSiSubInstructionList();
  await siPage.captureSiScreen(`HSIM ${operation} - Sub Instruction List before submit`);
  const submitButtonText = data.submitButtonText || 'Submit';
  console.log(`Clicking ${submitButtonText} button for HSIM ${operation}...`);
  await siPage.clickButtonByText(submitButtonText);
  await siPage.acceptWarningPopup();
  await siPage.logScreenMessages();

  const statusMessage = await siPage.getStatusMessage();
  console.log('Exact status message:', statusMessage);
  await siPage.captureSiScreen(`HSIM ${operation} - Result after submit`);

  let siNumber: string | null = null;
  if (isAdd) {
    siNumber = await siPage.getGeneratedSiNumber();
    console.log(`=== HSIM ADD STANDING INSTRUCTION NUMBER: ${siNumber} ===`);
  }

  return { statusMessage, siNumber };
}

/**
 * Executes a standing-instruction maintenance scenario: Add, Modify, Cancel or Delete.
 *
 * The exact function text (e.g. "A - Add", "M - Modify", "X - Cancel") is read
 * from `data.function` so the calling Excel/FlowConfig can drive it.  For
 * non-Add operations the existing Standing Instructions Srl. No. is read from
 * `data.standingInstructionId` / `data.upstreamOutput` / `data.siSerialNumber`.
 *
 * Instruction-detail part-transactions are data-driven: any Excel column that
 * follows the `debit<Field>` / `credit<Field>` convention (or is a common field
 * such as `amount`, `currency`, `amountType`) is picked up and applied, so
 * future business changes do not need code changes.
 *
 * When `data.menuOption` is `HSIM`, the flow delegates to `executeHsimScenario`
 * which uses the HSIM tab labels (`Header Details`, `SubInstruction Details`,
 * `Sub Instruction List`) and per-leg Accept/Submit behaviour.
 */
export async function executeStandingInstructionScenario(
  page: Page,
  scenario: any,
  operation: 'Add' | 'Modify' | 'Cancel' | 'Delete' | string
): Promise<{ statusMessage: string | null; siNumber: string | null }> {
  const siPage = new SavingsBankAccountPage(page);
  const data = scenario.data ?? {};

  if (String(data.menuOption || 'HSSIM').toUpperCase() === 'HSIM') {
    return executeHsimScenario(page, scenario, operation);
  }

  const isAdd = operation.toLowerCase() === 'add';
  const isModify = operation.toLowerCase() === 'modify';
  const isDataFill = isAdd || isModify;

  // For Add, apply sensible defaults when Excel leaves a field blank.
  // For Modify, use only the values explicitly supplied in Excel so existing
  // SI data is not overwritten by defaults.
  const getValue = (value: any, defaultValue?: any) =>
    isAdd ? (value || defaultValue) : value;

  // Step 1: Select core server and navigate to HSSIM.
  console.log('Selecting Core Server...');
  await siPage.selectCoreServer();

  const menuOption = data.menuOption || 'HSSIM';
  console.log(`Ensuring SOL context ${data.solId || '(not provided)'} before opening ${menuOption}...`);
  await siPage.ensureSolContext(data.solId, menuOption);
  await page.waitForTimeout(3000);
  await siPage.captureSiScreen(`HSSIM ${operation} - Function screen before input`);

  // Step 2: Select the required function and (for non-Add) enter existing SI serial.
  const functionText = data.function || operation;
  console.log(`Selecting Function (${functionText})...`);
  await siPage.selectSiDropdown(functionText);
  await page.waitForTimeout(1000);

  if (!isAdd) {
    const existingSi = resolveStandingInstructionId(scenario);
    if (!existingSi) {
      throw new Error(`Existing Standing Instructions Srl. No. is required for ${operation}`);
    }
    console.log(`Entering Standing Instructions Srl. No.: ${existingSi}`);
    await siPage.enterSiSerialNumber(existingSi);
  }
  await siPage.captureSiScreen(`HSSIM ${operation} - Function screen after input`);

  console.log('Clicking Go button...');
  await siPage.clickGo();
  await page.waitForTimeout(3000);

  // Step 3: Header details tab.
  console.log('Visiting Header details tab...');
  await siPage.visitLoanTab('Header', 'header');
  await siPage.logVisibleFields(`HSSIM ${operation} - Header details`);
  await siPage.captureSiScreen(`HSSIM ${operation} - Header Details before filling`);

  if (isDataFill) {
    console.log('Filling Header Details...');
    await siPage.setSiType(getValue(data.siType, 'customer'));
    await siPage.setSiSolId(getValue(data.solId, ''));
    await siPage.setSiCifId(getValue(data.cifCode, ''));
    await siPage.selectSiOptionById('siFreqType', getValue(data.siFreqType, 'Monthly'));
    await siPage.selectSiOptionById('siFreqStartDD', getValue(data.siFreqStartDD, '01'));
    await siPage.selectSiOptionById('siFreqHldyStat', getValue(data.siFreqHldyStat, 'S - Skip'));
    await siPage.selectSiOptionById('siFreqCalBase', getValue(data.siFreqCalBase, 'Gregorian'));
    await siPage.selectSiDropdown(getValue(data.executionTime, 'Before Change'));
    await siPage.setSiNextExecutionDate(data.nextExecutionDate);
    await siPage.setSiFlag('holiday', getValue(data.validateCcyHoliday, 'No'));
    await siPage.setSiFlag('autopost', getValue(data.autopost, 'Yes'));
    await siPage.setSiFlag('carry forward', getValue(data.carryFrwdIfFailed, 'Yes'));
    await siPage.setSiAcceptanceEvent(data.acceptanceEvent);
    await siPage.setSiFlag('collect charges for modification', getValue(data.collectChargesForModification, 'No'));
    await siPage.setSiHeaderDebitAccountId(getValue(data.headerDebitAccountId, '') || (isAdd ? data.debitAccount : ''));

    await siPage.setSiText([], data.standingInstructionsPriority, 'Standing Instructions Priority');
    await siPage.setSiText([], data.executionGroup, 'Execution Group');
    await siPage.fillSiDateByLabel('Suspend Start Date', data.suspendStartDate);
    await siPage.setSiFlag('resume after suspension', getValue(data.resumeAfterSuspension, 'Yes'));
    await siPage.fillSiDateByLabel('End Date', data.endDate);
    await siPage.fillSiDateByLabel('Suspended Till', data.suspendedTill);
    await siPage.setSiFlag('del if not posted', getValue(data.delTransactionIfNotPosted, 'No'));
    await siPage.setSiFlag('auto suspend', getValue(data.autosuspend, 'No'));
    await siPage.setSiText([], data.carryForwardMaxTimes, 'Carry Forward Max. Times');
    await siPage.fillSiDateByLabel('Last Suspend Revoke Date', data.lastSuspendRevokeDate);
    await siPage.setSiText([], data.revokeSuspendEvent, 'Revoke Suspend Event');
    await siPage.setSiText([], data.failureEvent, 'Failure Event');
    await siPage.setSiText([], data.executionEvent, 'Execution Event');
    await siPage.setSiText([], data.modificationEvent, 'Modification Event');
    await siPage.setSiText([], data.feeExchangeRateCode, 'Fee Exchange Rate Code');
    await siPage.setSiText([], data.executionConditionAccountId, 'A/c. ID');
    await siPage.setSiDropdownByLabel('A/c. Balance Indicator', data.executionConditionBalanceIndicator);
    await siPage.setSiRadioByLabel('A/c. Balance', getValue(data.executionConditionBalance, 'None'));
    await siPage.setSiText([], data.headerFreeCode1, 'Free Code 1');
    await siPage.setSiText([], data.headerFreeCode2, 'Free Code 2');
    await siPage.setSiText([], data.headerFreeCode3, 'Free Code 3');
    await siPage.setSiText([], data.siNotes, 'Notes');
    await siPage.setSiText([], data.closureNotes, 'Closure Notes');
  }
  await siPage.captureSiScreen(`HSSIM ${operation} - Header Details after filling`);

  // Step 4: Instruction Details tab.
  console.log('Visiting Instruction Details tab...');
  await siPage.visitLoanTab('Instruction', 'instruction');
  await page.waitForTimeout(3000);
  await siPage.logVisibleFields(`HSSIM ${operation} - Instruction Details`);
  await siPage.captureSiScreen(`HSSIM ${operation} - Instruction Details before filling`);

  // Field map for Instruction Details part-transactions.
  // Common fields (amount, currency, amountType) apply to both debit and credit
  // rows. Per-row fields use the debit*/credit* prefix convention, so future
  // Excel columns are picked up automatically.
  const PART_TRAN_FIELDS = [
    { key: 'Account', label: 'A/c. ID', setter: 'account', common: false },
    { key: 'Currency', label: 'CCY', setter: 'currency', common: true },
    { key: 'AmountType', label: 'Amt. Type', setter: 'select', selectId: 'mAmtType', common: true },
    { key: 'Amount', label: 'Amt.', setter: 'amount', common: true },
    { key: 'CollectFees', label: 'Collect Fees', setter: 'collectFees', common: false },
    { key: 'AdvancePayment', label: 'Advance Payment', setter: 'checkbox', common: false },
    { key: 'Intent', label: 'Intent', setter: 'text', common: false },
    { key: 'Particulars', label: 'Particulars', setter: 'text', common: false },
    { key: 'RateCode', label: 'Rate Code', setter: 'text', common: false },
    { key: 'CeilingAmount', label: 'Ceiling Amt.', setter: 'text', common: false },
    { key: 'TableCode', label: 'Table Code', setter: 'text', common: false },
    { key: 'RefNo', label: 'Ref. No.', setter: 'text', common: false },
    { key: 'Remarks', label: 'Remarks', setter: 'text', common: false },
    { key: 'ReportCode', label: 'Report Code', setter: 'text', common: false },
    { key: 'CumulativeAmount', label: 'Cumulative Amt.', setter: 'text', common: false },
    // Variable / script amount fields
    { key: 'ScriptName', label: 'File Name', setter: 'text', common: false },
    { key: 'FileName', label: 'File Name', setter: 'text', common: false },
    { key: 'VariableAccount', label: 'A/c. ID', setter: 'text', common: false },
    { key: 'VariableAccountCurrency', label: 'A/c. Currency', setter: 'text', common: false },
    { key: 'VariableAccountSol', label: 'A/c. SOL', setter: 'text', common: false },
    { key: 'VariableAccountShortName', label: 'A/c. Short Name', setter: 'text', common: false },
    { key: 'VariableAccountBalance', label: 'A/c. Balance', setter: 'text', common: false },
    { key: 'VariableBalanceIndicator', label: 'A/c. Balance Indicator', setter: 'select', selectId: 'mVarPtranType', common: false },
    { key: 'VariableExcessShortIndicator', label: 'Excess/Short Ind', setter: 'radio', common: false },
    { key: 'VariableAmountPercentage', label: 'Pcnt.', setter: 'text', common: false },
    { key: 'VariableRoundOffIndicator', label: 'Round Off', setter: 'select', selectId: 'mVarRndOffInd', common: false },
    { key: 'VariableRoundOffPercentage', label: 'Round Off Pcnt.', setter: 'text', common: false },
  ];

  const TEXT_FIELD_CANDIDATES: Record<string, string[]> = {
    Intent: ['mIntent', 'issim.mIntent', 'intent', 'intentRefNo'],
    Particulars: ['mPrcls', 'issim.mPrcls', 'particulars', 'particularsCode'],
    RateCode: ['mRateCode', 'issim.mRateCode', 'rateCode'],
    CeilingAmount: ['mCeilingAmt', 'issim.mCeilingAmt', 'ceilingAmt', 'ceilingAmount'],
    TableCode: ['mTblCode', 'issim.mTblCode', 'tableCode'],
    RefNo: ['mRefNum', 'issim.mRefNum', 'refNum', 'refNo'],
    Remarks: ['mRmks', 'issim.mRmks', 'rmks', 'remarks'],
    ReportCode: ['mRptCode', 'issim.mRptCode', 'reportCode', 'rptCode'],
    CumulativeAmount: ['mCumulativeAmt', 'issim.mCumulativeAmt', 'cumulativeAmt', 'cumulativeAmount'],
    ScriptName: ['mScriptName', 'issim.mScriptName', 'scriptName', 'fileName'],
    FileName: ['mScriptName', 'issim.mScriptName', 'scriptName', 'fileName'],
    VariableAccount: ['mVarAcctNum', 'issim.mVarAcctNum', 'varAcctNum', 'variableAccount'],
    VariableAccountCurrency: ['mVarAcctCrncy', 'issim.mVarAcctCrncy', 'varAcctCrncy', 'variableAccountCurrency'],
    VariableAccountSol: ['mVarAcctSolId', 'issim.mVarAcctSolId', 'varAcctSolId', 'variableAccountSol'],
    VariableAccountShortName: ['mVarAcctShort', 'issim.mVarAcctShort', 'varAcctShort', 'variableAccountShortName'],
    VariableAccountBalance: ['mVarAcctBal', 'issim.mVarAcctBal', 'varAcctBal', 'variableAccountBalance'],
    VariableAmountPercentage: ['mVarAmtPcnt', 'issim.mVarAmtPcnt', 'varAmtPcnt', 'variableAmountPercentage'],
    VariableRoundOffPercentage: ['mVarRndOffPcnt', 'issim.mVarRndOffPcnt', 'varRndOffPcnt', 'variableRoundOffPercentage'],
  };

  const camelKey = (key: string) => key.charAt(0).toLowerCase() + key.slice(1);

  const handledKeys = new Set<string>();
  for (const field of PART_TRAN_FIELDS) {
    for (const p of ['debit', 'credit'] as const) {
      handledKeys.add(`${p}${field.key}`);
    }
    if (field.common) {
      handledKeys.add(camelKey(field.key));
    }
  }

  const resolvePartTranValue = (prefix: 'debit' | 'credit', field: typeof PART_TRAN_FIELDS[0], useDefaults: boolean): any => {
    const prefixed = data[`${prefix}${field.key}`];
    if (prefixed !== undefined && prefixed !== null && String(prefixed).trim() !== '') {
      return prefixed;
    }
    if (field.common) {
      const common = data[camelKey(field.key)];
      if (common !== undefined && common !== null && String(common).trim() !== '') {
        return common;
      }
    }
    if (useDefaults) {
      if (field.key === 'AmountType') return 'F';
      if (field.key === 'CollectFees') return prefix === 'debit' ? 'yes' : 'no';
    }
    return undefined;
  };

  const hasPartTranValue = (prefix: 'debit' | 'credit', field: typeof PART_TRAN_FIELDS[0]): boolean => {
    const v = resolvePartTranValue(prefix, field, false);
    return v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim().toLowerCase() !== 'select';
  };

  const hasAnyPartTranData = (prefix: 'debit' | 'credit'): boolean =>
    PART_TRAN_FIELDS.some((f) => hasPartTranValue(prefix, f));

  const setPartTranField = async (field: typeof PART_TRAN_FIELDS[0], value: any): Promise<void> => {
    if (value === undefined || value === null) return;
    const text = String(value).trim();
    if (text === '' || text.toLowerCase() === 'select') return;

    switch (field.setter) {
      case 'account':
        await siPage.setSiPartAccountId(text);
        break;
      case 'currency':
        await siPage.setSiCurrency(text);
        break;
      case 'amount':
        await siPage.setSiAmount(text);
        break;
      case 'select':
        await siPage.selectSiOptionById(field.selectId || 'mAmtType', text);
        break;
      case 'collectFees':
        await siPage.setSiCollectFees(text.toLowerCase());
        break;
      case 'checkbox':
        await siPage.setSiCheckbox(field.label, text);
        break;
      case 'radio':
        await siPage.setSiRadioByLabel(field.label, text);
        break;
      case 'text':
      default:
        await siPage.setSiText(TEXT_FIELD_CANDIDATES[field.key] || [], text, field.label);
        break;
    }
  };

  const fillPartTranFields = async (prefix: 'debit' | 'credit', useDefaults: boolean): Promise<void> => {
    for (const field of PART_TRAN_FIELDS) {
      handledKeys.add(`${prefix}${field.key}`);
      if (field.common) {
        handledKeys.add(camelKey(field.key));
      }
      const value = resolvePartTranValue(prefix, field, useDefaults);
      await setPartTranField(field, value);
    }

    // Fallback: any other debit/credit-prefixed Excel column is treated as a
    // generic text field. This lets business users add future fields without
    // code changes as long as the column name maps to a visible label.
    for (const [key, value] of Object.entries(data)) {
      if (!key.toLowerCase().startsWith(prefix)) continue;
      if (handledKeys.has(key)) continue;
      if (value === undefined || value === null) continue;
      const text = String(value).trim();
      if (text === '' || text.toLowerCase() === 'select') continue;

      const suffix = key.slice(prefix.length);
      const candidates = [
        `m${suffix}`,
        `issim.m${suffix}`,
        suffix.charAt(0).toLowerCase() + suffix.slice(1),
        key,
      ];
      const label = suffix.replace(/([A-Z])/g, ' $1').trim();
      console.log(`Applying unknown ${prefix} field: ${key} -> ${label}`);
      await siPage.setSiText(candidates, text, label);
    }
  };

  // Add: create new part-transaction records.
  // Modify: update existing part-transaction rows. Rows are selected by account
  // when supplied, otherwise by debit/credit type, so amount/remarks can be
  // modified without resupplying the original account numbers.
  if (isDataFill) {
    if (data.createMemoPadEntry !== undefined && data.createMemoPadEntry !== null && String(data.createMemoPadEntry).trim() !== '') {
      await siPage.setSiFlag('create memo pad entry', getValue(data.createMemoPadEntry, 'No'));
    }
  }

  if (isAdd) {
    console.log('Filling Instruction Details...');

    await siPage.captureSiScreen(`HSSIM ${operation} - Debit leg before filling`);
    await siPage.setSiPartTranType('debit');
    await fillPartTranFields('debit', true);
    await siPage.captureSiScreen(`HSSIM ${operation} - Debit leg after filling`);
    await siPage.clickSiAddPartTran();
    await page.waitForTimeout(2000);

    await siPage.captureSiScreen(`HSSIM ${operation} - Credit leg before filling`);
    await siPage.setSiPartTranType('credit');
    await fillPartTranFields('credit', true);
    await siPage.captureSiScreen(`HSSIM ${operation} - Credit leg after filling`);
  } else if (isModify && (hasAnyPartTranData('debit') || hasAnyPartTranData('credit'))) {
    console.log('Updating existing Instruction Details for Modify...');

    const updatePartTran = async (type: 'debit' | 'credit') => {
      const prefix = type;
      if (!hasAnyPartTranData(prefix)) {
        console.log(`No ${type} part-tran data to update; skipping.`);
        return;
      }

      // Select existing row by account (if supplied) or by debit/credit type.
      // The row selection posts back and reloads the form for that record.
      const account = data[`${prefix}Account`];
      let selected = false;
      if (account) {
        selected = await siPage.selectSiPartTranRowByAccount(String(account));
      }
      if (!selected) {
        selected = await siPage.selectSiPartTranRowByType(type);
      }
      if (!selected) {
        console.warn(`Could not select existing ${type} part-tran row; skipping update.`);
        return;
      }

      // The correct part-tran radio (D/C) is already loaded by the postback.
      await siPage.captureSiScreen(`HSSIM ${operation} - ${type} leg before filling`);
      await fillPartTranFields(prefix, false);
      await page.waitForTimeout(800);
      await siPage.captureSiScreen(`HSSIM ${operation} - ${type} leg after filling`);
    };

    await updatePartTran('debit');
    await updatePartTran('credit');
  }

  // Step 5: Submit.
  await siPage.captureSiScreen(`HSSIM ${operation} - Instruction Details before submit`);
  console.log(`Clicking Submit button for ${operation}...`);
  await siPage.clickButtonByText('Submit');
  await siPage.acceptWarningPopup();
  await siPage.logScreenMessages();

  const statusMessage = await siPage.getStatusMessage();
  console.log('Exact status message:', statusMessage);
  await siPage.captureSiScreen(`HSSIM ${operation} - Result after submit`);

  let siNumber: string | null = null;
  if (isAdd) {
    siNumber = await siPage.getGeneratedSiNumber();
    console.log(`=== ${operation.toUpperCase()} STANDING INSTRUCTION NUMBER: ${siNumber} ===`);
  }

  if (isAdd) {
    console.log('Clicking Accept button...');
    await siPage.clickAccept();
  }

  return { statusMessage, siNumber };
}

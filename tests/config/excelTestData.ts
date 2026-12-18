import * as fs from 'fs';
import * as path from 'path';

import COMMON_DATA from '../../data/common-data.json';
import DEFAULT_SAVINGS_DATA from '../../data/savings-account-test-data.json';
import FLOW7_DATA from '../../data/flow7.json';
import DEFAULT_HPORDM_DATA from './hpordmTestData.json';
import DEFAULT_TERM_DEPOSIT_DATA from './termDepositTestData.json';
import DEFAULT_TOP_UP_DEPOSIT_DATA from './topUpDepositTestData.json';
import DEFAULT_DEMAND_DRAFT_DATA from './demandDraftTestData.json';
import DEFAULT_TRANSFER_DATA from '../../data/transfer-maintenance-test-data.json';

const ROW_KEYS = ['instance', 'flowName', 'name', 'sharedKey', 'menuOption', 'function', 'enabled'];

// Default Finacle screen codes for the Top-Up Deposit flow. These are used when
// the topup_deposits worksheet does not contain a screens column.
const DEFAULT_TOP_UP_SCREENS = {
  create: 'HOAACTU',
  modify: 'HOAACMTU',
  verify: 'HOAACVTU',
  partialClosure: 'HCAACTD',
  partialClosureVerify: 'HCAACVTD',
  prematureClosure: 'HCAACTD',
  prematureClosureVerify: 'HCAACVTD',
  renewal: 'HTDREN',
  renewalVerify: 'HTDREN',
};

function tryParse(v: any): any {
  if (typeof v !== 'string') return v;
  const s = v.trim();
  if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
    try {
      return JSON.parse(s);
    } catch {
      return v;
    }
  }
  return v;
}

function extractList(content: any, key: string): any[] {
  if (content == null) return [];
  if (Array.isArray(content)) return content;
  if (content[key] && Array.isArray(content[key])) return content[key];
  // Do not fall back to an arbitrary array from the object; that risks
  // loading the wrong sheet (e.g. a stale flow-step-data.json) when the
  // requested key is missing.
  return [];
}

function normalizeRow(row: any, defaults: Record<string, any> = {}): any {
  const base: any = {};
  let data: any = {};
  for (const [k, v] of Object.entries(row ?? {})) {
    const parsed = tryParse(v);
    if (ROW_KEYS.includes(k)) {
      base[k] = parsed;
    } else if (k === 'data' && typeof parsed === 'object' && !Array.isArray(parsed) && parsed !== null) {
      data = { ...data, ...parsed };
    } else {
      data[k] = parsed;
    }
  }
  // Copy base keys into data so specs that merge row properties still get identifiers.
  for (const key of ROW_KEYS) {
    if (base[key] !== undefined) data[key] = base[key];
  }
  // Apply defaults for both the base and the data payload.
  for (const [key, value] of Object.entries(defaults)) {
    if (base[key] === undefined) base[key] = value;
    if (data[key] === undefined) data[key] = value;
  }
  return { ...base, data };
}

function normalizeRows(list: any[], defaults: Record<string, any> = {}): any[] {
  return list.map((row) => normalizeRow(row, defaults));
}

const xlsx = require('xlsx');

const workbookCache = new Map<string, any>();

function getTestDataExcelPath(): string {
  return process.env.TEST_DATA_EXCEL_PATH
    ? path.resolve(process.env.TEST_DATA_EXCEL_PATH)
    : path.resolve(__dirname, '../../data/test-data.xlsx');
}

function getWorkbook(filePath: string): any | null {
  if (workbookCache.has(filePath)) {
    return workbookCache.get(filePath);
  }
  try {
    if (!fs.existsSync(filePath)) return null;
    const buffer = fs.readFileSync(filePath);
    const wb = xlsx.read(buffer, { type: 'buffer' });
    workbookCache.set(filePath, wb);
    return wb;
  } catch {
    return null;
  }
}

function getTestDataWorkbook(): any | null {
  return getWorkbook(getTestDataExcelPath());
}

function loadSavingsFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['SavingsAccountData'];
    if (!ws) return null;
    // Read as an array of arrays so duplicate headers (Free Text/Free Code etc.) can be
    // prefixed by the current tab/section. This keeps the suite flexible for future columns.
    const raw = xlsx.utils.sheet_to_json(ws, { defval: '', header: 1 }) as any[][];
    if (raw.length === 0) return [];
    const rawHeaders = raw[0].map((h) => String(h).trim());
    const headers: string[] = [];
    let section = '';
    for (const h of rawHeaders) {
      const hl = h.toLowerCase().replace(/\s+/g, '');
      if (hl.includes('document')) {
        section = 'Document';
      }
      if (hl.includes('occupation') || hl.includes('sectorcode') || hl.includes('subsectorcode') || h.toLowerCase().startsWith('free code')) {
        section = 'MIS';
      }
      const freeFieldMatch = h.match(/^Free (Text|Code)\s+(\d+)$/i);
      if (freeFieldMatch && section) {
        headers.push(`${section} ${h}`);
      } else {
        headers.push(h);
      }
    }
    const rows = raw.slice(1).map((r) => {
      const obj: any = {};
      for (let i = 0; i < headers.length; i++) {
        let v = r[i] ?? '';
        if (typeof v === 'string') v = v.replace(/\s+/g, ' ').trim();
        obj[headers[i]] = v;
      }
      return obj;
    });
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadCurrentFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['CurrentAccountData'];
    if (!ws) return null;
    // Read the sheet as an array of arrays so duplicate headers can be disambiguated.
    const raw = xlsx.utils.sheet_to_json(ws, { defval: '', header: 1 }) as any[][];
    if (raw.length === 0) return [];
    const rawHeaders = raw[0].map((h) => String(h).trim());
    const headers: string[] = [];
    let section = '';
    for (const h of rawHeaders) {
      const hl = h.toLowerCase().replace(/\s+/g, '');
      if (hl.includes('document')) {
        section = 'Document';
      }
      if (hl.includes('occupation') || hl.includes('sectorcode') || hl.includes('subsectorcode') || h.toLowerCase().startsWith('free code')) {
        section = 'MIS';
      }
      // Free Text/Free Code fields exist in multiple tabs, so prefix them by section.
      // This also supports future Free Text/Free Code 3, 4, etc.
      const freeFieldMatch = h.match(/^Free (Text|Code)\s+(\d+)$/i);
      if (freeFieldMatch && section) {
        headers.push(`${section} ${h}`);
      } else {
        headers.push(h);
      }
    }
    const rows = raw.slice(1).map((r) => {
      const obj: any = {};
      for (let i = 0; i < headers.length; i++) {
        let v = r[i] ?? '';
        if (typeof v === 'string') v = v.replace(/\s+/g, ' ').trim();
        obj[headers[i]] = v;
      }
      return obj;
    });
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadTopUpDepositFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['topup_deposits'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadTermDepositsFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['term_deposits'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadHpordmFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['HPORDM'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadRetailLoansFromExcel(): any[] | null {
  try {
    const excelPath = path.resolve(__dirname, '../../data/test-data.xlsx');
    if (!fs.existsSync(excelPath)) return null;
    const wb = xlsx.readFile(excelPath);
    const ws = wb.Sheets['retail_loans'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadDemandDraftFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['demanddraft'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadSection(
  envVar: string | undefined,
  fallback: any,
  sheetKey: string,
  defaults: Record<string, any> = {}
): any[] {
  if (envVar && fs.existsSync(envVar)) {
    const content = JSON.parse(fs.readFileSync(envVar, 'utf8'));
    const envRows = normalizeRows(extractList(content, sheetKey), defaults);
    if (envRows.length > 0) return envRows;
  }
  return normalizeRows(extractList(fallback, sheetKey), defaults);
}

const savingsExcel = loadSavingsFromExcel();
const savingsFallback = process.env.CIF_MOD_FLOW
  ? FLOW7_DATA.savingsAccounts
  : (savingsExcel ?? DEFAULT_SAVINGS_DATA);

const currentModifyVerifyFallback = ((COMMON_DATA.accountVerification as any[]) || [])
  .filter((a: any) => a.type === 'current');
const savingsModifyFallback = ((COMMON_DATA.accountModification as any[]) || [])
  .filter((a: any) => a.type === 'savings');
const savingsModifyVerifyFallback = ((COMMON_DATA.accountVerification as any[]) || [])
  .filter((a: any) => a.type === 'savings');

function loadStandingInstructionsFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['standinginstructions'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function loadInventoryMaintenanceFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['inventorymaintainence'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    const mappedRows = rows.map((r) => {
      const row = { ...r };
      if ('InventoryAlpha' in row && !('inventoryAlpha' in row)) {
        row.inventoryAlpha = row.InventoryAlpha;
        delete row.InventoryAlpha;
      }
      return row;
    });
    return normalizeRows(mappedRows, {
      flowName: 'inventorymaintenance',
      menuOption: 'HIMC',
      enabled: 'Y',
    }).filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

function buildTransferGroups(rows: any[]): { base: any; rows: any[] }[] {
  const groups: { base: any; rows: any[] }[] = [];
  let current: { base: any; rows: any[] } | null = null;
  for (const r of rows) {
    const instance = r.instance != null ? String(r.instance).trim() : '';
    if (instance !== '') {
      if (current) groups.push(current);
      current = { base: r, rows: [r] };
    } else if (current) {
      current.rows.push(r);
    }
  }
  if (current) groups.push(current);
  return groups;
}

function pickExtraFields(row: any, prefix: string, excluded: string[]): Record<string, any> {
  const out: any = {};
  if (!row) return out;
  for (const [k, v] of Object.entries(row)) {
    const kl = String(k).toLowerCase();
    if (kl.startsWith(prefix) && !excluded.includes(kl) && v != null) {
      const s = String(v).trim();
      if (s !== '') out[k] = v;
    }
  }
  return out;
}

function buildTransferDebitsFromRows(rows: any[]): any[] {
  const DEBIT_EXCLUDES = ['debitaccount', 'debitacctid', 'debitamount', 'amount', 'refamount'];
  const CREDIT_EXCLUDES = ['creditaccount', 'creditacctid', 'creditamount', 'amount', 'refamount'];
  const debits: any[] = [];
  for (const r of rows) {
    const debitAccount = String(r.debitAccount || r.debitAcctId || '').trim();
    const creditAccount = String(r.creditAccount || r.creditAcctId || '').trim();
    const debitAmount = r.debitAmount || r.amount || r.refAmount;
    const creditAmount = r.creditAmount || r.amount || r.refAmount;
    if (debitAccount && debitAmount != null && String(debitAmount).trim() !== '') {
      const debitFields = pickExtraFields(r, 'debit', DEBIT_EXCLUDES);
      debits.push({ accountId: debitAccount, amount: String(debitAmount), ...debitFields, credits: [] });
    }
    if (creditAccount && creditAmount != null && String(creditAmount).trim() !== '') {
      if (debits.length === 0) continue;
      const creditFields = pickExtraFields(r, 'credit', CREDIT_EXCLUDES);
      debits[debits.length - 1].credits.push({ accountId: creditAccount, amount: String(creditAmount), ...creditFields });
    }
  }
  return debits;
}

function loadTransferFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['TransferMaintenanceData'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    const groups = buildTransferGroups(rows);
    return groups
      .map((g) => {
        const data: any = {};
        for (const [k, v] of Object.entries(g.base)) {
          if (!ROW_KEYS.includes(k)) data[k] = tryParse(v);
        }
        data.debits = buildTransferDebitsFromRows(g.rows);
        return { ...g.base, data };
      })
      .filter((r: any) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

const currentExcel = loadCurrentFromExcel();
const retailLoansExcel = loadRetailLoansFromExcel();
const standingInstructionExcel = loadStandingInstructionsFromExcel();
const inventoryMaintenanceExcel = loadInventoryMaintenanceFromExcel();
const transferExcel = loadTransferFromExcel();

// Current / savings / transfer account data.
export const CURRENT_ACCOUNT_DATA = loadSection(process.env.STEP_DATA, currentExcel ?? [], 'currentData', {
  flowName: 'currentaccount',
  enabled: 'Y',
});

export const SAVINGS_DATA = loadSection(process.env.STEP_DATA, savingsFallback, 'savingsData', {
  flowName: 'savingsaccount',
  enabled: 'Y',
});

export const CURRENT_MODIFY_VERIFY_DATA = loadSection(process.env.STEP_DATA, currentModifyVerifyFallback, 'currentModifyVerifyData', {
  flowName: 'currentaccountmodify',
  enabled: 'Y',
});

export const SAVINGS_MODIFY_DATA = loadSection(process.env.STEP_DATA, savingsModifyFallback, 'savingsModifyData', {
  flowName: 'savingsaccountmodify',
  enabled: 'Y',
});

export const SAVINGS_MODIFY_VERIFY_DATA = loadSection(process.env.STEP_DATA, savingsModifyVerifyFallback, 'savingsModifyVerifyData', {
  flowName: 'savingsaccountmodify',
  enabled: 'Y',
});

const rawTransferData = loadSection(process.env.STEP_DATA, transferExcel ?? DEFAULT_TRANSFER_DATA, 'transferData', {
  flowName: 'transfermaintenance',
  enabled: 'Y',
});

export const TRANSFER_DATA = (() => {
  if (process.env.TOPUP_FUNDING_CREDIT_ACCOUNTS) {
    const creditAccounts = process.env.TOPUP_FUNDING_CREDIT_ACCOUNTS.split(',').map((s) => s.trim()).filter(Boolean);
    const fundingAmount = process.env.TOPUP_FUNDING_AMOUNT ?? '1000';
    const fundingCcy = process.env.TOPUP_FUNDING_CURRENCY ?? 'BMD';
    const fundingSolId = process.env.TOPUP_FUNDING_SOL_ID ?? '100';
    const fundingDebit = process.env.TOPUP_FUNDING_DEBIT_ACCOUNT;
    const templateRow = rawTransferData[0] ?? { data: {} };
    const templateData: any = templateRow.data ?? {};
    return creditAccounts.map((creditAccount, i) => {
      const data: any = JSON.parse(JSON.stringify(templateData));
      data.testType = 'topUpFunding';
      data.testLabel = `HTM - top-up deposit funding (${creditAccount})`;
      if (fundingCcy) data.currency = fundingCcy;
      if (fundingSolId) data.solId = fundingSolId;
      data.tranTypeSubType = data.tranTypeSubType ?? 'T/CI';
      if (!Array.isArray(data.debits) || data.debits.length === 0) {
        data.debits = [{ accountId: fundingDebit, amount: fundingAmount, credits: [{ accountId: creditAccount, amount: fundingAmount }] }];
      }
      const debit = data.debits[0];
      if (fundingDebit) debit.accountId = fundingDebit;
      debit.amount = fundingAmount;
      if (!Array.isArray(debit.credits) || debit.credits.length === 0) {
        debit.credits = [{ accountId: creditAccount, amount: fundingAmount }];
      }
      debit.credits[0].accountId = creditAccount;
      debit.credits[0].amount = fundingAmount;
      data.creditAccount = creditAccount;
      data.amount = fundingAmount;
      return { ...(templateRow as any), instance: i + 1, data };
    });
  }

  if (!process.env.TOPUP_FUNDING_CREDIT_ACCOUNT) {
    return rawTransferData;
  }
  const creditAccount = process.env.TOPUP_FUNDING_CREDIT_ACCOUNT;
  const fundingAmount = process.env.TOPUP_FUNDING_AMOUNT;
  const fundingCcy = process.env.TOPUP_FUNDING_CURRENCY;
  const fundingSolId = process.env.TOPUP_FUNDING_SOL_ID;
  return rawTransferData.map((row: any) => {
    const data = { ...(row.data ?? {}) };
    if (Array.isArray(data.debits) && data.debits[0]) {
      data.debits[0] = { ...data.debits[0] };
      data.debits[0].credits = (data.debits[0].credits || []).map((c: any, i: number) =>
        i === 0 ? { ...c, accountId: creditAccount } : c
      );
      if (data.debits[0].credits[0] && fundingAmount) {
        data.debits[0].credits[0].amount = fundingAmount;
      }
    }
    if (creditAccount) data.creditAccount = creditAccount;
    if (fundingCcy) data.currency = fundingCcy;
    if (fundingSolId) data.solId = fundingSolId;
    return { ...row, data };
  });
})();

export const DEFAULT_CUSTOMER = COMMON_DATA.defaultCustomer as any;

// Retail loan data.
export const RETAIL_LOAN_DATA = loadSection(process.env.STEP_DATA, retailLoansExcel ?? [], 'retailLoansData', {
  flowName: 'retailloan',
  menuOption: 'HOAACLA',
  function: 'Open',
  enabled: 'Y',
});

export const RETAIL_LOAN_MODIFY_DATA = loadSection(process.env.STEP_DATA, [], 'retailLoansModData', {
  flowName: 'retailloanmodification',
  menuOption: 'HACMLA',
  function: 'Modify',
  enabled: 'Y',
});

// HPORDM payment order data.
const hpordmExcel = loadHpordmFromExcel();
const hpordmStepData = process.env.HPORDM_STEP_DATA || process.env.STEP_DATA;
const hpordmRows = loadSection(hpordmStepData, hpordmExcel ?? DEFAULT_HPORDM_DATA, 'paymentOrderTestData', {
  flowName: 'paymentorder',
  menuOption: 'HPORDM',
  function: 'Add',
  enabled: 'Y',
});
export const HPORDM_TEST_DATA = { paymentOrderTestData: hpordmRows };

function normalizeTermDepositData(data: any): any {
  if (!data) return data;

  // Ensure a singular schemeCode is available from a legacy array column
  if (!data.schemeCode && data.schemeCodes) {
    const codes = Array.isArray(data.schemeCodes) ? data.schemeCodes : [data.schemeCodes];
    data.schemeCode = String(codes[0] ?? '');
  }

  // Rebuild the screens object from flattened scalar columns if present
  if (data.screenCreate !== undefined || data.screenModify !== undefined || data.screenVerify !== undefined) {
    data.screens = {
      create: data.screenCreate || data.menuOption || data.screens?.create,
      modify: data.screenModify || data.spflowModifyScreen || data.screens?.modify,
      verify: data.screenVerify || data.spflowVerifyScreen || data.screens?.verify,
      inquiry: data.spflowInquiryScreen || data.screenInquiry || data.screens?.inquiry,
      partialClosure: data.partialClosureScreenCode || data.screens?.partialClosure,
      partialClosureVerify: data.partialClosureVerificationScreenCode || data.screens?.partialClosureVerify,
    };
  }

  if (!data.depositAmountOverrides) {
    data.depositAmountOverrides = {};
  }

  // Rebuild the renewal details object from flattened scalar columns if present
  if (data.renewalPeriodMonths !== undefined || data.renewalPeriodDays !== undefined || data.printRenewalConfirmation !== undefined) {
    data.renewalDetails = {
      renewalPeriodMonths: String(data.renewalPeriodMonths ?? ''),
      renewalPeriodDays: String(data.renewalPeriodDays ?? ''),
      printRenewalConfirmation: String(data.printRenewalConfirmation ?? ''),
    };
  }

  // Rebuild nested tab sections from "Section Field" style flat columns
  // (same naming convention as the topup_deposits worksheet).
  const sections = [
    'general',
    'interestTax',
    'scheme',
    'renewalClosure',
    'transaction',
    'relatedParty',
    'document',
    'others',
    'denomination',
    'misCodes',
    'renewalDetails',
  ];
  for (const section of sections) {
    const sectionData: any = data[section] && typeof data[section] === 'object' ? { ...data[section] } : {};
    for (const [key, value] of Object.entries(data)) {
      const subKey = parseSectionKey(key, section);
      if (subKey && !(subKey in sectionData) && value !== '' && value !== null && value !== undefined) {
        sectionData[subKey] = value;
      }
    }
    if (Object.keys(sectionData).length > 0) {
      data[section] = sectionData;
    }
  }

  return data;
}

function camelCase(str: string): string {
  return str
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .map((word, index) =>
      index === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
    )
    .join('');
}

function parseSectionKey(key: string, section: string): string | null {
  const lower = key.toLowerCase();
  const sectionLower = section.toLowerCase();
  const spacedSection = section.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  if (lower.startsWith(`${sectionLower}.`)) {
    return key.slice(`${sectionLower}.`.length).trim();
  }
  if (lower.startsWith(`${sectionLower} `)) {
    return camelCase(key.slice(`${sectionLower} `.length).trim());
  }
  if (lower.startsWith(`${spacedSection} `)) {
    return camelCase(key.slice(`${spacedSection} `.length).trim());
  }
  return null;
}

function normalizeTopUpDepositData(data: any): any {
  if (!data || typeof data !== 'object') return data;

  const sections = [
    'general',
    'interestTax',
    'scheme',
    'renewalClosure',
    'transaction',
    'relatedParty',
    'document',
    'others',
    'renewalDetails',
  ];
  for (const section of sections) {
    let sectionData: any = data[section] && typeof data[section] === 'object' ? { ...data[section] } : {};
    for (const [key, value] of Object.entries(data)) {
      const subKey = parseSectionKey(key, section);
      if (subKey && !(subKey in sectionData) && value !== '' && value !== null && value !== undefined) {
        sectionData[subKey] = value;
      }
    }
    if (Object.keys(sectionData).length > 0) {
      data[section] = sectionData;
    }
  }
  return data;
}

// Rebuild nested sub-screen sections from "Section Field" style flat columns
// on the demanddraft worksheet (same convention as the topup_deposits sheet).
function normalizeDemandDraftData(data: any): any {
  if (!data || typeof data !== 'object') return data;

  const sections = ['beneficiaryAddress', 'feeDetails'];
  for (const section of sections) {
    let sectionData: any = data[section] && typeof data[section] === 'object' ? { ...data[section] } : {};
    for (const [key, value] of Object.entries(data)) {
      const subKey = parseSectionKey(key, section);
      if (subKey && !(subKey in sectionData) && value !== '' && value !== null && value !== undefined) {
        sectionData[subKey] = value;
      }
    }
    if (Object.keys(sectionData).length > 0) {
      data[section] = sectionData;
    }
  }
  return data;
}

// Term deposit data.
const termDepositExcel = loadTermDepositsFromExcel();
const termDepositRows = loadSection(process.env.TERM_DEPOSIT_STEP_DATA, termDepositExcel ?? DEFAULT_TERM_DEPOSIT_DATA, 'termDepositTestData', {
  flowName: 'termdeposit',
  menuOption: 'HOAACTD',
  function: 'Add',
  enabled: 'Y',
});
export const TERM_DEPOSIT_TEST_DATA = { termDepositTestData: termDepositRows };
export const TERM_DEPOSIT_DATA = normalizeTermDepositData(termDepositRows[0]?.data ?? {});
export const TERM_DEPOSIT_INSTANCES = termDepositRows.map((r: any) => normalizeTermDepositData(r.data ?? {}));

export function getTermDepositScenario(flowName: string): any | undefined {
  return termDepositRows.find((r) => r.flowName === flowName);
}

// Top-up deposit data — the topup_deposits worksheet is the primary source.
const topUpDepositExcel = loadTopUpDepositFromExcel();

const topUpDepositStepData = process.env.TOP_UP_DEPOSIT_STEP_DATA || process.env.STEP_DATA;

const rawTopUpDepositRows = loadSection(topUpDepositStepData, topUpDepositExcel ?? DEFAULT_TOP_UP_DEPOSIT_DATA, 'topUpDepositTestData', {
  flowName: 'topupdeposit',
  menuOption: 'HOAACTU',
  function: 'Add',
  enabled: 'Y',
  screens: DEFAULT_TOP_UP_SCREENS,
});

// Derive a single-scheme list from the worksheet's schemeCode and ensure the
// default screen map is present for every row. Always prefer the singular
// schemeCode from the topup_deposits worksheet over any stale default array.
for (const row of rawTopUpDepositRows) {
  const data = row.data ?? {};
  if (data.schemeCode != null) {
    data.schemeCodes = [data.schemeCode];
  }
}

const topUpDepositRows = (() => {
  if (!process.env.TOPUP_REPAYMENT_ACCOUNT_ID) {
    return rawTopUpDepositRows;
  }
  const repaymentAcctId = process.env.TOPUP_REPAYMENT_ACCOUNT_ID;
  return rawTopUpDepositRows.map((row: any) => {
    const data = { ...(row.data ?? {}) };
    // Only use the environment override as a fallback when the Excel row has no value.
    if (!data.repaymentAcctId && repaymentAcctId) {
      data.repaymentAcctId = repaymentAcctId;
    }
    return { ...row, data };
  });
})();

for (const row of topUpDepositRows) {
  if (row?.data) {
    row.data = normalizeTopUpDepositData(row.data);
  }
}

// If a verification spec runs after a creation spec in the same ordered flow,
// it can pick up the newly created account ID from shared-state.json.
function hydrateTopUpVerificationAccountId(rows: any[]) {
  try {
    const sharedStatePath = path.resolve(__dirname, '../../data/shared-state.json');
    if (!fs.existsSync(sharedStatePath)) return;
    const raw = fs.readFileSync(sharedStatePath, 'utf8');
    const sharedState = raw ? JSON.parse(raw) : {};
    const accounts = sharedState?.topUpDepositAccounts || {};
    for (const row of rows) {
      const data = row?.data;
      if (!data || String(data.verificationAccountId || '').trim() !== '') continue;
      const sharedKey = row.sharedKey || data.sharedKey || '';
      const schemeCode = data.schemeCode || '';
      data.verificationAccountId = accounts[sharedKey] || accounts[schemeCode] || '';
    }
  } catch {
    // ignore shared-state read errors
  }
}
hydrateTopUpVerificationAccountId(topUpDepositRows);

export const TOP_UP_DEPOSIT_TEST_DATA = { topUpDepositTestData: topUpDepositRows };
export const TOP_UP_DEPOSIT_DATA = topUpDepositRows[0]?.data ?? {};
export const TOP_UP_DEPOSIT_INSTANCES = topUpDepositRows.map((r: any) => r.data ?? {});

// Demand draft data — the demanddraft worksheet is the primary source.
const demandDraftExcel = loadDemandDraftFromExcel();

const demandDraftRows = loadSection(process.env.DD_STEP_DATA, demandDraftExcel ?? DEFAULT_DEMAND_DRAFT_DATA, 'demandDraftTestData', {
  flowName: 'demanddraft',
  menuOption: 'HDDMI',
  function: 'Add',
  enabled: 'Y',
});

for (const row of demandDraftRows) {
  if (row?.data) {
    row.data = normalizeDemandDraftData(row.data);
  }
}

export const DEMAND_DRAFT_TEST_DATA = { demandDraftTestData: demandDraftRows };
export const DD_DATA = demandDraftRows[0]?.data ?? {};

export function getTopUpDepositScenario(flowName: string): any | undefined {
  return topUpDepositRows.find((r) => r.flowName === flowName);
}

function loadCollateralFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['collaterallodgement'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

const collateralExcel = loadCollateralFromExcel();

const collateralLodgementRows = loadSection(
  process.env.COLLATERAL_LODGEMENT_STEP_DATA || process.env.STEP_DATA,
  collateralExcel ?? [],
  'collateralLodgementTestData',
  {
  flowName: 'collaterallodgement',
  menuOption: 'HCLM',
  function: 'Lodge',
  enabled: 'Y',
});

export const COLLATERAL_LODGEMENT_DATA = { collateralLodgementTestData: collateralLodgementRows };

export function getCollateralScenario(flowName: string, type?: string): any | undefined {
  return collateralLodgementRows.find((r) =>
    r.flowName === flowName &&
    (type == null ||
      r.data?.collateralType === type ||
      r.data?.type === type ||
      r.name?.includes(type))
  );
}

const standingInstructionRows = loadSection(process.env.STEP_DATA, standingInstructionExcel ?? [], 'data', {
  flowName: 'standinginstructions',
  menuOption: 'HSSIM',
  function: 'Add',
  enabled: 'Y',
});

// If a Modify/Verify/Cancel/Delete scenario does not hard-code the SI number,
// read it from shared-state.json using the row's `sharedKey` (typically
// `standingInstructionId`) populated by the matching Add scenario.
function hydrateStandingInstructionId(rows: any[]) {
  try {
    const sharedStatePath = path.resolve(__dirname, '../../data/shared-state.json');
    if (!fs.existsSync(sharedStatePath)) return;
    const raw = fs.readFileSync(sharedStatePath, 'utf8');
    const sharedState = raw ? JSON.parse(raw) : {};
    for (const row of rows) {
      const data = row?.data;
      if (!data || String(data.standingInstructionId || '').trim() !== '') continue;
      const sharedKey = row.sharedKey || data.sharedKey || '';
      if (!sharedKey) continue;
      data.standingInstructionId = sharedState[sharedKey] || '';
    }
  } catch {
    // ignore shared-state read errors
  }
}
hydrateStandingInstructionId(standingInstructionRows);

export const STANDING_INSTRUCTION_TEST_DATA = { standingInstructionTestData: standingInstructionRows };
export const STANDING_INSTRUCTION_DATA = standingInstructionRows[0]?.data ?? {};

const inventoryMaintenanceRows = inventoryMaintenanceExcel ?? [];
export const INVENTORY_MAINTENANCE_TEST_DATA = { inventoryMaintenanceTestData: inventoryMaintenanceRows };

export function getInventoryMaintenanceScenario(functionOrName?: string): any | undefined {
  if (!functionOrName) return inventoryMaintenanceRows[0];
  return inventoryMaintenanceRows.find((r) =>
    r.function === functionOrName ||
    r.name?.includes(functionOrName) ||
    r.data?.testType === functionOrName
  );
}

export function getStandingInstructionScenario(functionOrName?: string, menuOption?: string): any | undefined {
  if (!functionOrName) return standingInstructionRows[0];
  return standingInstructionRows.find((r) => {
    const matchesFunction =
      r.function === functionOrName ||
      r.name?.includes(functionOrName) ||
      r.data?.testType === functionOrName ||
      r.data?.function === functionOrName;
    const rowMenuOption = r.menuOption ?? r.data?.menuOption;
    const matchesMenu = !menuOption || String(rowMenuOption).toLowerCase() === menuOption.toLowerCase();
    return matchesFunction && matchesMenu;
  });
}

function loadLienMaintenanceFromExcel(): any[] | null {
  try {
    const wb = getTestDataWorkbook();
    if (!wb) return null;
    const ws = wb.Sheets['lien_maintainence'];
    if (!ws) return null;
    const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as any[];
    return rows.filter((r) => r.enabled == null || String(r.enabled).toUpperCase() !== 'N');
  } catch {
    return null;
  }
}

const lienMaintenanceExcel = loadLienMaintenanceFromExcel();
const lienMaintenanceFallback = (COMMON_DATA as any).lienMaintenance
  ? { lienMaintenanceTestData: [(COMMON_DATA as any).lienMaintenance] }
  : { lienMaintenanceTestData: [] };

const lienMaintenanceRows = loadSection(
  process.env.LIEN_STEP_DATA,
  lienMaintenanceExcel ?? lienMaintenanceFallback,
  'lienMaintenanceTestData',
  {
    flowName: 'lienmaintenance',
    menuOption: 'HALM',
    function: 'Add',
    enabled: 'Y',
  }
);

export const LIEN_MAINTENANCE_TEST_DATA = { lienMaintenanceTestData: lienMaintenanceRows };
export const LIEN_MAINTENANCE_DATA = lienMaintenanceRows;
export const LIEN_MAINTENANCE_STEP = lienMaintenanceRows[0]?.data ?? (COMMON_DATA as any).lienMaintenance ?? {};

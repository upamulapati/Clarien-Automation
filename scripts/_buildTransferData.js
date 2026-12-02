const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');

const EXCEL = path.resolve(__dirname, '../data/test-data.xlsx');
const JSON_OUT = path.resolve(__dirname, '../data/transfer-maintenance-test-data.json');

function tryParse(v) {
  if (typeof v !== 'string') return v;
  const s = v.trim();
  if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
    try { return JSON.parse(s); } catch { return v; }
  }
  return v;
}

function normalizeCell(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
  return v;
}

function pickExtraFields(row, prefix, excluded) {
  const out = {};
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

function buildTransferDebitsFromRows(rows) {
  const DEBIT_EXCLUDES = ['debitaccount', 'debitacctid', 'debitamount', 'amount', 'refamount'];
  const CREDIT_EXCLUDES = ['creditaccount', 'creditacctid', 'creditamount', 'amount', 'refamount'];
  const debits = [];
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

function buildTransferGroups(rows) {
  const groups = [];
  let current = null;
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

function buildTransferDataFromSheet(rows) {
  const groups = buildTransferGroups(rows);
  return groups.map((g) => {
    const data = {};
    for (const [k, v] of Object.entries(g.base)) {
      data[k] = tryParse(normalizeCell(v));
    }
    data.debits = buildTransferDebitsFromRows(g.rows);
    return { instance: String(g.base.instance || ''), data };
  });
}

function cloneRow(row) {
  const out = {};
  for (const k of Object.keys(row)) out[k] = row[k];
  return out;
}

if (!fs.existsSync(EXCEL)) {
  console.error('Excel not found:', EXCEL);
  process.exit(1);
}

const wb = xlsx.readFile(EXCEL);
const wsName = 'TransferMaintenanceData';
let ws = wb.Sheets[wsName];
if (!ws) {
  // Try case-insensitive
  const name = Object.keys(wb.Sheets).find(s => s.toLowerCase() === wsName.toLowerCase());
  if (name) ws = wb.Sheets[name];
}
if (!ws) {
  console.error('Sheet not found:', wsName, 'sheets:', Object.keys(wb.Sheets));
  process.exit(1);
}

const rows = xlsx.utils.sheet_to_json(ws, { defval: '' });
const normalizedRows = rows.map((r) => {
  const out = {};
  for (const [k, v] of Object.entries(r)) out[k] = normalizeCell(v);
  return out;
});

const cashRows = [
  {
    instance: 16,
    testType: 'cashDepositSave',
    testLabel: 'HCASHDEP - Save cash deposit',
    menuCode: 'HCASHDEP',
    functionOption: 'A',
    solId: 100,
    currency: 'BMD',
    creditAccount: '6000087527',
    creditAmount: '100',
    creditRefCCY: '',
    creditTransactionParticularsCode: '001',
    creditChargeEventId: '',
    creditRemarks1: '',
    creditRateCodeRate: '',
    creditTransactionParticulars: '',
    creditValueDateGeneralLedgerDate: '',
    creditPrintAdvice: '',
    creditRemarks2: '',
    creditOptions: '',
    tranTypeSubType: 'C/NR - Cash/Normal Receipt',
    secondaryAmount: '',
    partTranType: 'C',
    denominationValue: 100,
    denominationQuantity: 1,
    GrantTemporaryOverdraft: '',
    fromAccountId: '',
    fromDate: '',
  },
  {
    instance: 17,
    testType: 'cashDepositModify',
    testLabel: 'HCASHDEP - Modify and post cash deposit',
    menuCode: 'HCASHDEP',
    functionOption: 'M',
    solId: 100,
    currency: 'BMD',
    creditAccount: '6000087527',
    creditAmount: '200',
    creditRefCCY: '',
    creditTransactionParticularsCode: '001',
    creditChargeEventId: '',
    creditRemarks1: '',
    creditRateCodeRate: '',
    creditTransactionParticulars: '',
    creditValueDateGeneralLedgerDate: '',
    creditPrintAdvice: '',
    creditRemarks2: '',
    creditOptions: '',
    tranTypeSubType: 'C/NR - Cash/Normal Receipt',
    secondaryAmount: '',
    partTranType: 'C',
    denominationValue: 100,
    denominationQuantity: 2,
    GrantTemporaryOverdraft: '',
    fromAccountId: '',
    fromDate: '',
  },
  {
    instance: 18,
    testType: 'cashDepositVerify',
    testLabel: 'HCASHDEP - Verify cash deposit',
    menuCode: 'HCASHDEP',
    functionOption: 'V',
    solId: 100,
    currency: 'BMD',
    creditAccount: '6000087527',
    creditAmount: '',
    creditRefCCY: '',
    creditTransactionParticularsCode: '001',
    creditChargeEventId: '',
    creditRemarks1: '',
    creditRateCodeRate: '',
    creditTransactionParticulars: '',
    creditValueDateGeneralLedgerDate: '',
    creditPrintAdvice: '',
    creditRemarks2: '',
    creditOptions: '',
    tranTypeSubType: 'C/NR - Cash/Normal Receipt',
    secondaryAmount: '',
    partTranType: 'C',
    denominationValue: 100,
    denominationQuantity: 1,
    GrantTemporaryOverdraft: '',
    fromAccountId: '',
    fromDate: '',
  },
  {
    instance: 19,
    testType: 'cashWithdrawalSave',
    testLabel: 'HCASHWD - Save cash withdrawal',
    menuCode: 'HCASHWD',
    functionOption: 'A',
    solId: 100,
    currency: 'BMD',
    debitAccount: '6000197087',
    debitAmount: '100',
    debitRefCCY: '',
    debitTransactionParticularsCode: '001',
    debitChargeEventId: '',
    debitRemarks1: '',
    debitRateCodeRate: '',
    debitTransactionParticulars: 'TEST',
    debitValueDateGeneralLedgerDate: '',
    debitPrintAdvice: '',
    debitRemarks2: 'TEST',
    debitOptions: '',
    tranTypeSubType: 'C/NP - Cash/Normal Payment',
    secondaryAmount: '',
    partTranType: 'D',
    denominationValue: 100,
    denominationQuantity: 1,
    GrantTemporaryOverdraft: '',
    fromAccountId: '',
    fromDate: '',
  },
  {
    instance: 20,
    testType: 'cashWithdrawalModify',
    testLabel: 'HCASHWD - Modify and post cash withdrawal',
    menuCode: 'HCASHWD',
    functionOption: 'M',
    solId: 100,
    currency: 'BMD',
    debitAccount: '6000197087',
    debitAmount: '100',
    debitRefCCY: '',
    debitTransactionParticularsCode: '001',
    debitChargeEventId: '',
    debitRemarks1: '',
    debitRateCodeRate: '',
    debitTransactionParticulars: 'TEST',
    debitValueDateGeneralLedgerDate: '',
    debitPrintAdvice: '',
    debitRemarks2: 'TEST',
    debitOptions: '',
    tranTypeSubType: 'C/NP - Cash/Normal Payment',
    secondaryAmount: '',
    partTranType: 'D',
    denominationValue: 100,
    denominationQuantity: 1,
    GrantTemporaryOverdraft: '',
    fromAccountId: '',
    fromDate: '',
  },
  {
    instance: 21,
    testType: 'cashWithdrawalVerify',
    testLabel: 'HCASHWD - Verify cash withdrawal',
    menuCode: 'HCASHWD',
    functionOption: 'V',
    solId: 100,
    currency: 'BMD',
    debitAccount: '6000197087',
    debitAmount: '',
    debitRefCCY: '',
    debitTransactionParticularsCode: '001',
    debitChargeEventId: '',
    debitRemarks1: '',
    debitRateCodeRate: '',
    debitTransactionParticulars: 'TEST',
    debitValueDateGeneralLedgerDate: '',
    debitPrintAdvice: '',
    debitRemarks2: 'TEST',
    debitOptions: '',
    tranTypeSubType: 'C/NP - Cash/Normal Payment',
    secondaryAmount: '',
    partTranType: 'D',
    denominationValue: 100,
    denominationQuantity: 1,
    GrantTemporaryOverdraft: '',
    fromAccountId: '',
    fromDate: '',
  },
];

// Normalize cashRows column names to match existing headers (e.g. creditRef.CCY)
const normalizeKey = (k) => k.replace(/CCY/g, '.CCY');
const normalizedCashRows = cashRows.map((r) => {
  const out = {};
  for (const [k, v] of Object.entries(r)) out[normalizeKey(k)] = v;
  return out;
});

// Populate the standard Options value for cash rows so the cash specs do not need
// to hardcode the "List All" option label.
for (const r of normalizedCashRows) {
  if (!r.debitOptions || String(r.debitOptions).trim() === '') r.debitOptions = 'L-LIST ALL PART TRANSACTIONS';
  if (!r.creditOptions || String(r.creditOptions).trim() === '') r.creditOptions = 'L-LIST ALL PART TRANSACTIONS';
}

const cashTestTypes = new Set(cashRows.map((r) => r.testType));
const dedupedExistingRows = normalizedRows.map(cloneRow).filter((r) => !cashTestTypes.has(r.testType));
const allSheetRows = [...dedupedExistingRows, ...normalizedCashRows];

// Ensure HTM part-transaction options are populated so the posting helpers do not
// need to hardcode a default value.
for (const r of allSheetRows) {
  if (r.menuCode === 'HTM' || r.testType?.toLowerCase().includes('htm') || r.testType === 'chequeTransaction' || r.testType === 'serial245' || r.testType === 'serial261') {
    if (!r.debitOptions || String(r.debitOptions).trim() === '') {
      r.debitOptions = 'L-LIST ALL PART TRANSACTIONS';
    }
    if (!r.creditOptions || String(r.creditOptions).trim() === '') {
      r.creditOptions = 'L-LIST ALL PART TRANSACTIONS';
    }
  }
}

// Build transferData for JSON fallback (includes all rows)
const transferData = buildTransferDataFromSheet(allSheetRows);

fs.writeFileSync(JSON_OUT, JSON.stringify(transferData, null, 2));
console.log(`Wrote ${JSON_OUT} with ${transferData.length} transfer data rows`);

// Update Excel sheet with all rows
const headerOrder = Array.from(new Set(allSheetRows.flatMap((r) => Object.keys(r))));
const aoa = [headerOrder, ...allSheetRows.map((r) => headerOrder.map((h) => (r[h] === undefined ? '' : r[h])))];
const newWs = xlsx.utils.aoa_to_sheet(aoa);
const actualSheetName = Object.keys(wb.Sheets).find(s => s.toLowerCase() === wsName.toLowerCase());
wb.Sheets[actualSheetName || wsName] = newWs;
xlsx.writeFile(wb, EXCEL);
console.log(`Updated ${EXCEL} sheet ${actualSheetName || wsName} with ${allSheetRows.length} rows`);

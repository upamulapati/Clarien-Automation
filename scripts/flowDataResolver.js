const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');

const DEFAULT_EXCEL = path.resolve(__dirname, '../data/test-data.xlsx');
const SHARED_STATE_FILE = path.resolve(__dirname, '../data/shared-state.json');

function resolveExcelPath(providedPath) {
  if (providedPath) return path.resolve(providedPath);
  if (process.env.TEST_DATA_EXCEL_PATH) return path.resolve(process.env.TEST_DATA_EXCEL_PATH);
  if (process.env.FLOW_CONFIG_EXCEL) return path.resolve(process.env.FLOW_CONFIG_EXCEL);
  return DEFAULT_EXCEL;
}

function readWorkbook(excelPath, providedWorkbook) {
  if (providedWorkbook) return providedWorkbook;
  if (!fs.existsSync(excelPath)) {
    throw new Error(`Workbook not found: ${excelPath}`);
  }
  const buffer = fs.readFileSync(excelPath);
  const wb = xlsx.read(buffer, { type: 'buffer' });
  return wb;
}
const ROW_KEYS = ['instance', 'flowName', 'name', 'sharedKey', 'menuOption', 'function', 'enabled'];

function readSharedStateJson() {
  try {
    if (!fs.existsSync(SHARED_STATE_FILE)) return {};
    return JSON.parse(fs.readFileSync(SHARED_STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function getSharedValue(state, keyPath) {
  if (!state || !keyPath) return undefined;
  const parts = String(keyPath).split('.');
  let cur = state;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function resolveTokens(value, state) {
  if (typeof value !== 'string' || !value.includes('{{')) return value;
  return value.replace(/\{\{\s*([\w.\-]+)\s*\}\}/g, (match, token) => {
    const v = getSharedValue(state, token);
    return v != null ? String(v) : match;
  });
}

function createAccountIterator(state) {
  const ids = [];
  const seen = new Set();
  if (state) {
    // New per-suite structure: gather passed account IDs across all suites.
    for (const [key, suite] of Object.entries(state)) {
      if (suite && typeof suite === 'object' && suite.instances && typeof suite.instances === 'object') {
        for (const inst of Object.values(suite.instances)) {
          if (inst && inst.status === 'passed' && inst.accountId) {
            const s = String(inst.accountId).trim();
            if (s && !seen.has(s)) {
              ids.push(s);
              seen.add(s);
            }
          }
        }
      }
    }
    // Legacy fallback.
    if (ids.length === 0 && state.currentAccounts && typeof state.currentAccounts === 'object') {
      for (const v of Object.values(state.currentAccounts)) {
        const s = String(v).trim();
        if (s && !seen.has(s)) {
          ids.push(s);
          seen.add(s);
        }
      }
    }
    if (ids.length === 0 && state.accountId) {
      ids.push(String(state.accountId).trim());
    }
  }
  return { ids, index: 0, next() { return this.ids[this.index++] || ''; } };
}

function prepareTransferRows(rows, state, accountIter) {
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      const v = row[key];
      if (typeof v === 'string') {
        row[key] = resolveTokens(v, state);
      }
    }
  }

  // Only auto-fill one-to-one groups (single row) to avoid inserting extra
  // credits/debits into multi-row one-to-many / many-to-many groups.
  if (rows.length === 1) {
    const row = rows[0];
    if (!row.debitAccount && row.partTranType !== 'C') {
      row.debitAccount = accountIter.next();
    }
    if (!row.creditAccount && row.partTranType !== 'D') {
      row.creditAccount = accountIter.next();
    }
  }
  return rows;
}

function tryParse(v) {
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

function toProductRow(raw) {
  const base = {};
  const data = {};
  for (const [k, v] of Object.entries(raw)) {
    if (ROW_KEYS.includes(k)) {
      base[k] = v;
    } else {
      data[k] = tryParse(v);
    }
  }
  return { ...base, data };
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

function buildTransferDebits(data) {
  if (data == null) return;
  if (Array.isArray(data.debits)) return;
  if (typeof data.debits === 'string') {
    const parsed = tryParse(data.debits);
    if (Array.isArray(parsed)) {
      data.debits = parsed;
      return;
    }
  }
  const debitAccount = data.debitAccount || data.debitAcctId;
  const creditAccount = data.creditAccount || data.creditAcctId;
  const debitAmount = data.debitAmount || data.amount || data.refAmount;
  const creditAmount = data.creditAmount || data.amount || data.refAmount;
  if (!debitAccount || !debitAmount) return;
  const debitExcludes = ['debitaccount', 'debitacctid', 'debitamount', 'amount', 'refamount'];
  const creditExcludes = ['creditaccount', 'creditacctid', 'creditamount', 'amount', 'refamount'];
  const debitFields = pickExtraFields(data, 'debit', debitExcludes);
  const creditFields = pickExtraFields(data, 'credit', creditExcludes);
  const credits = [];
  if (creditAccount && creditAmount) {
    credits.push({ accountId: creditAccount, amount: creditAmount, ...creditFields });
  }
  data.debits = [{ accountId: debitAccount, amount: debitAmount, ...debitFields, credits }];
}

function buildTransferGroups(rows) {
  const groups = [];
  let current = null;
  for (const r of rows) {
    const instance = r.instance != null ? String(r.instance).trim() : '';
    if (instance !== '') {
      if (current) groups.push(current);
      current = { key: instance, base: r, rows: [r] };
    } else if (current) {
      current.rows.push(r);
    }
  }
  if (current) groups.push(current);
  return groups;
}

const DEBIT_EXCLUDES = ['debitaccount', 'debitacctid', 'debitamount', 'amount', 'refamount'];
const CREDIT_EXCLUDES = ['creditaccount', 'creditacctid', 'creditamount', 'amount', 'refamount'];

function buildDebitsFromRows(rows) {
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

function normalizeDates(ws, rows) {
  const range = xlsx.utils.decode_range(ws['!ref']);
  const headers = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = ws[xlsx.utils.encode_cell({ r: range.s.r, c })];
    headers.push(cell ? cell.v : null);
  }
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const rowIndex = r - 1;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[xlsx.utils.encode_cell({ r, c })];
      if (!cell) continue;
      const isDateCell =
        (cell.z && xlsx.SSF.is_date(cell.z)) ||
        (cell.w && /\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(cell.w));
      if (!cell || cell.t !== 'n' || !isDateCell) continue;
      const header = headers[c];
      if (!header || !rows[rowIndex]) continue;
      rows[rowIndex][header] = xlsx.SSF.format('dd/mm/yyyy', cell.v);
    }
  }
}

/**
 * Resolve one or more instance rows from a given Excel sheet into a JSON file.
 *
 * @param {string} dataSheet
 * @param {string|number} dataRowId  One instance or a comma-separated list, e.g. "1,2,3"
 * @param {string} outputPath
 * @returns {string} outputPath
 */
function resolve(dataSheet, dataRowId, outputPath, excelPath, workbook) {
  const targetExcelPath = resolveExcelPath(excelPath);
  const wb = readWorkbook(targetExcelPath, workbook);
  const actualSheet = wb.Sheets[dataSheet]
    ? dataSheet
    : Object.keys(wb.Sheets).find(s => s.toLowerCase() === String(dataSheet).toLowerCase());
  if (!actualSheet) {
    throw new Error(`${targetExcelPath} does not contain a "${dataSheet}" sheet`);
  }
  if (actualSheet !== dataSheet) {
    console.log(`[flowDataResolver] Using sheet "${actualSheet}" for requested "${dataSheet}"`);
  }

  const ws = wb.Sheets[actualSheet];
  const rows = xlsx.utils.sheet_to_json(ws, { defval: '' });
  normalizeDates(ws, rows);

  const ids = String(dataRowId)
    .split(/[,\s;|]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(n => Number.isInteger(n) && n > 0);

  if (ids.length === 0) {
    throw new Error(`No valid dataRowId values found for sheet "${dataSheet}" (got: ${dataRowId})`);
  }

  const selected = [];
  const sharedState = readSharedStateJson();
  if (dataSheet === 'TransferMaintenanceData') {
    const allGroups = new Map(buildTransferGroups(rows).map(g => [g.key, g]));
    const accountIter = createAccountIterator(sharedState);
    for (const id of ids) {
      const sId = String(id);
      const group = allGroups.get(sId);
      if (!group) {
        console.warn(`[flowDataResolver] No row or group with instance=${id} in sheet "${dataSheet}" - skipping.`);
        continue;
      }
      prepareTransferRows(group.rows, sharedState, accountIter);
      const product = toProductRow(group.base);
      product.data.debits = buildDebitsFromRows(group.rows);
      buildTransferDebits(product.data);
      selected.push(product);
    }
  } else if (dataSheet.toLowerCase() === 'retail_loans') {
    // Group rows by instance. The main row has Sheet='Main' (or empty); any
    // following Sheet='Related Party' continuation rows belong to that main
    // account instance even when their instance cell is intentionally blank.
    let currentInstance = '';
    const groupedRows = rows.map(row => {
      const explicitInstance = String(row.instance ?? '').trim();
      const sheet = String(row.Sheet || '').trim().toLowerCase();
      if (explicitInstance) {
        currentInstance = explicitInstance;
      }
      const resolvedInstance =
        explicitInstance || (sheet === 'related party' ? currentInstance : '');
      return { row, resolvedInstance };
    });

    for (const id of ids) {
      const groupRows = groupedRows
        .filter(entry => Number(entry.resolvedInstance) === id)
        .map(entry => entry.row);
      if (groupRows.length === 0) {
        console.warn(`[flowDataResolver] No rows with instance=${id} in sheet "${dataSheet}" - skipping.`);
        continue;
      }
      const mainRow = groupRows.find(r => String(r.Sheet || '').trim().toLowerCase() !== 'related party') || groupRows[0];
      const relatedRows = groupRows.filter(r => String(r.Sheet || '').trim().toLowerCase() === 'related party');
      const product = toProductRow(mainRow);
      if (relatedRows.length > 0) {
        product.data.relatedParties = relatedRows.map(r => toProductRow(r).data);
      }
      selected.push(product);
    }
  } else {
    for (const id of ids) {
      const matchedRows = rows.filter(r => Number(r.instance) === id);
      if (matchedRows.length === 0) {
        console.warn(`[flowDataResolver] No rows with instance=${id} in sheet "${dataSheet}" - skipping.`);
        continue;
      }
      for (const row of matchedRows) {
        const product = toProductRow(row);
        selected.push(product);
      }
    }
  }

  // Pick a stable data key that does not collide with flowX.json top-level keys.
  const dataKey =
    dataSheet === 'SavingsAccountData' ? 'savingsData' :
    dataSheet === 'CurrentAccountData' ? 'currentData' :
    dataSheet === 'CurrentAccountModifyData' ? 'currentModifyData' :
    dataSheet === 'CurrentAccountModifyVerifyData' ? 'currentModifyVerifyData' :
    dataSheet === 'SavingsAccountModifyData' ? 'savingsModifyData' :
    dataSheet === 'SavingsAccountModifyVerifyData' ? 'savingsModifyVerifyData' :
    dataSheet === 'TransferMaintenanceData' ? 'transferData' :
    dataSheet === 'retail_loans' ? 'retailLoansData' :
    dataSheet === 'retail_loans_mod' ? 'retailLoansModData' :
    dataSheet === 'topup_deposits' ? 'topUpDepositTestData' :
    dataSheet === 'term_deposits' ? 'termDepositTestData' :
    dataSheet === 'HPORDM' ? 'paymentOrderTestData' : 'data';
  const content = { [dataKey]: selected };

  fs.writeFileSync(outputPath, JSON.stringify(content, null, 2), 'utf8');
  return outputPath;
}

/**
 * Resolve all enabled rows for a product sheet (filtered by flowName) into a JSON file.
 *
 * @param {string} sheet
 * @param {string} flowName
 * @param {string} outputPath
 * @param {string} dataKey
 * @param {object} defaults  Defaults for flowName, menuOption, function, enabled
 * @returns {string} outputPath
 */
function resolveProduct(sheet, flowName, outputPath, dataKey, defaults = {}, excelPath, workbook) {
  const targetExcelPath = resolveExcelPath(excelPath);
  const wb = readWorkbook(targetExcelPath, workbook);
  if (!wb.Sheets[sheet]) {
    throw new Error(`${targetExcelPath} does not contain a "${sheet}" sheet`);
  }

  const ws = wb.Sheets[sheet];
  const rows = xlsx.utils.sheet_to_json(ws);
  normalizeDates(ws, rows);

  let selected = rows.filter(r =>
    r.enabled == null || String(r.enabled).toUpperCase() !== 'N'
  );

  if (flowName) {
    selected = selected.filter(r =>
      r.flowName == null || String(r.flowName) === flowName
    );
  }

  let list;
  if (dataKey === 'transferData') {
    const groups = buildTransferGroups(selected);
    const sharedState = readSharedStateJson();
    const accountIter = createAccountIterator(sharedState);
    list = groups.map(g => {
      prepareTransferRows(g.rows, sharedState, accountIter);
      const base = {};
      const data = {};
      for (const [k, v] of Object.entries(g.base)) {
        const parsed = tryParse(v);
        if (ROW_KEYS.includes(k)) {
          base[k] = parsed;
        } else {
          data[k] = parsed;
        }
      }
      const {
        flowName: defaultFlowName = 'unknown',
        menuOption: defaultMenuOption = '',
        function: defaultFunction = 'Add',
        enabled: defaultEnabled = 'Y',
      } = defaults;
      data.debits = buildDebitsFromRows(g.rows);
      buildTransferDebits(data);
      return {
        instance: base.instance,
        name: base.name,
        sharedKey: base.sharedKey,
        flowName: base.flowName ?? defaultFlowName,
        menuOption: base.menuOption ?? defaultMenuOption,
        function: base.function ?? defaultFunction,
        enabled: base.enabled ?? defaultEnabled,
        data,
      };
    });
  } else {
    list = selected.map(r => {
      const base = {};
      const data = {};
      for (const [k, v] of Object.entries(r)) {
        const parsed = tryParse(v);
        if (ROW_KEYS.includes(k)) {
          base[k] = parsed;
        } else {
          data[k] = parsed;
        }
      }
      const {
        flowName: defaultFlowName = 'unknown',
        menuOption: defaultMenuOption = '',
        function: defaultFunction = 'Add',
        enabled: defaultEnabled = 'Y',
      } = defaults;
      return {
        instance: base.instance,
        name: base.name,
        sharedKey: base.sharedKey,
        flowName: base.flowName ?? defaultFlowName,
        menuOption: base.menuOption ?? defaultMenuOption,
        function: base.function ?? defaultFunction,
        enabled: base.enabled ?? defaultEnabled,
        data,
      };
    });
  }

  fs.writeFileSync(outputPath, JSON.stringify({ [dataKey]: list }, null, 2), 'utf8');
  return outputPath;
}

module.exports = { resolve, resolveProduct };

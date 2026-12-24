const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const XLSX = require('xlsx');

const STATUS_HEADER = 'Execution Status';
const REFERENCE_HEADER = 'Transaction Reference';
const EXCEL_EXTENSIONS = new Set(['.xlsx', '.xls']);

function isExcelPath(value) {
  return typeof value === 'string' && EXCEL_EXTENSIONS.has(path.extname(value).toLowerCase());
}

function getExcelArgument(args) {
  const positionalArgs = args.filter(arg => !String(arg).startsWith('--'));
  if (positionalArgs.length <= 1) return null;
  const lastPositionalArg = positionalArgs[positionalArgs.length - 1];
  return isExcelPath(lastPositionalArg) ? lastPositionalArg : null;
}

function resolveAndValidateExcel(fileName, projectRoot, dataDir) {
  if (!fileName || typeof fileName !== 'string') {
    throw new Error('Excel file name is required.');
  }

  const root = path.resolve(projectRoot);
  const approvedDataDir = path.resolve(dataDir);
  let resolved;

  if (path.isAbsolute(fileName)) {
    resolved = path.resolve(fileName);
  } else if (path.dirname(fileName) === '.') {
    // Preserve the existing command behavior for a bare workbook name.
    resolved = path.resolve(approvedDataDir, fileName);
  } else {
    resolved = path.resolve(root, fileName);
  }

  const ext = path.extname(resolved).toLowerCase();
  if (!EXCEL_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported Excel extension "${ext}". Only .xlsx or .xls files are accepted.`);
  }
  if (!fs.existsSync(resolved)) {
    throw new Error(`Excel file not found: ${resolved}`);
  }
  if (!fs.statSync(resolved).isFile()) {
    throw new Error(`Excel path is not a file: ${resolved}`);
  }

  try {
    fs.accessSync(resolved, fs.constants.R_OK | fs.constants.W_OK);
  } catch (error) {
    throw new Error(`Excel file is not readable and writable: ${resolved}. ${error.message}`);
  }

  return resolved;
}

function isProcessRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

function acquireFileLock(lockPath, description) {
  const createLock = () => {
    const fd = fs.openSync(lockPath, 'wx');
    fs.writeFileSync(fd, JSON.stringify({
      pid: process.pid,
      description,
      createdAt: new Date().toISOString()
    }, null, 2));
    fs.closeSync(fd);
  };

  try {
    createLock();
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;

    let existing = {};
    try {
      existing = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    } catch {}

    if (isProcessRunning(Number(existing.pid))) {
      throw new Error(
        `${description} is already in use by process ${existing.pid}. ` +
        `Wait for that execution to finish before starting another run.`
      );
    }

    try {
      fs.unlinkSync(lockPath);
      createLock();
    } catch (retryError) {
      throw new Error(`Could not acquire ${description} lock "${lockPath}": ${retryError.message}`);
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      fs.unlinkSync(lockPath);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn(`[excelExecutionResults] Could not remove lock ${lockPath}: ${error.message}`);
      }
    }
  };
}

function parseInstances(dataRowId) {
  return String(dataRowId ?? '')
    .split(/[,\s;|]+/)
    .map(value => value.trim())
    .filter(Boolean)
    .map(Number)
    .filter(value => Number.isInteger(value) && value > 0)
    .map(String);
}

function normalizeHeader(value) {
  return String(value ?? '').trim().toLowerCase();
}

function normalizeInstance(value) {
  const text = String(value ?? '').trim();
  if (/^\d+$/.test(text)) return String(Number(text));
  return text;
}

function cloneStyle(cell) {
  if (!cell) return undefined;
  const style = {};
  for (const key of ['s', 'z']) {
    if (cell[key] !== undefined) style[key] = cell[key];
  }
  return style;
}

function setStringCell(sheet, row, column, value, styleSource) {
  const address = XLSX.utils.encode_cell({ r: row, c: column });
  const existing = sheet[address] || {};
  const style = cloneStyle(existing) || cloneStyle(styleSource) || {};
  sheet[address] = { ...existing, ...style, t: 's', v: String(value ?? '') };
  delete sheet[address].f;
  delete sheet[address].w;
}

function getSheetLayout(sheet, sheetName) {
  if (!sheet || !sheet['!ref']) {
    throw new Error(`Worksheet "${sheetName}" is empty or has no cell range.`);
  }

  const range = XLSX.utils.decode_range(sheet['!ref']);
  const headerRow = range.s.r;
  const headers = new Map();

  for (let column = range.s.c; column <= range.e.c; column++) {
    const cell = sheet[XLSX.utils.encode_cell({ r: headerRow, c: column })];
    const header = normalizeHeader(cell?.v);
    if (header && !headers.has(header)) headers.set(header, column);
  }

  const instanceColumn = headers.get('instance');
  if (instanceColumn === undefined) {
    throw new Error(`Worksheet "${sheetName}" does not contain an "instance" column.`);
  }

  let statusColumn = headers.get(normalizeHeader(STATUS_HEADER));
  let referenceColumn = headers.get(normalizeHeader(REFERENCE_HEADER));
  let lastColumn = range.e.c;
  const lastHeaderCell = sheet[XLSX.utils.encode_cell({ r: headerRow, c: lastColumn })];

  if (statusColumn === undefined) {
    statusColumn = ++lastColumn;
    setStringCell(sheet, headerRow, statusColumn, STATUS_HEADER, lastHeaderCell);
  }
  if (referenceColumn === undefined) {
    referenceColumn = ++lastColumn;
    setStringCell(sheet, headerRow, referenceColumn, REFERENCE_HEADER, lastHeaderCell);
  }

  range.e.c = Math.max(range.e.c, lastColumn);
  sheet['!ref'] = XLSX.utils.encode_range(range);

  if (Array.isArray(sheet['!cols'])) {
    if (!sheet['!cols'][statusColumn]) sheet['!cols'][statusColumn] = { wch: 18 };
    if (!sheet['!cols'][referenceColumn]) sheet['!cols'][referenceColumn] = { wch: 24 };
  }

  return { range, headerRow, instanceColumn, statusColumn, referenceColumn, headers };
}

function findInstanceRows(sheet, layout, instance) {
  const wanted = normalizeInstance(instance);
  const rows = [];
  for (let row = layout.headerRow + 1; row <= layout.range.e.r; row++) {
    const cell = sheet[XLSX.utils.encode_cell({ r: row, c: layout.instanceColumn })];
    if (normalizeInstance(cell?.v) === wanted) rows.push(row);
  }
  return rows;
}

function getRowValues(sheet, layout, row) {
  const values = {};
  for (const [header, column] of layout.headers.entries()) {
    const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
    values[header] = cell?.v;
  }
  return values;
}

function atomicWriteWorkbook(workbook, excelPath) {
  const extension = path.extname(excelPath).toLowerCase();
  const bookType = extension === '.xls' ? 'biff8' : 'xlsx';
  const tempPath = path.join(
    path.dirname(excelPath),
    `.${path.basename(excelPath)}.${process.pid}.${Date.now()}.tmp.${bookType === 'biff8' ? 'xls' : 'xlsx'}`
  );

  try {
    XLSX.writeFile(workbook, tempPath, {
      bookType,
      cellStyles: true,
      compression: bookType === 'xlsx'
    });
    XLSX.readFile(tempPath, { cellStyles: true });
    fs.renameSync(tempPath, excelPath);
  } catch (error) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {}
    throw new Error(
      `Could not update Excel file "${excelPath}". ` +
      `Ensure it is closed in Excel and that you have write permission. ${error.message}`
    );
  }
}

function decodeXml(value) {
  return String(value)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function encodeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAttribute(xml, name) {
  const match = xml.match(new RegExp(`\\b${escapeRegExp(name)}="([^"]*)"`));
  return match ? match[1] : '';
}

function getWorksheetPaths(zip) {
  const workbookEntry = zip.getEntry('xl/workbook.xml');
  const relsEntry = zip.getEntry('xl/_rels/workbook.xml.rels');
  if (!workbookEntry || !relsEntry) {
    throw new Error('Workbook XML relationships are missing.');
  }

  const workbookXml = workbookEntry.getData().toString('utf8');
  const relsXml = relsEntry.getData().toString('utf8');
  const relationships = new Map();
  for (const match of relsXml.matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const id = getAttribute(match[0], 'Id');
    const target = getAttribute(match[0], 'Target');
    if (id && target) relationships.set(id, target);
  }

  const paths = new Map();
  for (const match of workbookXml.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = decodeXml(getAttribute(match[0], 'name'));
    const relationshipId = getAttribute(match[0], 'r:id');
    const target = relationships.get(relationshipId);
    if (!name || !target) continue;
    const normalized = target.startsWith('/')
      ? target.replace(/^\/+/, '')
      : path.posix.normalize(path.posix.join('xl', target));
    paths.set(name.toLowerCase(), normalized);
  }
  return paths;
}

function findXmlCell(rowXml, address) {
  const addressPattern = escapeRegExp(address);
  const pattern = new RegExp(
    `<c\\b(?=[^>]*\\br="${addressPattern}")[^>]*(?:\\/>|>[\\s\\S]*?<\\/c>)`
  );
  const match = rowXml.match(pattern);
  return match ? match[0] : '';
}

function setXmlCell(xml, rowNumber, column, value, styleSourceColumn) {
  const rowPattern = new RegExp(
    `<row\\b(?=[^>]*\\br="${rowNumber}")[^>]*>[\\s\\S]*?<\\/row>`
  );
  const rowMatch = xml.match(rowPattern);
  if (!rowMatch) {
    throw new Error(`Worksheet XML does not contain row ${rowNumber}.`);
  }

  const address = `${XLSX.utils.encode_col(column)}${rowNumber}`;
  const existingCell = findXmlCell(rowMatch[0], address);
  const sourceAddress = `${XLSX.utils.encode_col(styleSourceColumn)}${rowNumber}`;
  const sourceCell = existingCell || findXmlCell(rowMatch[0], sourceAddress);
  const style = sourceCell ? getAttribute(sourceCell, 's') : '';
  const styleAttribute = style ? ` s="${style}"` : '';
  const cellXml = `<c r="${address}"${styleAttribute} t="inlineStr"><is><t>${encodeXml(value ?? '')}</t></is></c>`;

  let updatedRow;
  if (existingCell) {
    updatedRow = rowMatch[0].replace(existingCell, cellXml);
  } else {
    updatedRow = rowMatch[0].replace('</row>', `${cellXml}</row>`);
  }

  const maxColumn = column + 1;
  updatedRow = updatedRow.replace(/\bspans="(\d+):(\d+)"/, (_, start, end) =>
    `spans="${start}:${Math.max(Number(end), maxColumn)}"`
  );
  return xml.replace(rowMatch[0], updatedRow);
}

function patchWorksheetXml(xml, layout, rowUpdates) {
  const headerRowNumber = layout.headerRow + 1;
  const headerStyleColumn = Math.max(layout.instanceColumn, layout.statusColumn - 1);
  let updated = setXmlCell(
    xml,
    headerRowNumber,
    layout.statusColumn,
    STATUS_HEADER,
    headerStyleColumn
  );
  updated = setXmlCell(
    updated,
    headerRowNumber,
    layout.referenceColumn,
    REFERENCE_HEADER,
    layout.statusColumn
  );

  for (const rowUpdate of rowUpdates) {
    const rowNumber = rowUpdate.row + 1;
    updated = setXmlCell(
      updated,
      rowNumber,
      layout.statusColumn,
      rowUpdate.status,
      layout.instanceColumn
    );
    updated = setXmlCell(
      updated,
      rowNumber,
      layout.referenceColumn,
      rowUpdate.reference,
      layout.statusColumn
    );
  }

  const dimensionEnd = {
    r: Math.max(layout.range.e.r, ...rowUpdates.map(update => update.row)),
    c: Math.max(layout.range.e.c, layout.statusColumn, layout.referenceColumn)
  };
  const dimension = XLSX.utils.encode_range(layout.range.s, dimensionEnd);
  if (/<dimension\b[^>]*\bref="[^"]*"[^>]*\/>/.test(updated)) {
    updated = updated.replace(
      /(<dimension\b[^>]*\bref=")[^"]*("[^>]*\/>)/,
      `$1${dimension}$2`
    );
  }
  return updated;
}

function atomicPatchXlsx(excelPath, sheetUpdates) {
  const tempPath = path.join(
    path.dirname(excelPath),
    `.${path.basename(excelPath)}.${process.pid}.${Date.now()}.tmp.xlsx`
  );

  try {
    const zip = new AdmZip(excelPath);
    const worksheetPaths = getWorksheetPaths(zip);
    for (const [sheetName, update] of sheetUpdates.entries()) {
      const worksheetPath = worksheetPaths.get(sheetName.toLowerCase());
      const entry = worksheetPath ? zip.getEntry(worksheetPath) : null;
      if (!entry) throw new Error(`Could not locate worksheet XML for "${sheetName}".`);
      const xml = entry.getData().toString('utf8');
      zip.updateFile(
        worksheetPath,
        Buffer.from(patchWorksheetXml(xml, update.layout, update.rows), 'utf8')
      );
    }

    zip.writeZip(tempPath);
    XLSX.readFile(tempPath, { cellStyles: true });
    fs.renameSync(tempPath, excelPath);
  } catch (error) {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {}
    throw new Error(
      `Could not update Excel file "${excelPath}". ` +
      `Ensure it is closed in Excel and that you have write permission. ${error.message}`
    );
  }
}

function isReferenceProducer(step) {
  if (String(step?.sharedStateOut || '').trim()) return true;
  const spec = path.basename(String(step?.spec || '')).toLowerCase();
  if (spec.includes('verification') || spec.includes('verify')) return false;
  return /(creation|create|endtoend|issuance|remittance|lodgement|funding|cashdeposit|cashwithdrawal|transactionmaintainence|hsimadd|standinginstructionaddition|transfer-to-)/i.test(spec);
}

function validReference(value) {
  if (value === undefined || value === null) return '';
  const text = String(value).trim();
  if (!text || /^not captured$/i.test(text)) return '';
  return text;
}

function firstReference(values) {
  for (const value of values) {
    const reference = validReference(value);
    if (reference) return reference;
  }
  return '';
}

class ExcelExecutionResults {
  constructor(excelPath, flowName, steps) {
    this.excelPath = excelPath;
    this.flowName = flowName;
    this.steps = steps;
    this.targets = new Map();
    this.stepTokens = new WeakMap();
    this.releaseWorkbookLock = null;

    steps.forEach((step, index) => {
      const token = `${index + 1}:${step.spec || 'unknown'}`;
      this.stepTokens.set(step, token);
      for (const instance of parseInstances(step.dataRowId)) {
        this.ensureTarget(step, instance).plannedTokens.add(token);
      }
    });
  }

  getStepToken(step) {
    return this.stepTokens.get(step) || `${step.spec || 'unknown'}:${step.dataSheet || ''}:${step.dataRowId || ''}`;
  }

  ensureTarget(step, instance) {
    const sheetName = String(step.dataSheet || '').trim();
    if (!sheetName) return null;
    const normalizedInstance = normalizeInstance(instance);
    const key = `${sheetName.toLowerCase()}::${normalizedInstance}`;
    if (!this.targets.has(key)) {
      this.targets.set(key, {
        key,
        sheetName,
        instance: normalizedInstance,
        plannedTokens: new Set(),
        tokenStatuses: new Map(),
        status: 'NOT EXECUTED',
        reference: ''
      });
    }
    return this.targets.get(key);
  }

  acquire() {
    if (!this.releaseWorkbookLock) {
      this.releaseWorkbookLock = acquireFileLock(
        `${this.excelPath}.automation.lock`,
        `Excel workbook "${this.excelPath}"`
      );
    }
  }

  release() {
    if (this.releaseWorkbookLock) {
      this.releaseWorkbookLock();
      this.releaseWorkbookLock = null;
    }
  }

  initialize() {
    this.acquire();
    for (const target of this.targets.values()) {
      target.status = 'NOT EXECUTED';
      target.reference = '';
    }
    this.flush();
  }

  beginStep(step, instances) {
    const token = this.getStepToken(step);
    for (const instance of instances) {
      const target = this.ensureTarget(step, instance);
      if (!target) continue;
      target.plannedTokens.add(token);
      target.tokenStatuses.set(token, 'IN PROGRESS');
      target.status = this.computeStatus(target, false);
    }
    this.flush();
  }

  completeStep(step, stepResult, requestedInstances, sharedState) {
    const token = this.getStepToken(step);
    const results = stepResult.instanceResults || {};

    for (const instance of requestedInstances) {
      const target = this.ensureTarget(step, instance);
      if (!target) continue;
      target.plannedTokens.add(token);

      const result = results[String(instance)];
      const rawStatus = String(result?.status || '').toLowerCase();
      let status = 'NOT EXECUTED';
      if (rawStatus === 'passed') status = 'PASS';
      else if (rawStatus === 'failed' || (!result && stepResult.exitCode !== 0)) status = 'FAIL';
      target.tokenStatuses.set(token, status);

      if (isReferenceProducer(step)) {
        const reference = this.extractReference(step, instance, requestedInstances, sharedState);
        if (reference) target.reference = reference;
      }
      target.status = this.computeStatus(target, false);
    }
    this.flush();
  }

  failInProgress() {
    for (const target of this.targets.values()) {
      for (const [token, status] of target.tokenStatuses.entries()) {
        if (status === 'IN PROGRESS') target.tokenStatuses.set(token, 'FAIL');
      }
      target.status = this.computeStatus(target, true);
    }
    this.flush();
  }

  finalize() {
    for (const target of this.targets.values()) {
      target.status = this.computeStatus(target, true);
    }
    this.flush();
  }

  computeStatus(target, final) {
    const statuses = Array.from(target.tokenStatuses.values());
    if (statuses.includes('FAIL')) return 'FAIL';
    if (statuses.includes('IN PROGRESS')) return final ? 'FAIL' : 'IN PROGRESS';

    const allPassed =
      target.plannedTokens.size > 0 &&
      Array.from(target.plannedTokens).every(token => target.tokenStatuses.get(token) === 'PASS');
    if (allPassed) return 'PASS';
    if (!final && statuses.includes('PASS')) return 'IN PROGRESS';
    return 'NOT EXECUTED';
  }

  extractReference(step, instance, requestedInstances, state) {
    const instanceData = state?.[this.flowName]?.instances?.[String(instance)] || {};
    const outputKey = String(step.sharedStateOut || '').trim();
    const outputContainer = outputKey ? state?.[outputKey] : undefined;
    const directOutput = outputContainer && typeof outputContainer === 'object'
      ? outputContainer[String(instance)]
      : outputContainer;

    const direct = firstReference([
      instanceData.transactionReference,
      outputKey ? instanceData[outputKey] : undefined,
      instanceData.transactionId,
      instanceData.paymentOrderId,
      instanceData.accountId,
      instanceData.standingInstructionId,
      instanceData.collateralId,
      instanceData.demandDraftId,
      instanceData.demandDraftCancellationId,
      instanceData.inventoryVaultId,
      instanceData.inventoryDoubleLockId,
      directOutput,
      state?.transactionByInstance?.[String(instance)]
    ]);
    if (direct) return direct;

    const rowValues = this.readTargetRowValues(step.dataSheet, instance);
    const sharedKey = validReference(rowValues.sharedkey);
    const schemeCode = validReference(rowValues.schemecode);
    const mapReference = firstReference([
      sharedKey ? state?.termDepositAccounts?.[sharedKey] : undefined,
      schemeCode ? state?.termDepositAccounts?.[schemeCode] : undefined,
      sharedKey ? state?.topUpDepositAccounts?.[sharedKey] : undefined,
      schemeCode ? state?.topUpDepositAccounts?.[schemeCode] : undefined,
      sharedKey ? state?.loanAccounts?.[sharedKey] : undefined
    ]);
    if (mapReference) return mapReference;

    // A top-level value is safe only when this step executes one instance.
    if (requestedInstances.length === 1) {
      const customerType = String(step.customerType || '').toLowerCase();
      return firstReference([
        customerType ? state?.cifs?.[customerType]?.cifId : undefined,
        state?.cifId,
        state?.loanAccountNumber,
        state?.loanAccountId,
        state?.standingInstructionId,
        state?.hpordmId,
        state?.transactionId,
        outputKey ? state?.[outputKey] : undefined
      ]);
    }
    return '';
  }

  readTargetRowValues(sheetName, instance) {
    if (!sheetName) return {};
    const workbook = XLSX.readFile(this.excelPath, { cellStyles: true });
    const actualName = workbook.SheetNames.find(
      name => name.toLowerCase() === String(sheetName).toLowerCase()
    );
    if (!actualName) return {};
    const sheet = workbook.Sheets[actualName];
    const layout = getSheetLayout(sheet, actualName);
    const rows = findInstanceRows(sheet, layout, instance);
    return rows.length > 0 ? getRowValues(sheet, layout, rows[0]) : {};
  }

  flush() {
    if (this.targets.size === 0) return;

    let workbook;
    try {
      workbook = XLSX.readFile(this.excelPath, {
        cellStyles: true,
        cellFormula: true,
        cellNF: true,
        cellDates: true
      });
    } catch (error) {
      throw new Error(`Could not read Excel file "${this.excelPath}": ${error.message}`);
    }

    const layouts = new Map();
    const sheetUpdates = new Map();
    for (const target of this.targets.values()) {
      const actualName = workbook.SheetNames.find(
        name => name.toLowerCase() === target.sheetName.toLowerCase()
      );
      if (!actualName) {
        throw new Error(`Excel file "${this.excelPath}" does not contain worksheet "${target.sheetName}".`);
      }

      const sheet = workbook.Sheets[actualName];
      let layout = layouts.get(actualName);
      if (!layout) {
        layout = getSheetLayout(sheet, actualName);
        layouts.set(actualName, layout);
      }

      const rows = findInstanceRows(sheet, layout, target.instance);
      if (rows.length === 0) {
        throw new Error(
          `Could not find instance ${target.instance} in worksheet "${actualName}". ` +
          'No execution-result cells were updated.'
        );
      }

      for (const row of rows) {
        if (!sheetUpdates.has(actualName)) {
          sheetUpdates.set(actualName, { layout, rows: [] });
        }
        sheetUpdates.get(actualName).rows.push({
          row,
          status: target.status,
          reference: target.reference
        });
      }
    }

    if (path.extname(this.excelPath).toLowerCase() === '.xlsx') {
      atomicPatchXlsx(this.excelPath, sheetUpdates);
    } else {
      for (const [actualName, update] of sheetUpdates.entries()) {
        const sheet = workbook.Sheets[actualName];
        for (const rowUpdate of update.rows) {
          const neighboringCell = sheet[XLSX.utils.encode_cell({
            r: rowUpdate.row,
            c: Math.max(update.layout.instanceColumn, update.layout.statusColumn - 1)
          })];
          setStringCell(
            sheet,
            rowUpdate.row,
            update.layout.statusColumn,
            rowUpdate.status,
            neighboringCell
          );
          setStringCell(
            sheet,
            rowUpdate.row,
            update.layout.referenceColumn,
            rowUpdate.reference,
            neighboringCell
          );
        }
      }
      atomicWriteWorkbook(workbook, this.excelPath);
    }
  }
}

module.exports = {
  STATUS_HEADER,
  REFERENCE_HEADER,
  ExcelExecutionResults,
  acquireFileLock,
  getExcelArgument,
  isExcelPath,
  parseInstances,
  resolveAndValidateExcel
};

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const test = require('node:test');
const AdmZip = require('adm-zip');
const XLSX = require('xlsx');

const {
  ExcelExecutionResults,
  acquireFileLock,
  getExcelArgument,
  resolveAndValidateExcel
} = require('./excelExecutionResults');

function createWorkbook(filePath) {
  const workbook = XLSX.utils.book_new();
  const dataSheet = XLSX.utils.aoa_to_sheet([
    ['instance', 'inputValue'],
    [1, 'first'],
    [2, 'second']
  ]);
  const suspendSheet = XLSX.utils.aoa_to_sheet([
    ['instance', 'cifId'],
    [3, '000123']
  ]);
  const formulaSheet = XLSX.utils.aoa_to_sheet([
    ['value', 'formula'],
    [2, { t: 'n', f: 'A2*2', v: 4 }]
  ]);
  XLSX.utils.book_append_sheet(workbook, dataSheet, 'AccountData');
  XLSX.utils.book_append_sheet(workbook, suspendSheet, 'SuspendData');
  XLSX.utils.book_append_sheet(workbook, formulaSheet, 'Unrelated');
  XLSX.writeFile(workbook, filePath);
}

function readRows(filePath, sheetName) {
  const workbook = XLSX.readFile(filePath, { cellFormula: true });
  return {
    workbook,
    rows: XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' })
  };
}

test('resolves bare, relative, and absolute Excel paths', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clarien-path-'));
  const dataDir = path.join(root, 'data');
  const externalDir = path.join(root, 'business files');
  fs.mkdirSync(dataDir);
  fs.mkdirSync(externalDir);
  const defaultFile = path.join(dataDir, 'user.xlsx');
  const externalFile = path.join(externalDir, 'external.xlsx');
  createWorkbook(defaultFile);
  createWorkbook(externalFile);

  assert.equal(resolveAndValidateExcel('user.xlsx', root, dataDir), defaultFile);
  assert.equal(
    resolveAndValidateExcel(path.join('business files', 'external.xlsx'), root, dataDir),
    externalFile
  );
  assert.equal(resolveAndValidateExcel(externalFile, root, dataDir), externalFile);
  assert.throws(
    () => resolveAndValidateExcel('missing.xlsx', root, dataDir),
    /Excel file not found/
  );
});

test('selects the last non-option Excel argument without changing the suite argument', () => {
  assert.equal(
    getExcelArgument(['savingsAccount', '--dry-run', 'userA-test-data.xlsx']),
    'userA-test-data.xlsx'
  );
  assert.equal(
    getExcelArgument(['savingsAccount', 'userA-test-data.xlsx', '--dry-run']),
    'userA-test-data.xlsx'
  );
  assert.equal(getExcelArgument(['savingsAccount', '--dry-run']), null);
});

test('updates only selected rows and retains a generated reference after failure', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clarien-results-'));
  const selectedFile = path.join(root, 'selected.xlsx');
  const otherFile = path.join(root, 'other.xlsx');
  createWorkbook(selectedFile);
  createWorkbook(otherFile);
  const untouchedBefore = fs.readFileSync(otherFile);

  const creationStep = {
    spec: 'tests/accountcreation.spec.ts',
    dataSheet: 'AccountData',
    dataRowId: '1,2'
  };
  const verificationStep = {
    spec: 'tests/accountverification.spec.ts',
    dataSheet: 'AccountData',
    dataRowId: '1'
  };
  const writer = new ExcelExecutionResults(
    selectedFile,
    'accountFlow',
    [creationStep, verificationStep]
  );

  try {
    writer.initialize();
    let result = readRows(selectedFile, 'AccountData');
    assert.equal(result.rows[0]['Execution Status'], 'NOT EXECUTED');
    assert.equal(result.rows[0]['Transaction Reference'], '');

    writer.beginStep(creationStep, ['1', '2']);
    writer.completeStep(
      creationStep,
      {
        exitCode: 1,
        instanceResults: {
          1: { status: 'passed' },
          2: { status: 'failed' }
        }
      },
      ['1', '2'],
      {
        accountFlow: {
          instances: {
            1: { status: 'passed', accountId: '7500000001' },
            2: { status: 'failed', accountId: '7500000002' }
          }
        }
      }
    );

    result = readRows(selectedFile, 'AccountData');
    assert.equal(result.rows[0]['Execution Status'], 'IN PROGRESS');
    assert.equal(result.rows[0]['Transaction Reference'], '7500000001');
    assert.equal(result.rows[1]['Execution Status'], 'FAIL');
    assert.equal(result.rows[1]['Transaction Reference'], '7500000002');

    writer.beginStep(verificationStep, ['1']);
    writer.completeStep(
      verificationStep,
      {
        exitCode: 1,
        instanceResults: { 1: { status: 'failed' } }
      },
      ['1'],
      { accountFlow: { instances: { 1: { status: 'failed', accountId: '7500000001' } } } }
    );
    writer.finalize();

    result = readRows(selectedFile, 'AccountData');
    assert.equal(result.rows[0]['Execution Status'], 'FAIL');
    assert.equal(result.rows[0]['Transaction Reference'], '7500000001');
    assert.equal(result.rows[0].inputValue, 'first');
    assert.equal(result.workbook.Sheets.Unrelated.B2.f, 'A2*2');
    assert.deepEqual(fs.readFileSync(otherFile), untouchedBefore);

    const headers = XLSX.utils.sheet_to_json(result.workbook.Sheets.AccountData, {
      header: 1,
      defval: ''
    })[0];
    assert.equal(headers.filter(value => value === 'Execution Status').length, 1);
    assert.equal(headers.filter(value => value === 'Transaction Reference').length, 1);
  } finally {
    writer.release();
  }
});

test('uses Playwright status without requiring shared state or a reference', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clarien-suspend-'));
  const filePath = path.join(root, 'suspend.xlsx');
  createWorkbook(filePath);
  const step = {
    spec: 'tests/crmCIFCorporateSuspend.spec.ts',
    dataSheet: 'SuspendData',
    dataRowId: '3'
  };
  const writer = new ExcelExecutionResults(filePath, 'crmCIFCorporate', [step]);

  try {
    writer.initialize();
    writer.beginStep(step, ['3']);
    writer.completeStep(
      step,
      { exitCode: 0, instanceResults: { 3: { status: 'passed' } } },
      ['3'],
      {}
    );
    writer.finalize();

    const { rows } = readRows(filePath, 'SuspendData');
    assert.equal(rows[0]['Execution Status'], 'PASS');
    assert.equal(rows[0]['Transaction Reference'], '');
  } finally {
    writer.release();
  }
});

test('re-execution clears stale selected-row results and reuses columns', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clarien-rerun-'));
  const filePath = path.join(root, 'rerun.xlsx');
  createWorkbook(filePath);
  const step = {
    spec: 'tests/accountcreation.spec.ts',
    dataSheet: 'AccountData',
    dataRowId: '1'
  };

  const firstRun = new ExcelExecutionResults(filePath, 'accountFlow', [step]);
  try {
    firstRun.initialize();
    firstRun.beginStep(step, ['1']);
    firstRun.completeStep(
      step,
      { exitCode: 0, instanceResults: { 1: { status: 'passed' } } },
      ['1'],
      { accountFlow: { instances: { 1: { accountId: '7500000001' } } } }
    );
    firstRun.finalize();
  } finally {
    firstRun.release();
  }

  const secondRun = new ExcelExecutionResults(filePath, 'accountFlow', [step]);
  try {
    secondRun.initialize();
    const { workbook, rows } = readRows(filePath, 'AccountData');
    assert.equal(rows[0]['Execution Status'], 'NOT EXECUTED');
    assert.equal(rows[0]['Transaction Reference'], '');
    assert.equal(rows[1]['Execution Status'], '');

    const headers = XLSX.utils.sheet_to_json(workbook.Sheets.AccountData, {
      header: 1,
      defval: ''
    })[0];
    assert.equal(headers.filter(value => value === 'Execution Status').length, 1);
    assert.equal(headers.filter(value => value === 'Transaction Reference').length, 1);
  } finally {
    secondRun.release();
  }
});

test('preserves existing workbook data-validation XML', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clarien-format-'));
  const filePath = path.join(root, 'formatted.xlsx');
  createWorkbook(filePath);

  const zip = new AdmZip(filePath);
  const sheetEntry = zip.getEntry('xl/worksheets/sheet1.xml');
  const sheetXml = sheetEntry.getData().toString('utf8').replace(
    '</worksheet>',
    '<dataValidations count="1"><dataValidation type="list" sqref="B2">' +
      '<formula1>"first,second"</formula1></dataValidation></dataValidations></worksheet>'
  );
  zip.updateFile('xl/worksheets/sheet1.xml', Buffer.from(sheetXml, 'utf8'));
  zip.writeZip(filePath);

  const step = {
    spec: 'tests/accountcreation.spec.ts',
    dataSheet: 'AccountData',
    dataRowId: '1'
  };
  const writer = new ExcelExecutionResults(filePath, 'accountFlow', [step]);
  try {
    writer.initialize();
  } finally {
    writer.release();
  }

  const updatedZip = new AdmZip(filePath);
  const updatedXml = updatedZip.getEntry('xl/worksheets/sheet1.xml').getData().toString('utf8');
  assert.match(updatedXml, /<dataValidations count="1">/);
  assert.match(updatedXml, /<formula1>"first,second"<\/formula1>/);
});

test('prevents concurrent use of the same execution lock', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clarien-lock-'));
  const lockPath = path.join(root, 'run.lock');
  const release = acquireFileLock(lockPath, 'test execution');
  try {
    assert.throws(
      () => acquireFileLock(lockPath, 'test execution'),
      /already in use/
    );
  } finally {
    release();
  }
  assert.equal(fs.existsSync(lockPath), false);
});

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');
const { resolve: resolveCrmStep } = require('./crmDataResolver');
const { resolve: resolveFlowData, resolveProduct } = require('./flowDataResolver');

const suiteName = process.argv[2];
const cwd = path.resolve(__dirname, '..');
const approvedDataDir = path.resolve(cwd, 'data');

function resolveRunExcel(fileName, envPath, defaultName) {
  const input = fileName || envPath || defaultName;
  if (!input) {
    throw new Error('Excel file name or TEST_DATA_EXCEL_PATH environment variable is required.');
  }
  const resolved = path.isAbsolute(input) ? input : path.resolve(approvedDataDir, input);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Excel file not found: ${resolved}`);
  }
  const rel = path.relative(approvedDataDir, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Excel file must be inside the approved data directory.');
  }
  const ext = path.extname(resolved).toLowerCase();
  if (ext !== '.xlsx' && ext !== '.xls') {
    throw new Error('Only .xlsx or .xls Excel files are accepted.');
  }
  return resolved;
}

let resolvedExcelPath;
try {
  resolvedExcelPath = resolveRunExcel(process.argv[3], process.env.TEST_DATA_EXCEL_PATH, 'test-data.xlsx');
  process.env.TEST_DATA_EXCEL_PATH = resolvedExcelPath;
} catch (e) {
  console.error(`Error: ${e.message}`);
  console.error('Usage: node scripts/runOrdered.js <suiteName> [<excelFileName>]');
  process.exit(1);
}

if (!suiteName) {
  console.error('Usage: node scripts/runOrdered.js <suiteName> [<excelFileName>]');
  process.exit(1);
}

const testOrder = require(path.resolve(__dirname, '../tests/config/testOrder.json'));
const FLOW6_DATA = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/flow6.json'), 'utf8'));
const FLOW9_DATA = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/flow9.json'), 'utf8'));
const FLOW10_DATA = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../data/flow10.json'), 'utf8'));

const sharedStateFile = path.resolve(__dirname, '../data/shared-state.json');
// Ensure a fresh, empty shared-state.json is always present before any spec runs.
if (fs.existsSync(sharedStateFile)) {
  fs.unlinkSync(sharedStateFile);
}
fs.writeFileSync(sharedStateFile, '{}', 'utf8');
console.log(`[runOrdered] Ensured shared state file exists: ${sharedStateFile}`);


const headed = process.env.CI ? '' : '--headed';
const patchScript = path.resolve(__dirname, 'patch-fs.js').replace(/\\/g, '/');
const env = {
  ...process.env,
  NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require "${patchScript}"`.trim(),
  PLAYWRIGHT_NO_CLEAR_ALLURE: '1',
  TEST_DATA_EXCEL_PATH: resolvedExcelPath,
};

if (suiteName === 'flow6' || suiteName === 'flow9') {
  env.APPLICATION_DATE = '01-10-2026';
}

function readSharedStateJson() {
  try {
    return JSON.parse(fs.readFileSync(sharedStateFile, 'utf-8'));
  } catch {
    return {};
  }
}

function getFlow6StepEnv(file, state, htmOccurrence, modOccurrence, lastHtmOverrides) {
  const accountId = state?.accountId;
  const overrides = {};

  if (suiteName !== 'flow6') return overrides;

  if (file.includes('accountfundingcurrentaccount.spec.ts')) {
    const created = accountId ?? '__ACCOUNT__';
    if (htmOccurrence === 1) {
      overrides.FLOW6_HTM_DEBIT = FLOW6_DATA.htmAccounts.debit;
      overrides.FLOW6_HTM_CREDIT = created;
      overrides.FLOW6_HTM_AMOUNT = FLOW6_DATA.initialFundingAmount;
    } else if (htmOccurrence === 2) {
      overrides.FLOW6_HTM_DEBIT = created;
      overrides.FLOW6_HTM_CREDIT = FLOW6_DATA.htmAccounts.credit;
      overrides.FLOW6_HTM_AMOUNT = FLOW6_DATA.secondaryFundingAmount;
    }
    overrides.FLOW6_HTM_SOL_ID = FLOW6_DATA.currentAccounts[0].solId;
  }

  if (file.includes('transfermaintainenceverification.spec.ts') && lastHtmOverrides) {
    Object.assign(overrides, lastHtmOverrides);
  }

  if (file.includes('currentaccountmodification.spec.ts')) {
    overrides.FLOW6_DISPATCH_MODE = modOccurrence === 1 ? 'no dispatch' : 'email';
    overrides.FLOW6_ACCOUNT_STATUS = 'inactive';
  }

  if (file.includes('currentaccountmodifyverification.spec.ts')) {
    overrides.FLOW6_DISPATCH_MODE = modOccurrence === 1 ? 'no dispatch' : 'email';
    overrides.FLOW6_ACCOUNT_STATUS = 'inactive';
  }

  return overrides;
}


function getFlow7StepEnv(file, state, htmOccurrence, savingsModOccurrence, lastHtmOverrides) {
  const accountId = state?.accountId;
  const overrides = {};

  if (file.includes('savingsaccountcreationverify.spec.ts')) {
    overrides.FLOW7_CREATION_VERIFY_ACCOUNT = accountId ?? '__ACCOUNT__';
    overrides.FLOW7_CREATION_VERIFY_SCREEN = 'HOAACVSB';
  }

  if (file.includes('accountfundingsavingsaccount.spec.ts')) {
    const created = accountId ?? '__ACCOUNT__';
    if (htmOccurrence === 1) {
      // Keep the spec defaults (6000123165 debit, created credit); initial funding uses flow7.json.
    } else if (htmOccurrence === 2) {
      overrides.FLOW7_HTM_DEBIT = created;
      overrides.FLOW7_HTM_CREDIT = '7500001512';
      overrides.FLOW7_HTM_AMOUNT = '100';
    } else if (htmOccurrence === 3) {
      // Assumption: third HTM moves back from 7500001512 to the created savings account.
      overrides.FLOW7_HTM_DEBIT = '7500001512';
      overrides.FLOW7_HTM_CREDIT = created;
      overrides.FLOW7_HTM_AMOUNT = '100';
    }
    overrides.FLOW7_HTM_CCY = 'BMD';
    overrides.FLOW7_HTM_SOL_ID = '100';
  }

  if (file.includes('transfermaintainenceverification.spec.ts') && lastHtmOverrides) {
    Object.assign(overrides, lastHtmOverrides);
  }

  if (file.includes('savingsaccountmodification.spec.ts')) {
    overrides.FLOW7_SAVINGS_DISPATCH = savingsModOccurrence === 1 ? 'no dispatch' : 'email';
  }

  return overrides;
}

function getFlow10StepEnv(file) {
  if (suiteName !== 'flow10') return {};
  const overrides = {
    CIF_MOD_FLOW: 'flow10',
    CIF_ID: FLOW10_DATA.cifId,
    FLOW9_CIF_ID: FLOW10_DATA.cifId,
    FLOW9_LAST_NAME: FLOW10_DATA.lastName,
    FLOW9_PHONE_NO: FLOW10_DATA.phone.phoneNo,
    FLOW7_SAVINGS_DISPATCH: FLOW10_DATA.savingsDispatchMode,
    FLOW10_JOINT_HOLDERS: JSON.stringify(FLOW10_DATA.jointHolders),
  };
  if (file.includes('hpordm-remittance.spec.ts')) {
    // Let the spec read FLOW10_DATA directly via the CIF_MOD_FLOW env
    overrides.FLOW10_PAYMENT_ORDER_AMOUNTS = JSON.stringify(FLOW10_DATA.paymentOrderAmounts || {});
  }
  return overrides;
}

function getTopUpStepEnv(file, state) {
  if (suiteName !== 'topupdeposit') return {};
  const accounts = state?.topUpDepositAccounts || {};
  const overrides = {};
  if (file.includes('accountfundingsavingsaccount.spec.ts')) {
    const acccoAccount = accounts['ACCCO'];
    const accplAccount = accounts['ACCPL'];
    if (acccoAccount && accplAccount) {
      overrides.TOPUP_FUNDING_CREDIT_ACCOUNTS = [acccoAccount, accplAccount].join(',');
      overrides.TOPUP_FUNDING_DEBIT_ACCOUNT = '6000123165';
      overrides.TOPUP_FUNDING_AMOUNT = '1000';
      overrides.TOPUP_FUNDING_CURRENCY = 'BMD';
      overrides.TOPUP_FUNDING_SOL_ID = '100';
    }
  }
  return overrides;
}

function getFlow9StepEnv(file, state, htmOccurrence, modOccurrence, lastHtmOverrides) {
  const accountId = state?.accountId;
  const overrides = {};

  if (suiteName !== 'flow9') return overrides;

  if (file.includes('currentaccountcreationverify.spec.ts')) {
    overrides.FLOW9_CURRENT_ACCOUNT_ID = accountId ?? '__ACCOUNT__';
  }

  if (file.includes('accountfundingcurrentaccount.spec.ts')) {
    const created = accountId ?? '__ACCOUNT__';
    if (htmOccurrence === 1) {
      overrides.FLOW9_HTM_DEBIT = FLOW9_DATA.htmAccounts.debit;
      overrides.FLOW9_HTM_CREDIT = created;
      overrides.FLOW9_HTM_AMOUNT = FLOW9_DATA.initialFundingAmount;
    } else if (htmOccurrence === 2) {
      overrides.FLOW9_HTM_DEBIT = created;
      overrides.FLOW9_HTM_CREDIT = FLOW9_DATA.htmAccounts.credit;
      overrides.FLOW9_HTM_AMOUNT = FLOW9_DATA.secondaryFundingAmount;
    }
    overrides.FLOW9_HTM_SOL_ID = FLOW9_DATA.currentAccounts[0].solId;
  }

  if (file.includes('transfermaintainenceverification.spec.ts') && lastHtmOverrides) {
    Object.assign(overrides, lastHtmOverrides);
  }

  if (file.includes('currentaccountmodification.spec.ts')) {
    overrides.FLOW9_DISPATCH_MODE = modOccurrence === 1 ? FLOW9_DATA.modification.dispatchMode : 'email';
    overrides.FLOW9_ACCOUNT_STATUS = FLOW9_DATA.modification.accountStatus || 'inactive';
  }

  if (file.includes('currentaccountmodifyverification.spec.ts')) {
    overrides.FLOW9_DISPATCH_MODE = modOccurrence === 1 ? FLOW9_DATA.modification.dispatchMode : 'email';
    overrides.FLOW9_ACCOUNT_STATUS = FLOW9_DATA.modification.accountStatus || 'inactive';
  }

  if (file.includes('Retailcifmodification.spec.ts')) {
    overrides.FLOW9_PHONE_NO = FLOW9_DATA.phone.phoneNo;
    overrides.FLOW9_STREET_NAME = FLOW9_DATA.address.streetName;
    overrides.FLOW9_POSTAL_CODE = FLOW9_DATA.address.postalCode;
    overrides.FLOW9_LAST_NAME = FLOW9_DATA.lastName;
    overrides.FLOW9_CIF_ID = FLOW9_DATA.cifId;
  }

  if (file.includes('hpordm-remittance.spec.ts')) {
    overrides.FLOW9_CURRENT_ACCOUNT_ID = accountId ?? FLOW9_DATA.htmAccounts.credit;
  }

  return overrides;
}

const flowConfigWorkbook = fs.existsSync(resolvedExcelPath)
  ? xlsx.read(fs.readFileSync(resolvedExcelPath), { type: 'buffer' })
  : null;

function getFlowFromExcel(suiteName, workbook) {
  const excelPath = process.env.TEST_DATA_EXCEL_PATH;
  if (!excelPath || !fs.existsSync(excelPath)) return null;
  const wb = workbook || xlsx.read(fs.readFileSync(excelPath), { type: 'buffer' });
  if (!wb.Sheets['FlowConfig']) return null;

  const rows = xlsx.utils.sheet_to_json(wb.Sheets['FlowConfig']);
  const steps = rows.filter(
    r => String(r.flowName).toLowerCase() === suiteName.toLowerCase() && String(r.enabled).toUpperCase() !== 'N'
  );
  if (steps.length === 0) return null;

  const sorted = steps.sort((a, b) => Number(a.step) - Number(b.step));
  const files = sorted.map(s => s.spec);
  return { files, steps: sorted };
}

function resolveFlow(suiteName, workbook) {
  const fromExcel = getFlowFromExcel(suiteName, workbook);
  if (fromExcel) return fromExcel;
  if (testOrder[suiteName.toLowerCase()]) return { files: testOrder[suiteName.toLowerCase()] };
  console.error(`Suite "${suiteName}" not found in FlowConfig or testOrder.json.`);
  process.exit(1);
}

function writeLastRunManifest() {
  const resultsDir = path.resolve(cwd, 'reports', 'allureReports');
  const allFiles = fs.existsSync(resultsDir)
    ? fs.readdirSync(resultsDir).filter(f => f.endsWith('-result.json'))
    : [];
  const resultFiles = allFiles
    .filter(f => {
      try {
        return fs.statSync(path.join(resultsDir, f)).mtime.getTime() >= startTime;
      } catch (e) {
        return false;
      }
    })
    .sort();
  const manifest = { suite: suiteName, startTime, timestamp: new Date().toISOString(), specFiles: files, files: resultFiles };
  fs.writeFileSync(path.resolve(cwd, 'reports', '.last-run.json'), JSON.stringify(manifest, null, 2), 'utf8');
}

// Shared state is cleared at the start of every run so the suite populates it freshly.

// Seed shared state for the data-driven flow10 suite
if (suiteName === 'flow10') {
  fs.writeFileSync(sharedStateFile, JSON.stringify({
    cifId: FLOW10_DATA.cifId,
    accountId: FLOW10_DATA.savingsAccountId,
  }, null, 2), 'utf8');
  console.log(`[runOrdered] Seeded flow10 shared state: cifId=${FLOW10_DATA.cifId}, accountId=${FLOW10_DATA.savingsAccountId}`);
}

// Clean reports
const htmlReportDir = path.resolve(cwd, 'reports/htmlReport');
const allureResultsDir = path.resolve(cwd, 'reports/allureReports');
const allureReportDir = path.resolve(cwd, 'reports/allure-report');
[
  htmlReportDir,
  allureResultsDir,
  allureReportDir
].forEach(dir => {
  if (fs.existsSync(dir)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (err) {
      console.warn(`[runOrdered] Warning: could not clean ${dir} - ${err.code}: ${err.message}`);
    }
  }
});
console.log('Previous reports cleaned.\n');

const startTime = Date.now();
const flow = resolveFlow(suiteName, flowConfigWorkbook);
const files = flow.files;
const steps = flow.steps || [];
console.log(`Running suite: ${suiteName} (${files.length} spec(s))\n`);
let exitCode = 0;
let failedFile = '';
let htmOccurrence = 1;
let savingsModOccurrence = 1;
let flow6HtmOccurrence = 1;
let lastHtmOverrides = null;
let flow6ModOccurrence = 1;
let lastFlow6HtmOverrides = null;
let flow9HtmOccurrence = 1;
let flow9ModOccurrence = 1;
let lastFlow9HtmOverrides = null;
for (let i = 0; i < files.length; i++) {
  const file = files[i];
  console.log(`[${i + 1}/${files.length}] ${file}`);
  // Top-up deposit ordered flow should execute the configured instance exactly once;
  // do not rely on Playwright's CI retry setting for ordered steps.
  const retries = suiteName === 'topupdeposit' ? '--retries=0' : '';
  const command=`npx playwright test --workers=1 ${retries} ${file} ${headed}`.trim();
  //const command=`npx playwright test --workers=1 ${file}`;
  env.CIF_MOD_FLOW = suiteName;

  const state = readSharedStateJson();
  const flow7Overrides = getFlow7StepEnv(file, state, htmOccurrence, savingsModOccurrence, lastHtmOverrides);
  const flow6Overrides = getFlow6StepEnv(file, state, flow6HtmOccurrence, flow6ModOccurrence, lastFlow6HtmOverrides);
  const flow9Overrides = getFlow9StepEnv(file, state, flow9HtmOccurrence, flow9ModOccurrence, lastFlow9HtmOverrides);
  const flow10Overrides = getFlow10StepEnv(file);
  const topUpOverrides = getTopUpStepEnv(file, state);
  const stepOverrides = { ...flow7Overrides, ...flow6Overrides, ...flow9Overrides, ...flow10Overrides, ...topUpOverrides };

  // Inject step data for Excel-driven flows
  delete stepOverrides.CRM_STEP_DATA;
  delete stepOverrides.STEP_DATA;

  if (steps[i] && steps[i].dataSheet && steps[i].dataRowId != null) {
    if (steps[i].dataSheet === 'CRM' && steps[i].customerType) {
      const stepFile = resolveCrmStep(steps[i].customerType, Number(steps[i].dataRowId), 'CRM', flowConfigWorkbook, resolvedExcelPath);
      stepOverrides.CRM_STEP_DATA = stepFile;
    } else {
      const stepFile = resolveFlowData(steps[i].dataSheet, steps[i].dataRowId, path.resolve(cwd, 'data', 'flow-step-data.json'), resolvedExcelPath, flowConfigWorkbook);
      stepOverrides.STEP_DATA = stepFile;
    }
  }

  const dataRowId = steps[i]?.dataRowId != null ? String(steps[i].dataRowId).trim() : '';
  if (dataRowId && !dataRowId.includes(',')) {
    stepOverrides.INSTANCE = dataRowId;
  }

  // Top-up deposit HTM funding reuses the existing savings-funding transfer row.
  if (suiteName === 'topupdeposit' && file.includes('accountfundingsavingsaccount.spec.ts')) {
    const stepFile = resolveFlowData('TransferMaintenanceData', 2, path.resolve(cwd, 'data', 'flow-step-data.json'), resolvedExcelPath, flowConfigWorkbook);
    stepOverrides.STEP_DATA = stepFile;
  }

  // Inject HPORDM step data for the payment-order spec from FlowConfig
  if (file.includes('hpordm-remittance.spec.ts')) {
    try {
      const dataSheet = steps[i]?.dataSheet;
      const dataRowId = steps[i]?.dataRowId;
      if (dataSheet && dataRowId != null) {
        const stepFile = resolveFlowData(
          String(dataSheet).toUpperCase(),
          dataRowId,
          path.resolve(cwd, 'data', 'hpordm-step-data.json'),
          resolvedExcelPath,
          flowConfigWorkbook
        );
        stepOverrides.HPORDM_STEP_DATA = stepFile;
      } else {
        console.log('[runOrdered] HPORDM step missing dataSheet/dataRowId, skipping step-data injection');
      }
    } catch (e) {
      console.log(`[runOrdered] Could not resolve HPORDM step data: ${e.message}`);
    }
  } else {
    delete stepOverrides.HPORDM_STEP_DATA;
  }

  // Inject term deposit step data for any term-deposit spec (filtered by flowName)
  if (file.includes('Termdeposits')) {
    try {
      const stepFile = resolveProduct(
        'term_deposits',
        'termdeposit',
        path.resolve(cwd, 'data', 'term-deposit-step-data.json'),
        'termDepositTestData',
        { flowName: 'termdeposit', menuOption: 'HOAACTD', function: 'Add', enabled: 'Y' },
        resolvedExcelPath,
        flowConfigWorkbook
      );
      stepOverrides.TERM_DEPOSIT_STEP_DATA = stepFile;
    } catch (e) {
      console.log(`[runOrdered] Could not resolve term deposit step data: ${e.message}`);
    }
  } else {
    delete stepOverrides.TERM_DEPOSIT_STEP_DATA;
  }

  // Inject top-up deposit step data for the current instance
  if (file.includes('Topupdeposits')) {
    try {
      const stepFile = resolveFlowData(
        steps[i]?.dataSheet || 'topup_deposits',
        steps[i]?.dataRowId ?? 1,
        path.resolve(cwd, 'data', 'top-up-deposit-step-data.json'),
        resolvedExcelPath,
        flowConfigWorkbook
      );
      stepOverrides.TOP_UP_DEPOSIT_STEP_DATA = stepFile;
    } catch (e) {
      console.log(`[runOrdered] Could not resolve top-up deposit step data: ${e.message}`);
    }
  } else {
    delete stepOverrides.TOP_UP_DEPOSIT_STEP_DATA;
  }

  // Inject demand draft step data for any demand-draft spec.
  if (file.includes('demanddraft')) {
    try {
      const stepFile = resolveProduct(
        'demanddraft',
        'demanddraft',
        path.resolve(cwd, 'data', 'demand-draft-step-data.json'),
        'demandDraftTestData',
        { flowName: 'demanddraft', menuOption: 'HDDMI', function: 'Add', enabled: 'Y' },
        resolvedExcelPath,
        flowConfigWorkbook
      );
      stepOverrides.DD_STEP_DATA = stepFile;
    } catch (e) {
      console.log(`[runOrdered] Could not resolve demand draft step data: ${e.message}`);
    }
  } else {
    delete stepOverrides.DD_STEP_DATA;
  }

  const childEnv = { ...env, ...stepOverrides };

  try {
    execSync(command, {
      cwd,
      stdio: 'inherit',
      env: childEnv
    });
  } catch (e) {
    console.error(`\nExecution stopped.`);
    console.error(`Failed Spec: ${file}`);
    exitCode = 1;
    failedFile = file;
    break;
  }

  if (file.includes('accountfundingsavingsaccount.spec.ts')) {
    htmOccurrence++;
    lastHtmOverrides = stepOverrides;
  }
  if (file.includes('savingsaccountmodification.spec.ts')) {
    savingsModOccurrence++;
  }
  if (file.includes('accountfundingcurrentaccount.spec.ts')) {
    flow6HtmOccurrence++;
    lastFlow6HtmOverrides = flow6Overrides;
  }
  if (file.includes('currentaccountmodification.spec.ts')) {
    flow6ModOccurrence++;
  }
  if (file.includes('accountfundingcurrentaccount.spec.ts')) {
    flow9HtmOccurrence++;
    lastFlow9HtmOverrides = flow9Overrides;
  }
  if (file.includes('currentaccountmodification.spec.ts')) {
    flow9ModOccurrence++;
  }
}

writeLastRunManifest();

// Generate the Allure PDF report for the completed ordered run.
try {
  const pdfCommand = `node "${path.resolve(cwd, 'scripts', 'generateAllurePdf.js')}"`;
  console.log(`\n[runOrdered] Generating Allure PDF report: ${pdfCommand}`);
  execSync(pdfCommand, { cwd, stdio: 'inherit' });
  console.log('[runOrdered] PDF report generated successfully.');
} catch (e) {
  console.error(`[runOrdered] Could not generate PDF report: ${e.message}`);
}

if (exitCode !== 0) {
  console.error(`\nFailed Spec: ${failedFile}`);
  process.exit(exitCode);
}
console.log('\nAll ordered specs executed successfully.');
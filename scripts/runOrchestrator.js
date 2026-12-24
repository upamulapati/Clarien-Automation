const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');

const {
  createInitialRun,
  initExecutionResults,
  updateRun,
  finalizeRun,
  addStepResults,
  readOrchestratorState,
  writeOrchestratorState,
  getFlowState,
  setFlowInstances,
  readJson,
  writeJson
} = require('./executionResults');

const { resolve: resolveCrmStep } = require('./crmDataResolver');
const { resolve: resolveFlowData } = require('./flowDataResolver');
const {
  ExcelExecutionResults,
  acquireFileLock,
  getExcelArgument,
  resolveAndValidateExcel
} = require('./excelExecutionResults');

const cwd = path.resolve(__dirname, '..');
const approvedDataDir = path.resolve(cwd, 'data');

function showUsage() {
  console.error('Usage:');
  console.error('  node scripts/runOrchestrator.js <flowName> [--dry-run] [excelPath]');
}

const rawArgs = process.argv.slice(2);
const DRY_RUN = rawArgs.includes('--dry-run') || process.env.DRY_RUN === '1';
const DRY_FAIL_INSTANCES = (process.env.DRY_FAIL_INSTANCES || '').split(/[,\s;|]+/).filter(Boolean).map(String);
const positionalArgs = rawArgs.filter(a => !a.startsWith('--'));
const suiteName = positionalArgs[0];
const commandExcelPath = getExcelArgument(rawArgs);
const excelFileName = commandExcelPath || process.env.TEST_DATA_EXCEL_PATH || process.env.FLOW_CONFIG_EXCEL || 'test-data.xlsx';

if (!suiteName || suiteName.startsWith('--')) {
  console.error('Error: Flow name is required.');
  showUsage();
  process.exit(1);
}

let resolvedExcelPath;
try {
  resolvedExcelPath = resolveAndValidateExcel(excelFileName, cwd, approvedDataDir);
} catch (e) {
  console.error(`Error: ${e.message}`);
  showUsage();
  process.exit(1);
}
const REPORTS_DIR = path.resolve(cwd, 'reports');
const patchScript = path.resolve(__dirname, 'patch-fs.js').replace(/\\/g, '/');

const env = {
  ...process.env,
  NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require "${patchScript}"`.trim(),
  PLAYWRIGHT_NO_CLEAR_ALLURE: '1',
  ORCHESTRATOR_RUN: '1',
};

if (suiteName === 'flow6' || suiteName === 'flow9') {
  env.APPLICATION_DATE = '01-10-2026';
}

const headed = process.env.CI ? '' : '--headed';
const resultsDir = path.resolve(cwd, 'reports', 'allureReports');
const sharedStateFile = path.resolve(cwd, 'data', 'shared-state.json');

function readSharedState() {
  try {
    if (!fs.existsSync(sharedStateFile)) return {};
    return JSON.parse(fs.readFileSync(sharedStateFile, 'utf8'));
  } catch {
    return {};
  }
}

function writeSharedState(state) {
  try {
    fs.writeFileSync(sharedStateFile, JSON.stringify(state, null, 2), 'utf8');
  } catch (e) {
    console.warn(`[runOrchestrator] Could not write shared-state: ${e.message}`);
  }
}

function resetSuiteSharedState(suite) {
  // Do not unlink the whole shared-state file, because other suites or flows may
  // rely on account/CIF data. Instead, clear transaction-specific keys and the
  // current suite's instance statuses so a new run starts with clean IDs.
  const state = readSharedState();
  const txKeys = [
    'transactionIds',
    'transactionId',
    'transactionByInstance',
    'htmTransactionId',
    'htmSavedTransactionId',
    'htmFinalTransactionId',
    'htmChequeTransactionId',
    'standingInstructionId',
  ];
  for (const k of txKeys) {
    delete state[k];
  }

  // Top-level keys that are commonly used as fallbacks by legacy specs. When
  // a run starts for a suite, these must be refreshed from that run so stale
  // values from earlier executions are not picked up.
  const suiteLegacyKeys = {
    retailloan: ['loanCifId', 'loanAccountId', 'loanAccountNumber'],
  };
  if (suite && suiteLegacyKeys[suite]) {
    for (const k of suiteLegacyKeys[suite]) {
      delete state[k];
    }
  }

  if (suite) {
    state[suite] = { instances: {} };
  }

  // Remove any top-level generated IDs for this suite so a new run cannot pick up
  // stale values from shared-state.json.
  const topLevelGeneratedIds = [
    'standingInstructionId',
    'accountId',
    'loanAccountId',
    'loanAccountNumber',
    'loanCifId',
    'htmTransactionId',
    'htmSavedTransactionId',
    'htmFinalTransactionId',
    'htmChequeTransactionId',
  ];
  for (const k of topLevelGeneratedIds) {
    delete state[k];
  }

  writeSharedState(state);
  console.log('[runOrchestrator] Reset transaction state in shared-state.json');
}

function getInstanceOutputValue(state, suite, inst, key) {
  const instData = state?.[suite]?.instances?.[inst];
  if (!key) {
    return instData?.accountId ?? instData?.standingInstructionId;
  }
  return instData?.[key] ?? instData?.accountId ?? instData?.standingInstructionId;
}

function setInstanceResult(state, suite, inst, result) {
  if (!state[suite]) state[suite] = {};
  if (!state[suite].instances) state[suite].instances = {};
  const existing = state[suite].instances[inst] || {};
  const merged = { ...existing, ...result };
  if (result.status === 'passed') {
    delete merged.error;
    delete merged.reason;
    delete merged.upstreamError;
    delete merged.upstreamStatus;
  }
  state[suite].instances[inst] = merged;
}

function getNested(obj, keyPath) {
  if (!obj || !keyPath) return undefined;
  const parts = String(keyPath).split(/[.\/]/);
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function setNested(obj, keyPath, value) {
  const parts = String(keyPath).split(/[.\/]/);
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
    cur = cur[p];
  }
  cur[parts[parts.length - 1]] = value;
}

function normalizeDataRowId(dataRowId) {
  return String(dataRowId || '')
    .split(/[,\s;|]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(n => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b)
    .map(String)
    .join(',');
}

function readFlowConfig(workbook, excelPath) {
  const wb = workbook || (() => {
    const p = excelPath || path.resolve(cwd, 'data', 'test-data.xlsx');
    if (!fs.existsSync(p)) {
      throw new Error(`Excel file not found: ${p}`);
    }
    const buffer = fs.readFileSync(p);
    return xlsx.read(buffer, { type: 'buffer' });
  })();
  const sheetName = wb.Sheets['FlowConfig'] ? 'FlowConfig' : Object.keys(wb.Sheets).find(s => s.toLowerCase() === 'flowconfig');
  if (!sheetName) {
    throw new Error(`No FlowConfig sheet found in ${excelPath}`);
  }
  const rows = xlsx.utils.sheet_to_json(wb.Sheets[sheetName]);

  const disabledValues = new Set(['N', 'NO', 'FALSE', '0', 'OFF', 'DISABLED']);
  const isEnabled = (v) => {
    if (v == null) return true;
    const s = String(v).trim().toUpperCase();
    if (s === '') return true;
    return !disabledValues.has(s);
  };

  // Group by flowName + step + spec + normalized dataRowId.
  // - If any duplicate row is disabled, the whole step is disabled (a disabled flag must win).
  // - If multiple enabled rows duplicate the same key, keep only the first and warn.
  const groups = new Map();
  for (const r of rows) {
    const key = [
      String(r.flowName || '').trim().toLowerCase(),
      String(r.step || '').trim(),
      String(r.spec || '').trim().toLowerCase(),
      normalizeDataRowId(r.dataRowId)
    ].join('::');
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { rows: [r], hasEnabled: isEnabled(r.enabled), hasDisabled: !isEnabled(r.enabled) });
    } else {
      existing.rows.push(r);
      if (isEnabled(r.enabled)) existing.hasEnabled = true;
      else existing.hasDisabled = true;
    }
  }

  const deduped = [];
  for (const [key, group] of groups) {
    const first = group.rows[0];
    if (group.rows.length > 1) {
      const rowNumbers = group.rows.map((_, i) => `row ${i + 1}`).join(', ');
      console.warn(`[runOrchestrator] Duplicate FlowConfig entries detected (${rowNumbers}) for key ${key}. Using first entry.`);
    }
    if (group.hasDisabled) {
      console.log(`[runOrchestrator] FlowConfig step ${first.spec} (dataRowId=${first.dataRowId || ''}) is disabled because at least one entry has enabled=N.`);
      continue;
    }
    deduped.push(first);
  }

  return deduped.filter(r => isEnabled(r.enabled));
}

function getFlowSteps(config, flowName) {
  const steps = config
    .filter(r => String(r.flowName).toLowerCase() === flowName.toLowerCase())
    .sort((a, b) => {
      const na = Number(a.step);
      const nb = Number(b.step);
      if (Number.isNaN(na) && Number.isNaN(nb)) return String(a.step).localeCompare(String(b.step));
      if (Number.isNaN(na)) return 1;
      if (Number.isNaN(nb)) return -1;
      return na - nb;
    });
  return steps;
}

function parseInstances(dataRowId) {
  if (dataRowId == null) return [];
  return String(dataRowId)
    .split(/[,\s;|]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(n => Number.isInteger(n) && n > 0)
    .map(String);
}

function getAllureResultFiles() {
  if (!fs.existsSync(resultsDir)) return [];
  return fs.readdirSync(resultsDir).filter(f => f.endsWith('-result.json'));
}

function getPackageFile(result) {
  const getLabel = (name) => (result.labels || []).find(l => l.name === name)?.value || '';
  const suiteLabel = getLabel('suite') || '';
  if (suiteLabel && suiteLabel.includes('\\')) {
    return 'tests/' + suiteLabel.split('\\').join('/');
  }
  const packageLabel = getLabel('package') || '';
  if (packageLabel && packageLabel.includes('\\')) {
    return 'tests/' + packageLabel.split('\\').join('/');
  }
  if (packageLabel) {
    const parts = packageLabel.split('.');
    if (parts.length >= 3) {
      const fileName = parts.slice(-3, -2)[0] + '.spec.ts';
      const dir = parts.slice(0, -3).join('/');
      return 'tests/' + (dir ? dir + '/' : '') + fileName;
    }
  }
  return '';
}

function normalizeSpecPath(spec) {
  return spec.replace(/\\/g, '/').replace(/^tests\//, 'tests/');
}

function resultMatchesSpec(result, specPath) {
  const pkg = getPackageFile(result);
  const normalized = normalizeSpecPath(specPath);
  if (pkg === normalized || pkg.endsWith('/' + path.basename(normalized))) return true;

  // Fallback: the allure-playwright package label on some platforms is the spec file path.
  const fullName = (result.fullName || '').replace(/\\/g, '/');
  if (fullName.includes(normalized)) return true;

  // Fallback: match by file basename in test labels.
  const labels = result.labels || [];
  const basename = path.basename(normalized);
  for (const label of labels) {
    if (['package', 'testClass', 'suite'].includes(label.name)) {
      const value = String(label.value || '').replace(/\\/g, '/');
      if (value.includes(basename) || value.includes(normalized)) return true;
    }
  }

  return false;
}

function parseAllureResultsForSpec(spec, sinceTime) {
  const files = getAllureResultFiles();
  const parsed = [];
  for (const file of files) {
    const filePath = path.join(resultsDir, file);
    const mtime = fs.statSync(filePath).mtime.getTime();
    if (mtime < sinceTime) continue;
    try {
      const result = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!resultMatchesSpec(result, spec)) continue;
      parsed.push({ file, result, mtime });
    } catch (e) {
      console.warn(`[runOrchestrator] Could not parse ${file}: ${e.message}`);
    }
  }
  return parsed;
}

function getInstanceFromResult(result) {
  const labels = result.labels || [];
  const inst = labels.find(l => l.name === 'instance');
  if (inst && inst.value) return String(inst.value);

  const name = result.name || result.fullName || '';
  const m = name.match(/\[instance[:=]\s*(\d+)\]/i) || name.match(/\binstance\s*(\d+)\b/i);
  if (m) return m[1];

  const params = result.parameters || [];
  const p = params.find(x => x.name === 'instance');
  if (p && p.value) return String(p.value);

  return null;
}

function determineInstanceResults(spec, activeInstances, sinceTime, outputKey = 'accountId') {
  const raw = parseAllureResultsForSpec(spec, sinceTime);
  const allureResults = {};

  for (const inst of activeInstances) {
    allureResults[inst] = null;
  }

  // Map each Allure result to an active instance.
  for (const { result } of raw) {
    let inst = getInstanceFromResult(result);
    if (!inst || !allureResults.hasOwnProperty(inst)) {
      // A single-instance spec can contain multiple tests (for example create
      // and approve). Every unlabeled result belongs to that one instance.
      if (!inst && activeInstances.length === 1) {
        inst = activeInstances[0];
      }
      // Otherwise, map an unlabeled result only when one instance is unassigned.
      const unassigned = activeInstances.filter(i => !allureResults[i]);
      if (!inst && unassigned.length === 1) {
        inst = unassigned[0];
      } else if (!inst || !allureResults.hasOwnProperty(inst)) {
        continue;
      }
    }

    const status = result.status || 'unknown';
    const start = result.start || 0;
    const stop = result.stop || start;
    const errorMessage = result.statusDetails?.message || result.statusDetails?.trace || '';

    const current = allureResults[inst];
    const next = {
      status: status === 'passed' ? 'passed' : (status === 'skipped' ? 'skipped' : 'failed'),
      error: status === 'passed' ? null : errorMessage,
      startTime: start ? new Date(start).toISOString() : null,
      endTime: stop ? new Date(stop).toISOString() : null,
      durationMs: stop - start
    };

    if (!current) {
      allureResults[inst] = next;
      continue;
    }

    const priority = { passed: 1, skipped: 2, failed: 3 };
    const combinedStatus = priority[next.status] > priority[current.status]
      ? next.status
      : current.status;
    const combinedStart = Math.min(
      ...[current.startTime, next.startTime].filter(Boolean).map(value => new Date(value).getTime())
    );
    const combinedEnd = Math.max(
      ...[current.endTime, next.endTime].filter(Boolean).map(value => new Date(value).getTime())
    );
    allureResults[inst] = {
      status: combinedStatus,
      error: combinedStatus === 'passed' ? null : (next.error || current.error),
      startTime: Number.isFinite(combinedStart) ? new Date(combinedStart).toISOString() : null,
      endTime: Number.isFinite(combinedEnd) ? new Date(combinedEnd).toISOString() : null,
      durationMs: Number.isFinite(combinedStart) && Number.isFinite(combinedEnd)
        ? combinedEnd - combinedStart
        : current.durationMs + next.durationMs
    };
  }

  // Reconcile Allure results with the per-suite shared-state.
  // The shared-state is authoritative because each spec writes its own status,
  // accountId and exact error there during execution. Allure timestamps are used
  // when available. When a downstream test is skipped because its upstream
  // instance failed, the status is reported as SKIPPED with the upstream
  // reason preserved.
  const state = readSharedState();
  const results = {};

  for (const inst of activeInstances) {
    const allureRes = allureResults[inst];
    const sharedRes = state?.[suiteName]?.instances?.[inst];

    let status = 'skipped';
    let error = 'No test result found';
    let startTime = null;
    let endTime = null;
    let durationMs = 0;
    let outputValue;
    const resolvedOutputKey = outputKey || 'accountId';

    if (allureRes?.status === 'skipped' || sharedRes?.status === 'SKIPPED') {
      // A skipped downstream test normally means the upstream flow did not pass.
      const reason =
        allureRes?.error ||
        sharedRes?.reason ||
        sharedRes?.error ||
        sharedRes?.upstreamError ||
        'Upstream Flow Failed';
      status = 'SKIPPED';
      error = reason;
      startTime = allureRes?.startTime || sharedRes?.startTime || new Date().toISOString();
      endTime = allureRes?.endTime || sharedRes?.endTime || new Date().toISOString();
      durationMs = allureRes?.durationMs || sharedRes?.durationMs || 0;
      outputValue = getInstanceOutputValue(state, suiteName, inst, resolvedOutputKey);
    } else if (sharedRes?.status === 'passed' || sharedRes?.status === 'failed') {
      // Shared-state can be stale when the same suite runs multiple steps
      // (e.g. creation writes passed, then a later verification step fails).
      // Prefer the actual Allure result when it disagrees with the saved state.
      if (allureRes && allureRes.status !== sharedRes.status) {
        status = allureRes.status;
        error = allureRes.error || (status === 'failed' ? 'Unknown failure' : null);
        console.log(`[runOrchestrator] Reconciled instance ${inst} from Allure (${status}) because shared-state status was ${sharedRes.status}`);
      } else {
        status = sharedRes.status;
        error = sharedRes.error || allureRes?.error || (status === 'failed' ? 'Unknown failure' : null);
      }
      startTime = allureRes?.startTime || sharedRes.startTime || new Date().toISOString();
      endTime = allureRes?.endTime || sharedRes.endTime || new Date().toISOString();
      durationMs = allureRes?.durationMs || sharedRes.durationMs || 0;
      outputValue = getInstanceOutputValue(state, suiteName, inst, resolvedOutputKey);
    } else if (allureRes) {
      status = allureRes.status;
      error = allureRes.error;
      startTime = allureRes.startTime;
      endTime = allureRes.endTime;
      durationMs = allureRes.durationMs;
    }

    results[inst] = { status, error, startTime, endTime, durationMs };

    if (status === 'passed') {
      const passedResult = { status: 'passed' };
      if (outputValue != null) passedResult[resolvedOutputKey] = outputValue;
      setInstanceResult(state, suiteName, inst, passedResult);
    } else if (status === 'failed') {
      setInstanceResult(state, suiteName, inst, { status: 'failed', error: error || 'Unknown failure' });
    } else if (status === 'SKIPPED') {
      // Preserve the existing upstream output and record the skip reason.
      const skippedResult = { status: 'SKIPPED', reason: error, error };
      if (outputValue != null) skippedResult[resolvedOutputKey] = outputValue;
      setInstanceResult(state, suiteName, inst, skippedResult);
    }
  }

  writeSharedState(state);
  return results;
}

function findDataRowInstances(node, instances, available) {
  if (Array.isArray(node)) {
    for (const item of node) {
      if (item && typeof item === 'object') {
        findDataRowInstances(item, instances, available);
      }
    }
  } else if (node && typeof node === 'object') {
    if (node._meta && node._meta.dataRowId != null) {
      const inst = String(node._meta.dataRowId).trim();
      if (instances.includes(inst)) available.add(inst);
    }
    if (node.instance != null) {
      const inst = String(node.instance).trim();
      if (instances.includes(inst)) available.add(inst);
    }
    for (const key of Object.keys(node)) {
      if (key === '_meta') continue;
      findDataRowInstances(node[key], instances, available);
    }
  }
}

function filterStepDataByInstances(stepDataPath, instances) {
  if (!stepDataPath || !fs.existsSync(stepDataPath)) return { stepDataPath, availableInstances: instances };
  try {
    const content = JSON.parse(fs.readFileSync(stepDataPath, 'utf8'));
    const available = new Set();
    findDataRowInstances(content, instances, available);

    const keys = Object.keys(content);
    for (const key of keys) {
      const arr = content[key];
      if (Array.isArray(arr)) {
        content[key] = arr.filter(row => {
          const inst = row.instance != null ? String(row.instance).trim() : '';
          if (instances.includes(inst)) {
            available.add(inst);
            return true;
          }
          return false;
        });
      }
    }
    const filteredPath = stepDataPath.replace(/\.json$/, '-filtered.json');
    fs.writeFileSync(filteredPath, JSON.stringify(content, null, 2), 'utf8');
    return { stepDataPath: filteredPath, availableInstances: Array.from(available) };
  } catch (e) {
    console.warn(`[runOrchestrator] Could not filter ${stepDataPath}: ${e.message}`);
    return { stepDataPath, availableInstances: instances };
  }
}

function injectUpstreamOutputs(stepDataPath, instances, sharedStateIn, flowState) {
  if (!stepDataPath || !fs.existsSync(stepDataPath) || !sharedStateIn) return stepDataPath;
  try {
    const content = JSON.parse(fs.readFileSync(stepDataPath, 'utf8'));
    const keys = Object.keys(content);
    const outputs = flowState.successfulInstances || [];
    const instanceOutputs = flowState.instanceOutputs || {};

    for (const key of keys) {
      const arr = content[key];
      if (!Array.isArray(arr)) continue;
      for (const row of arr) {
        const inst = row.instance != null ? String(row.instance).trim() : '';
        if (instances.includes(inst) && instanceOutputs[inst]) {
          row[sharedStateIn] = instanceOutputs[inst];
          row.upstreamOutput = instanceOutputs[inst];
        }
      }
    }

    const injectedPath = stepDataPath.replace(/\.json$/, '-injected.json');
    fs.writeFileSync(injectedPath, JSON.stringify(content, null, 2), 'utf8');
    return injectedPath;
  } catch (e) {
    console.warn(`[runOrchestrator] Could not inject upstream outputs: ${e.message}`);
    return stepDataPath;
  }
}

function collectInstanceOutputs(activeInstances, outputKey = 'accountId') {
  const state = readSharedState();
  const outputs = {};
  for (const inst of activeInstances) {
    const value = getInstanceOutputValue(state, suiteName, inst, outputKey);
    if (value != null) outputs[inst] = value;
  }
  return outputs;
}

function writeLastRunManifest(run, allResultFiles) {
  const manifest = {
    suite: run.flowName,
    startTime: new Date(run.startTime).getTime(),
    timestamp: new Date().toISOString(),
    specFiles: run.steps.map(s => s.spec),
    files: allResultFiles.sort()
  };
  fs.writeFileSync(path.join(REPORTS_DIR, '.last-run.json'), JSON.stringify(manifest, null, 2), 'utf8');
}

function runSpec(file, childEnv, run, step, stepInstances, flowState, workbook, excelPath, excelResults) {
  const requestedInstances = stepInstances.slice();
  let activeInstances = requestedInstances.slice();
  const stepStart = Date.now();
  const command = `npx playwright test --workers=1 --retries=0 --pass-with-no-tests ${file} ${headed}`;

  let stepDataPath = null;
  const dataSheet = step.dataSheet;
  let dataRowId = activeInstances.length > 0 ? activeInstances.join(',') : step.dataRowId;

  if (dataSheet && activeInstances.length > 0) {
    if (dataSheet === 'CRM' && step.customerType) {
      // CRM resolver currently supports a single instance per instance.
      const crmId = activeInstances.length === 1 ? Number(activeInstances[0]) : Number(activeInstances[0]);
      stepDataPath = resolveCrmStep(step.customerType, crmId, 'CRM', workbook, excelPath);
    } else {
      stepDataPath = resolveFlowData(dataSheet, activeInstances.join(','), path.resolve(cwd, 'data', 'flow-step-data.json'), excelPath, workbook);
    }
  }

  // Pass shared-state keys for specs that use the generic instance helpers.
  childEnv.SHARED_STATE_IN = step.sharedStateIn || '';
  childEnv.SHARED_STATE_OUT = step.sharedStateOut || '';

  // Inject upstream outputs and filter to active instances for downstream specs.
  if (stepDataPath && fs.existsSync(stepDataPath)) {
    stepDataPath = injectUpstreamOutputs(stepDataPath, activeInstances, step.sharedStateIn, flowState);
    const filtered = filterStepDataByInstances(stepDataPath, activeInstances);
    stepDataPath = filtered.stepDataPath;
    const availableInstances = filtered.availableInstances;

    const missingInstances = activeInstances.filter(inst => !availableInstances.includes(inst));
    if (missingInstances.length > 0) {
      console.warn(`[runOrchestrator] No data rows found for instances [${missingInstances.join(', ')}] in sheet ${dataSheet}; they will be skipped.`);
    }

    activeInstances = activeInstances.filter(inst => availableInstances.includes(inst));
    dataRowId = activeInstances.length > 0 ? activeInstances.join(',') : step.dataRowId;
  }

  if (activeInstances.length === 0) {
    console.warn(`[runOrchestrator] No active instances with available data for ${file}; skipping this step.`);
    const skippedResults = {};
    for (const inst of requestedInstances) {
      skippedResults[inst] = {
        status: 'skipped',
        error: `No data row found for instance ${inst} in sheet ${dataSheet}`,
        startTime: new Date(stepStart).toISOString(),
        endTime: new Date().toISOString(),
        durationMs: 0
      };
    }
    const stepResult = {
      spec: file,
      dataSheet: dataSheet || null,
      dataRowId: dataRowId != null ? String(dataRowId) : null,
      exitCode: 0,
      startTime: new Date(stepStart).toISOString(),
      endTime: new Date().toISOString(),
      durationMs: Date.now() - stepStart,
      errorOutput: null,
      instanceResults: skippedResults
    };
    addStepResults(run.runId, stepResult, skippedResults, requestedInstances);
    excelResults?.completeStep(step, stepResult, requestedInstances, readSharedState());
    const newFlowState = {
      activeInstances: requestedInstances,
      successfulInstances: [],
      instanceOutputs: flowState.instanceOutputs || {}
    };
    setFlowInstances(suiteName, requestedInstances, [], newFlowState.instanceOutputs);
    return { stepResult, newFlowState };
  }

  if (stepDataPath) {
    if (dataSheet === 'CRM') childEnv.CRM_STEP_DATA = stepDataPath;
    else childEnv.STEP_DATA = stepDataPath;
  }

  childEnv.INSTANCE = activeInstances.length === 1 ? activeInstances[0] : '';
  childEnv.INSTANCES = activeInstances.join(',');
  excelResults?.beginStep(step, activeInstances);

  // Clean stale Allure results for this spec so only current run results are parsed.
  const beforeFiles = new Set(getAllureResultFiles());

  let exitCode = 0;
  let errorOutput = '';

  if (DRY_RUN) {
    console.log(`[runOrchestrator] DRY RUN - Skipping: ${file} with instances [${activeInstances.join(', ')}]`);
  } else {
    try {
      console.log(`[runOrchestrator] Running: ${file} with instances [${activeInstances.join(', ')}]`);
      execSync(command, { cwd, stdio: 'inherit', env: childEnv });
    } catch (e) {
      exitCode = e.status || 1;
      errorOutput = e.message || '';
      console.error(`[runOrchestrator] Spec process exited with code ${exitCode}: ${file}`);
    }
  }

  const afterFiles = getAllureResultFiles().filter(f => !beforeFiles.has(f));
  const sinceTime = Math.min(stepStart, ...afterFiles.map(f => fs.statSync(path.join(resultsDir, f)).mtime.getTime()).filter(Boolean)) || stepStart;

  let instanceResults;
  if (DRY_RUN) {
    instanceResults = {};
    const state = readSharedState();
    for (const inst of activeInstances) {
      const upstream = state?.[suiteName]?.instances?.[inst];
      const isFirstStep = !upstream;
      const shouldFailFirstStep = isFirstStep && DRY_FAIL_INSTANCES.includes(inst);

      if (upstream?.status === 'failed' || upstream?.status === 'SKIPPED') {
        const reason = upstream.upstreamError || upstream.error || upstream.reason || 'Upstream Flow Failed';
        instanceResults[inst] = {
          status: 'SKIPPED',
          error: reason,
          startTime: new Date(stepStart).toISOString(),
          endTime: new Date().toISOString(),
          durationMs: 0
        };
        setInstanceResult(state, suiteName, inst, {
          status: 'SKIPPED',
          reason,
          error: reason,
          upstreamStatus: upstream.status,
          upstreamError: upstream.error
        });
      } else if (shouldFailFirstStep) {
        instanceResults[inst] = {
          status: 'failed',
          error: `Simulated failure for instance ${inst} in dry-run mode`,
          startTime: new Date(stepStart).toISOString(),
          endTime: new Date().toISOString(),
          durationMs: 100
        };
        setInstanceResult(state, suiteName, inst, {
          status: 'failed',
          error: `Simulated failure for instance ${inst} in dry-run mode`
        });
      } else {
        instanceResults[inst] = {
          status: 'passed',
          error: null,
          startTime: new Date(stepStart).toISOString(),
          endTime: new Date().toISOString(),
          durationMs: 100
        };
        setInstanceResult(state, suiteName, inst, {
          status: 'passed',
          accountId: `DRY-ACCOUNT-${inst}`
        });
      }
    }
    writeSharedState(state);
  } else {
    instanceResults = determineInstanceResults(file, activeInstances, sinceTime, step.sharedStateOut);
  }

  const stepResult = {
    spec: file,
    dataSheet: dataSheet || null,
    dataRowId: dataRowId != null ? String(dataRowId) : null,
    exitCode,
    startTime: new Date(stepStart).toISOString(),
    endTime: new Date().toISOString(),
    durationMs: Date.now() - stepStart,
    errorOutput: errorOutput || null,
    instanceResults
  };

  const successfulInstances = activeInstances.filter(inst => instanceResults[inst] && instanceResults[inst].status === 'passed');
  const outputs = collectInstanceOutputs(successfulInstances, step.sharedStateOut);
  const newFlowState = {
    activeInstances,
    successfulInstances,
    instanceOutputs: { ...flowState.instanceOutputs, ...outputs }
  };

  addStepResults(run.runId, stepResult, instanceResults, activeInstances);
  excelResults?.completeStep(step, stepResult, requestedInstances, readSharedState());
  setFlowInstances(suiteName, activeInstances, successfulInstances, newFlowState.instanceOutputs);

  return { stepResult, newFlowState };
}

function cleanReports() {
  [path.resolve(cwd, 'reports/htmlReport'), resultsDir, path.resolve(cwd, 'reports/allure-report')]
    .forEach(dir => {
      if (fs.existsSync(dir)) {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
      }
    });

  // Remove stale orchestration manifests and shared state so the current run starts completely fresh.
  for (const file of [path.resolve(cwd, 'reports/.last-run.json'), path.resolve(cwd, 'data/orchestrator-state.json'), sharedStateFile]) {
    if (fs.existsSync(file)) {
      try { fs.unlinkSync(file); } catch {}
    }
  }
}

let excelResults = null;
let releaseExecutionLock = null;

function main() {
  const executionId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const startTimestamp = new Date().toISOString();

  // Runtime state and report paths are shared by the existing framework. A
  // process-wide lock prevents parallel runs from corrupting each other's data.
  releaseExecutionLock = acquireFileLock(
    path.resolve(cwd, 'data', '.orchestrator.lock'),
    'Clarien automation execution'
  );

  console.log(`[runOrchestrator] Flow name: ${suiteName}`);
  console.log(`[runOrchestrator] Excel file name: ${excelFileName}`);
  console.log(`[runOrchestrator] Resolved test-data path: ${resolvedExcelPath}`);
  console.log(`[runOrchestrator] Execution ID: ${executionId}`);
  console.log(`[runOrchestrator] Timestamp: ${startTimestamp}`);

  const excelBuffer = fs.readFileSync(resolvedExcelPath);
  const workbook = xlsx.read(excelBuffer, { type: 'buffer' });
  const config = readFlowConfig(workbook, resolvedExcelPath);
  const steps = getFlowSteps(config, suiteName);

  if (steps.length === 0) {
    throw new Error(`No enabled steps found for flow "${suiteName}" in ${resolvedExcelPath}`);
  }

  if (DRY_RUN) {
    console.log('[runOrchestrator] DRY RUN - Excel execution-result updates are disabled.');
  } else {
    excelResults = new ExcelExecutionResults(resolvedExcelPath, suiteName, steps);
    excelResults.initialize();
    console.log('[runOrchestrator] Initialized execution-result columns in the selected Excel file.');
  }

  // Reset transaction state in shared state so each orchestrated run starts fresh.
  // The file itself is preserved because other flows may need account/CIF data.
  resetSuiteSharedState(suiteName);

  cleanReports();

  const ORCHESTRATOR_STATE_FILE = path.resolve(cwd, 'data/orchestrator-state.json');
  if (fs.existsSync(ORCHESTRATOR_STATE_FILE)) {
    try { fs.unlinkSync(ORCHESTRATOR_STATE_FILE); } catch {}
  }

  const run = createInitialRun(suiteName);
  // Record the executed steps so the run manifest and PDF report can map
  // every spec in this flow to its Allure result file.
  run.steps = steps;
  initExecutionResults(run);

  let flowState = getFlowState(suiteName, readOrchestratorState());

  console.log(`\n[runOrchestrator] Executing flow "${suiteName}"`);
  console.log(`Steps: ${steps.map(s => path.basename(s.spec)).join(' -> ')}\n`);

  let previousRequestedInstances = [];

  for (const step of steps) {
    const file = step.spec;
    if (!file || String(step.enabled).toUpperCase() === 'N') {
      console.log(`[runOrchestrator] Skipping disabled step: ${step.spec}`);
      continue;
    }

    // Downstream verification specs depend on the previous posting step's
    // successful instances. Posting specs are independent and run with their own
    // dataRowId, so they should not be intersected with prior posting results.
    const isVerificationStep =
      String(step.spec || '').toLowerCase().includes('verification') ||
      step.sharedStateIn === 'transactionId';

    const requestedInstances = step.dataRowId
      ? parseInstances(step.dataRowId)
      : flowState.successfulInstances.slice();

    let stepInstances;
    if (isVerificationStep) {
      stepInstances = requestedInstances.slice();
      // Intersect with successful instances only when the verification step is
      // verifying the same data rows as the previous step (e.g. transfer verify).
      // If the verification has its own dataRowId (e.g. standing instruction
      // verify after cancel/delete), run it with its own rows.
      const requestedIds = requestedInstances.slice().sort((a, b) => Number(a) - Number(b)).join(',');
      const prevIds = previousRequestedInstances.slice().sort((a, b) => Number(a) - Number(b)).join(',');
      if (flowState.successfulInstances.length > 0 && stepInstances.length > 0 && requestedIds === prevIds) {
        const successful = new Set(flowState.successfulInstances);
        stepInstances = stepInstances.filter(inst => successful.has(inst));
      }
    } else {
      stepInstances = requestedInstances.slice();
    }

    if (stepInstances.length === 0) {
      console.warn(`[runOrchestrator] No active instances for ${file}; skipping this step.`);
      continue;
    }

    const childEnv = {
      ...env,
      CIF_MOD_FLOW: suiteName,
      FLOW_NAME: suiteName,
      SUITE_NAME: suiteName,
      TEST_DATA_EXCEL_PATH: resolvedExcelPath
    };
    const { stepResult, newFlowState } = runSpec(
      file,
      childEnv,
      run,
      step,
      stepInstances,
      flowState,
      workbook,
      resolvedExcelPath,
      excelResults
    );
    flowState = newFlowState;
    previousRequestedInstances = requestedInstances.slice();

    const instanceResults = stepResult.instanceResults || {};
    const passedCount = stepInstances.filter(inst => instanceResults[inst]?.status === 'passed').length;
    const failedCount = stepInstances.filter(inst => instanceResults[inst]?.status === 'failed').length;
    const skippedCount = stepInstances.filter(inst => instanceResults[inst]?.status === 'SKIPPED' || instanceResults[inst]?.status === 'skipped').length;
    console.log(`[runOrchestrator] Step complete: ${passedCount} passed, ${failedCount} failed, ${skippedCount} skipped out of ${stepInstances.length}`);

    if (flowState.successfulInstances.length === 0) {
      console.warn(`[runOrchestrator] No successful instances left; downstream verification steps will be skipped.`);
    } else {
      console.log(`[runOrchestrator] Instances eligible for next step: ${flowState.successfulInstances.join(', ')}`);
    }

    const stopOnFailure = /^(Y|YES|TRUE|1|ON)$/i.test(String(step.stopOnFailure || '').trim());
    if (stopOnFailure && (stepResult.exitCode !== 0 || failedCount > 0)) {
      console.error(
        `[runOrchestrator] Stopping flow after failed step because FlowConfig stopOnFailure=Y: ${file}`
      );
      break;
    }

    // Prepare active instances for next step when the next step has no dataRowId of its own.
    flowState.activeInstances = flowState.successfulInstances.slice();
  }

  excelResults?.finalize();
  finalizeRun(run.runId);

  // Collect all Allure result file names referenced by this run.
  const resultFiles = new Set();
  for (const step of run.steps) {
    const files = parseAllureResultsForSpec(step.spec, new Date(run.startTime).getTime()).map(p => p.file);
    for (const f of files) resultFiles.add(f);
  }
  writeLastRunManifest(run, Array.from(resultFiles));

  // Generate the evidence-based Allure PDF report for this run.
  try {
    const allurePdfScript = path.resolve(__dirname, 'generateAllurePdf.js');
    if (fs.existsSync(allurePdfScript)) {
      const { execSync: execAllurePdf } = require('child_process');
      execAllurePdf(`node "${allurePdfScript}"`, { cwd, stdio: 'inherit' });
      console.log('[runOrchestrator] PDF report generated.');
    }
  } catch (e) {
    console.warn(`[runOrchestrator] Could not generate PDF report: ${e.message}`);
  }

  const finalState = getFlowState(suiteName);
  console.log(`\n[runOrchestrator] Flow "${suiteName}" complete.`);
  console.log(`  Active instances: ${flowState.activeInstances.join(', ') || 'none'}`);
  console.log(`  Successful instances: ${flowState.successfulInstances.join(', ') || 'none'}`);
  console.log(`  Execution results: ${path.resolve(cwd, 'reports', 'execution-results.json')}`);
  console.log(`  Last run manifest: ${path.join(REPORTS_DIR, '.last-run.json')}`);
}

try {
  main();
} catch (error) {
  console.error(`[runOrchestrator] Execution failed: ${error.message}`);
  if (excelResults) {
    try {
      excelResults.failInProgress();
    } catch (excelError) {
      console.error(`[runOrchestrator] Could not write final Excel failure status: ${excelError.message}`);
    }
  }
  process.exitCode = 1;
} finally {
  excelResults?.release();
  if (releaseExecutionLock) releaseExecutionLock();
}

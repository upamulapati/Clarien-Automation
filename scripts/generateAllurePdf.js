const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const onlyIndex = args.indexOf('--only');
const onlyFilter = onlyIndex !== -1 ? args[onlyIndex + 1] : '';

const RESULTS_DIR = path.resolve('reports', 'allureReports');
const OUTPUT_DIR = path.resolve('reports');
const LAST_RUN_FILE = path.join(OUTPUT_DIR, '.last-run.json');
const EXECUTION_RESULTS_FILE = path.join(OUTPUT_DIR, 'execution-results.json');
const TEST_ORDER_FILE = path.resolve(__dirname, '../tests/config/testOrder.json');

const SP_REGEX = /\[SP#\d+\]/i;

function escapeHtml(text) {
  if (text === undefined || text === null) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getLabel(result, name) {
  const label = (result.labels || []).find(l => l.name === name);
  return label ? label.value : '';
}

const CIF_ID_PATTERNS = [
  /CIF\s*(?:ID|Id|id)?\s*[:#\-–—]\s*(\d{7,})/i,
  /(?:created|saved|submitted|extracted|generated)\s+(?:with|as)?\s*(?:CIF|customer|entity)?\s*(?:ID|Id|id)?\s*[:#]?\s*(\d{7,})/i,
  /(?:CIF|Customer|Entity)\s+(?:ID|Id|number|no\.?)\s*[:#]\s*(\d{7,})/i,
  /\bCIF\s+(?:id|number)?\s+is\s+(\d{7,})/i,
  /(?:^|[\s:;,])(\d{10})(?=[\s\r\n]|$)/
];

function findCifIdInText(text) {
  if (!text) return '';
  const normalized = String(text)
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2013\u2014]/g, '-');
  for (const pattern of CIF_ID_PATTERNS) {
    const match = normalized.match(pattern);
    if (match) {
      const candidate = match[1].trim();
      if (/^\d{7,}$/.test(candidate)) return candidate;
    }
  }
  return '';
}

function extractCifIdFromResult(result) {
  const { data, logs } = collectAttachments(result);
  for (const att of data) {
    const content = getAttachmentContent(att);
    if (!content) continue;
    try {
      const parsed = JSON.parse(content);
      if (parsed && parsed.cifId && /\d{5,}/.test(String(parsed.cifId))) {
        return String(parsed.cifId);
      }
      for (const key of Object.keys(parsed)) {
        if (/cif/i.test(key) && /^\d{5,}$/.test(String(parsed[key]))) {
          return String(parsed[key]);
        }
      }
    } catch (_) {
      const fromText = findCifIdInText(content);
      if (fromText) return fromText;
    }
  }
  for (const att of logs) {
    const content = getAttachmentContent(att);
    if (!content) continue;
    const fromText = findCifIdInText(content);
    if (fromText) return fromText;
  }
  const fromName = findCifIdInText((result.name || '') + ' ' + (result.statusDetails && result.statusDetails.message || ''));
  if (fromName) return fromName;
  return '';
}

function extractCifId(results) {
  for (const result of results) {
    const cifId = extractCifIdFromResult(result);
    if (cifId) return cifId;
  }
  return '';
}

function getPackageFile(result) {
  const suiteLabel = getLabel(result, 'suite') || '';
  if (suiteLabel && suiteLabel.includes('\\')) {
    return 'tests/' + suiteLabel.split('\\').join('/');
  }
  const packageLabel = getLabel(result, 'package') || '';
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

function resolveSuiteName(results) {
  const resultFiles = [...new Set(results.map(getPackageFile).filter(Boolean))];
  if (!resultFiles.length) return 'Allure';
  const counts = {};
  for (const f of resultFiles) {
    const pathParts = f.split('/');
    if (pathParts.length >= 3) {
      const folder = pathParts[2];
      counts[folder] = (counts[folder] || 0) + 1;
    }
  }
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  return entries.length ? entries[0][0] : 'Allure';
}

function formatDuration(start, stop) {
  const ms = (stop || 0) - (start || 0);
  if (Number.isNaN(ms) || ms < 0) return 'N/A';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function normalizeStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'success') return 'passed';
  if (s === 'failure') return 'failed';
  if (s === 'broken') return 'failed';
  if (s === 'SKIPPED'.toLowerCase()) return 'skipped';
  if (s === 'no results') return 'unknown';
  if (['passed', 'failed', 'skipped', 'unknown'].includes(s)) return s;
  return s || 'unknown';
}

function buildExecutionFallback() {
  try {
    if (!fs.existsSync(EXECUTION_RESULTS_FILE)) return null;
    const data = JSON.parse(fs.readFileSync(EXECUTION_RESULTS_FILE, 'utf8'));
    const runs = Array.isArray(data.runs) ? data.runs : [];
    if (runs.length === 0) return null;
    const run = runs[runs.length - 1];
    const suiteName = run.flowName || 'Execution';
    const instances = Array.isArray(run.instanceSummary) ? run.instanceSummary : [];
    if (instances.length === 0) return null;
    const results = instances.map(inst => ({
      name: `${suiteName} - Instance ${inst.instanceId}`,
      status: normalizeStatus(inst.status),
      start: inst.startTime ? new Date(inst.startTime).getTime() : null,
      stop: inst.endTime ? new Date(inst.endTime).getTime() : null,
      statusDetails: { message: inst.error || inst.upstreamError || '' },
      labels: [{ name: 'suite', value: suiteName }]
    }));
    return { suiteName, results };
  } catch (e) {
    console.warn(`[generateAllurePdf] Could not load execution results fallback: ${e.message}`);
    return null;
  }
}

function formatLogContent(text) {
  const lines = text.split('\n');
  return lines
    .map(line => {
      const escaped = escapeHtml(line);
      const isSp = SP_REGEX.test(line);
      const cls = isSp ? 'line sp-line' : 'line';
      return `<div class="${cls}">${escaped}</div>`;
    })
    .join('');
}

function readAttachment(source) {
  const fullPath = path.join(RESULTS_DIR, source);
  if (!fs.existsSync(fullPath)) return null;
  try {
    return fs.readFileSync(fullPath);
  } catch (e) {
    return null;
  }
}

function collectAttachments(node, out = { images: [], logs: [], data: [] }) {
  for (const att of (node.attachments || [])) {
    const type = att.type || '';
    if (type.startsWith('image/')) {
      out.images.push(att);
    } else if (type.startsWith('text/')) {
      out.logs.push(att);
    } else if (type.includes('json')) {
      out.data.push(att);
    }
  }
  for (const step of (node.steps || [])) {
    collectAttachments(step, out);
  }
  return out;
}

function getAttachmentStep(name) {
  return String(name)
    .replace(/\s*-\s*screenshot\s*$/i, '')
    .replace(/\s*-\s*data\s*$/i, '')
    .trim();
}

const EXTRA_SCREENSHOT_DIRS = [
  path.resolve('test-results'),
  path.resolve('test-results-temp')
];

function collectExtraScreenshots(startTime, endTime, seenImageHashes = new Set(), maxCount = 20) {
  const candidates = [];
  const bufferMs = 5 * 60 * 1000;
  const minTime = startTime ? startTime - bufferMs : 0;
  const maxTime = endTime ? endTime + bufferMs : Infinity;
  for (const dir of EXTRA_SCREENSHOT_DIRS) {
    if (!fs.existsSync(dir)) continue;
    function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) {
          // Allure/evidence attachments are already rendered from the result JSON.
          // Only collect genuine Playwright auto-screenshots from the test run folder.
          if (e.name === 'attachments') return;
          walk(p);
        } else if (e.name.toLowerCase().endsWith('.png')) {
          // Skip evidence files that are already attached to Allure results.
          const base = e.name.toLowerCase();
          if (base.startsWith('evidence-')) return;
          if (base.includes('attachment')) return;
          try {
            const mtime = fs.statSync(p).mtime.getTime();
            if (mtime >= minTime && mtime <= maxTime) candidates.push({ p, mtime });
          } catch (_) {}
        }
      }
    }
    walk(dir);
  }
  // Prefer the newest/most-relevant extras and never include exact duplicates.
  candidates.sort((a, b) => b.mtime - a.mtime);
  const out = [];
  for (const { p } of candidates) {
    if (out.length >= maxCount) break;
    try {
      const file = fs.readFileSync(p);
      const hash = crypto.createHash('sha256').update(file).digest('hex');
      if (seenImageHashes.has(hash)) continue;
      seenImageHashes.add(hash);
      out.push({ path: p, b64: file.toString('base64'), hash });
    } catch (_) {}
  }
  return out;
}

function getAttachmentContent(att) {
  if (att.body) {
    return Buffer.from(att.body, 'base64').toString('utf8');
  }
  if (att.source) {
    const file = readAttachment(att.source);
    if (!file) return null;
    return file.toString('utf8');
  }
  return null;
}

function parseDataAttachment(att) {
  const content = getAttachmentContent(att);
  if (!content) return null;
  try {
    return JSON.parse(content);
  } catch (e) {
    return null;
  }
}

function renderDataPanel(data, discoveredCifId = '') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return '';
  const patched = { ...data };
  for (const key of Object.keys(patched)) {
    if (/^cif/i.test(key)) {
      const val = patched[key] === undefined || patched[key] === null ? '' : String(patched[key]);
      if (discoveredCifId && (!val || !/\d{5,}/.test(val))) {
        patched[key] = discoveredCifId;
      }
    }
  }
  let entries = Object.entries(patched)
    .filter(([k]) => k !== 'screenshot' && k !== 'timestamp' && !k.startsWith('field_'))
    .sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return '';
  if (entries.length > 25) entries = entries.slice(0, 25);
  const rows = entries.map(([k, v]) => {
    const value = v === undefined || v === null ? '' : String(v);
    const valueClass = value ? 'value-ok' : 'value-missing';
    return `<tr><td class="data-key">${escapeHtml(k)}</td><td class="data-value ${valueClass}">${escapeHtml(value)}</td></tr>`;
  }).join('');
  return `<div class="data-panel">
    <div class="data-title">Captured Data</div>
    <table class="data-table">${rows}</table>
  </div>`;
}

function renderImageAttachment(att, data, status, index, b64, discoveredCifId = '') {
  const action = escapeHtml(getAttachmentStep(att.name));
  const dataHtml = data ? renderDataPanel(data, discoveredCifId) : '';
  return `<div class="attachment screenshot status-${status}">
    <div class="screenshot-step">Step ${index}: ${action}</div>
    <img src="data:${att.type};base64,${b64}" alt="${action}" />
    <div class="screenshot-caption">Action: ${action}</div>
    ${dataHtml}
  </div>`;
}

function renderTest(result, seenImageHashes = new Set()) {
  const title = escapeHtml(result.name || 'Unnamed test');
  const suite = getLabel(result, 'suite') || 'Unknown suite';
  const duration = formatDuration(result.start, result.stop);
  const message = result.statusDetails && result.statusDetails.message ? escapeHtml(result.statusDetails.message) : '';
  const status = result.status || 'unknown';
  const statusIcon = `<span class="status-icon status-${status}">${status.toUpperCase()}</span>`;
  const { images, data } = collectAttachments(result);
  const discoveredCifId = extractCifIdFromResult(result);

  const dataByStep = new Map();
  for (const d of data) {
    const step = getAttachmentStep(d.name);
    dataByStep.set(step, parseDataAttachment(d));
  }

  let imgHtml = '';
  let stepNumber = 0;
  for (const img of images) {
    const file = readAttachment(img.source);
    if (!file) continue;
    const hash = crypto.createHash('sha256').update(file).digest('hex');
    // Render every explicitly attached evidence screenshot, even when two
    // captures are visually identical (for example, required before/after evidence).
    seenImageHashes.add(hash);
    stepNumber++;
    const stepData = dataByStep.get(getAttachmentStep(img.name));
    const b64 = file.toString('base64');
    imgHtml += renderImageAttachment(img, stepData, status, stepNumber, b64, discoveredCifId);
  }

  return `
    <section class="test">
      <h2 class="test-title">
        <span class="status-icon status-${status}">${status}</span>
        ${title}
      </h2>
      <div class="test-meta">
        <span><strong>Suite:</strong> ${escapeHtml(suite)}</span>
        <span><strong>Status:</strong> ${escapeHtml(status)}</span>
        <span><strong>Duration:</strong> ${duration}</span>
      </div>
      ${message ? `<div class="message">${message}</div>` : ''}
      ${imgHtml ? `<div class="screenshots-section"><h3>Evidence Screenshots</h3><div class="screenshot-gallery">${imgHtml}</div></div>` : ''}
    </section>`;
}

function detectLatestRun(parsed) {
  if (parsed.length <= 1) return parsed.map(p => p.file);

  const sorted = [...parsed].sort((a, b) => (a.start || a.mtime) - (b.start || b.mtime));
  const idles = [];
  let maxStopSoFar = sorted[0].stop || sorted[0].mtime;

  for (let i = 0; i < sorted.length - 1; i++) {
    maxStopSoFar = Math.max(maxStopSoFar, sorted[i].stop || sorted[i].mtime);
    const nextStart = sorted[i + 1].start || sorted[i + 1].mtime;
    const idle = Math.max(0, nextStart - maxStopSoFar);
    idles.push(idle);
  }

  if (idles.length === 1) {
    // Only two results total: keep only the newer one if there was a clear pause.
    return idles[0] > 60000 ? [sorted[1].file] : sorted.map(p => p.file);
  }

  // Find the last gap that is dramatically larger than the gap before it.
  // That last big gap marks the start of the latest run.
  const factor = 100;
  const minPrev = 1000; // 1s floor for the first comparison
  let boundaryIdx = -1;
  for (let i = 0; i < idles.length; i++) {
    const prev = i === 0 ? minPrev : idles[i - 1];
    if (idles[i] > Math.max(minPrev, prev) * factor) {
      boundaryIdx = i;
    }
  }

  if (boundaryIdx !== -1) {
    return sorted.slice(boundaryIdx + 1).map(p => p.file);
  }

  return sorted.map(p => p.file);
}

function renderExtraScreenshots(files) {
  if (!files || !files.length) return '';
  let index = 0;
  const items = files.map(fileObj => {
    try {
      const file = fileObj.path || fileObj;
      const b64 = fileObj.b64 || fs.readFileSync(file).toString('base64');
      const caption = path.relative(process.cwd(), file);
      index++;
      return `<div class="attachment screenshot"><div class="screenshot-step">Extra ${index}</div><img src="data:image/png;base64,${b64}" alt="${escapeHtml(caption)}" /><div class="screenshot-caption">Extra: ${escapeHtml(caption)}</div></div>`;
    } catch (e) { return ''; }
  }).filter(Boolean).join('');
  if (!items) return '';
  return `<section class="test"><h2>Additional Screenshots (Playwright output)</h2><div class="screenshot-gallery">${items}</div></section>`;
}

function renderDashboard(results, suiteName = 'Allure', specFiles = null) {
  if (!results.length) return '';
  const start = Math.min(...results.map(r => r.start || 0));
  const stop = Math.max(...results.map(r => r.stop || 0));
  const counts = { passed: 0, failed: 0, broken: 0, skipped: 0, unknown: 0 };
  for (const r of results) {
    const status = r.status || 'unknown';
    counts[status] = (counts[status] || 0) + 1;
  }
  const total = results.length;
  const passed = counts.passed || 0;
  const successRate = total ? Math.round((passed / total) * 100) : 0;
  const statBox = (status, label) => {
    const count = counts[status] || 0;
    return count ? `<div class="dashboard-box stat-${status}"><span class="value">${count}</span><span class="label">${label}</span></div>` : '';
  };
  return `
    <section class="dashboard">
      <h2>Summary</h2>
      <div class="dashboard-grid">
        ${statBox('passed', 'Passed')}
        ${statBox('failed', 'Failed')}
        ${statBox('broken', 'Broken')}
        ${statBox('skipped', 'Skipped')}
        <div class="dashboard-box stat-total"><span class="value">${total}</span><span class="label">Total</span></div>
        <div class="dashboard-box stat-rate"><span class="value">${successRate}%</span><span class="label">Pass Rate</span></div>
        <div class="dashboard-box stat-duration"><span class="value">${formatDuration(start, stop)}</span><span class="label">Duration</span></div>
      </div>
    </section>`;
}

async function main() {
  let fallbackMode = false;
  let allFiles = [];
  let fallbackData = null;

  if (!fs.existsSync(RESULTS_DIR)) {
    console.warn(`Allure results directory not found: ${RESULTS_DIR}`);
  } else {
    allFiles = fs.readdirSync(RESULTS_DIR).filter(f => f.endsWith('-result.json'));
  }

  if (allFiles.length === 0) {
    console.warn(`No allure result files found in ${RESULTS_DIR}`);
  }

  const parsed = allFiles.map(file => {
    const result = JSON.parse(fs.readFileSync(path.join(RESULTS_DIR, file), 'utf8'));
    const mtime = fs.statSync(path.join(RESULTS_DIR, file)).mtime.getTime();
    return {
      file,
      result,
      start: typeof result.start === 'number' ? result.start : mtime,
      stop: typeof result.stop === 'number' ? result.stop : mtime,
      mtime
    };
  });

  let testOrder = {};
  try { testOrder = require(TEST_ORDER_FILE); } catch (e) { testOrder = {}; }
  let manifest = null;
  let selectedFiles;
  if (fs.existsSync(LAST_RUN_FILE)) {
    manifest = JSON.parse(fs.readFileSync(LAST_RUN_FILE, 'utf8'));
    if (Array.isArray(manifest.files) && manifest.files.length) {
      const manifestMtime = fs.statSync(LAST_RUN_FILE).mtime.getTime();
      const newestResultMtime = Math.max(...parsed.map(p => p.mtime));
      const allManifestFilesExist = manifest.files.every(f => allFiles.includes(f));
      if (allManifestFilesExist && manifestMtime >= newestResultMtime) {
        selectedFiles = manifest.files;
        console.log(`Using run manifest: ${selectedFiles.length} result(s)`);
      }
    }

    if (!selectedFiles && manifest && manifest.suite) {
      const sourceSpecs = Array.isArray(manifest.specFiles) && manifest.specFiles.length
        ? manifest.specFiles
        : testOrder[manifest.suite];
      if (Array.isArray(sourceSpecs) && sourceSpecs.length) {
        const suiteFiles = new Set(sourceSpecs);
        const startTime = typeof manifest.startTime === 'number' ? manifest.startTime : 0;
        const relevant = parsed.filter(p => suiteFiles.has(getPackageFile(p.result)) && p.mtime >= startTime)
          .sort((a, b) => (a.start || a.mtime) - (b.start || b.mtime));
        selectedFiles = detectLatestRun(relevant);
        if (selectedFiles.length > 0) {
          console.log(`Using suite ${manifest.suite}: ${selectedFiles.length} result(s)`);
        }
      }
    }
  }

  if (!selectedFiles || selectedFiles.length === 0) {
    selectedFiles = detectLatestRun(parsed);
    console.log(`Detected latest run: ${selectedFiles.length} result(s)`);
  }

  if (onlyFilter) {
    const matching = parsed.filter(p => {
      const label = (p.result.labels || []).find(l => l.name === 'suite' || l.name === 'package')?.value || '';
      const key = ((label + ' ' + p.result.fullName + ' ' + p.result.name) || '').toLowerCase();
      return key.includes(onlyFilter.toLowerCase());
    });
    const latest = matching.sort((a, b) => (b.start || b.mtime) - (a.start || a.mtime))[0];
    selectedFiles = latest ? [latest.file] : [];
    console.log(`Filtered by "${onlyFilter}": ${selectedFiles.length} result(s)`);
  }

  let results = selectedFiles
    .map(f => parsed.find(p => p.file === f).result)
    .sort((a, b) => (a.start || 0) - (b.start || 0));

  if (!results.length) {
    fallbackData = buildExecutionFallback();
    if (fallbackData && fallbackData.results.length) {
      results = fallbackData.results;
      fallbackMode = true;
      console.log(`Using execution results fallback: ${results.length} result(s)`);
    }
  }

  if (!results.length) {
    console.error('No allure results or execution results available to generate a report.');
    process.exit(1);
  }

  if (!fallbackMode) {
    const hasActionableResults = results.some(r => r.status && !['skipped', 'unknown'].includes(r.status));
    if (!hasActionableResults) {
      console.warn('The selected run produced only skipped/unknown test results. A PDF will still be generated from the available results.');
    }
  }

  const generated = (() => {
  const s = new Date().toLocaleString('en-US', {
    timeZone: 'Atlantic/Bermuda',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4}), (\d{2}:\d{2}:\d{2})/);
  return m ? `${m[3]}-${m[1]}-${m[2]} ${m[4]}` : s;
})();
  let suiteName = fallbackMode ? fallbackData.suiteName : resolveSuiteName(results);
  const cifId = fallbackMode ? '' : extractCifId(results);
  const outputName = onlyFilter
    ? onlyFilter.replace(/[^a-z0-9]+/gi, ' ').trim()
    : suiteName;
  const cifSuffix = cifId ? `_CIF_${cifId}` : '';
  const OUTPUT_HTML = path.join(OUTPUT_DIR, `${outputName}${cifSuffix}_report.html`);
  const OUTPUT_PDF = path.join(OUTPUT_DIR, `${outputName}${cifSuffix}_report.pdf`);

  // Avoid regenerating the PDF if inputs have not changed since the last run.
  let newestInput = 0;
  for (const file of allFiles) {
    try { newestInput = Math.max(newestInput, fs.statSync(path.join(RESULTS_DIR, file)).mtimeMs); } catch (_) {}
  }
  if (fs.existsSync(LAST_RUN_FILE)) {
    try { newestInput = Math.max(newestInput, fs.statSync(LAST_RUN_FILE).mtimeMs); } catch (_) {}
  }
  if (fallbackMode && fs.existsSync(EXECUTION_RESULTS_FILE)) {
    try { newestInput = Math.max(newestInput, fs.statSync(EXECUTION_RESULTS_FILE).mtimeMs); } catch (_) {}
  }
  // Regenerate if the generator script itself is updated.
  try { newestInput = Math.max(newestInput, fs.statSync(__filename).mtimeMs); } catch (_) {}
  if (fs.existsSync(OUTPUT_PDF) && fs.statSync(OUTPUT_PDF).mtimeMs >= newestInput) {
    console.log(`PDF report is up-to-date: ${OUTPUT_PDF}`);
    return;
  }

  const seenImageHashes = new Set();
  const testsHtml = results.map(r => renderTest(r, seenImageHashes)).join('');
  const runStart = Math.min(...results.map(r => r.start || 0));
  const runStop = Math.max(...results.map(r => r.stop || 0));
  const extraScreenshots = collectExtraScreenshots(runStart, runStop, seenImageHashes, 20);
  const extraSectionHtml = renderExtraScreenshots(extraScreenshots);
  const dashboardHtml = renderDashboard(results);
  const pageTitle = `${suiteName} Test Report (PDF)`;
  const htmlTitle = `${suiteName} Test Report - PDF`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(htmlTitle)}</title>
  <style>
    @page { margin: 1cm; }
    body { font-family: Arial, sans-serif; font-size: 11px; color: #222; }
    h1 { font-size: 18px; margin: 0 0 12px; }
    h2 { font-size: 14px; margin: 0 0 8px; }
    h3 { font-size: 12px; margin: 10px 0 6px; text-transform: uppercase; }
    .header { border-bottom: 2px solid #444; padding-bottom: 8px; margin-bottom: 16px; }
    .test { border: 1px solid #ccc; padding: 12px; margin-bottom: 16px; }
    .test:not(:first-of-type) { page-break-before: always; }
    .test-meta { color: #555; margin-bottom: 8px; }
    .test-meta span { display: inline-block; margin-right: 16px; }
    .status-icon { display: inline-block; padding: 2px 6px; border-radius: 3px; font-weight: bold; text-transform: uppercase; font-size: 10px; margin-right: 6px; color: #fff; }
    .status-icon.status-passed, .status-passed .status-icon { background: #2da94f; }
    .status-icon.status-failed, .status-failed .status-icon { background: #d00; }
    .status-icon.status-broken, .status-broken .status-icon { background: #f39c12; }
    .status-icon.status-skipped, .status-skipped .status-icon { background: #aaa; }
    .status-icon.status-unknown, .status-unknown .status-icon { background: #777; }
    .message { background: #ffecec; border-left: 4px solid #d00; padding: 8px; margin: 8px 0; font-weight: bold; }
    .trace pre { background: #f8f8f8; padding: 8px; overflow-wrap: break-word; white-space: pre-wrap; font-size: 9px; }
    .steps { margin-top: 8px; }
    .step { margin: 4px 0 4px 12px; }
    .level-0 { margin-left: 0; }
    .level-1 { margin-left: 12px; }
    .level-2 { margin-left: 24px; }
    .step-header { padding: 3px 0; }
    .step-name { font-weight: 600; }
    .step-duration { color: #666; margin-left: 8px; font-size: 10px; }
    .attachment { margin: 6px 0; }
    .attachment img { max-width: 100%; border: 1px solid #ddd; }
    .att-name { font-weight: bold; margin: 4px 0; }
    .main-actions { margin: 8px 0; }
    .main-actions ol { margin: 0 0 12px 18px; padding: 0; }
    .main-actions li { margin-bottom: 4px; }
    .screenshot-caption { margin-top: 6px; font-weight: 600; color: #333; }
    .screenshot-step { font-weight: bold; font-size: 11px; color: #333; margin-bottom: 6px; }
    .data-panel { margin-top: 8px; padding: 6px; border: 1px solid #ccc; border-radius: 3px; background: #f9f9f9; }
    .data-title { font-weight: bold; font-size: 10px; margin-bottom: 4px; }
    .data-table { border-collapse: collapse; width: 100%; font-size: 9px; }
    .data-table th, .data-table td { padding: 3px 5px; border: 1px solid #ddd; }
    .data-table th { background: #f5f5f5; font-weight: bold; }
    .data-table tr.status-passed { background: #d4edda; }
    .data-table tr.status-failed { background: #f8d7da; }
    .data-table tr.status-broken { background: #fff3cd; }
    .data-table tr.status-skipped { background: #e2e3e5; }
    .data-key { font-weight: 600; color: #333; width: 30%; }
    .data-value { color: #222; }
    .status-banner { padding: 8px 12px; border-radius: 4px; font-weight: bold; margin: 8px 0; }
    .status-banner.status-passed { background: #d4edda; color: #155724; }
    .status-banner.status-failed { background: #f8d7da; color: #721c24; }
    .status-banner.status-broken { background: #fff3cd; color: #856404; }
    .status-banner.status-skipped { background: #e2e3e5; color: #383d41; }
    .value-ok { background: #d4edda; color: #155724; }
    .value-missing { background: #f8d7da; color: #721c24; }
    .attachment.status-passed img { border: 3px solid #2da94f; }
    .attachment.status-failed img { border: 3px solid #d00; }
    .attachment.status-broken img { border: 3px solid #f39c12; }
    .attachment.status-skipped img { border: 3px solid #aaa; }
    .log-block { background: #1e1e1e; color: #d4d4d4; padding: 8px; border-radius: 4px; font-family: Consolas, monospace; font-size: 9px; white-space: pre-wrap; }
    .line { padding: 1px 0; }
    .sp-line { background: #3c2a00; color: #ffdd57; font-weight: bold; }
    .note { font-style: italic; color: #555; }
    .dashboard { margin-bottom: 16px; }
    .dashboard h2 { margin-bottom: 10px; }
    .dashboard-grid { display: flex; flex-wrap: nowrap; gap: 8px; }
    .dashboard-box { border: 1px solid #ccc; border-radius: 4px; padding: 8px 4px; flex: 1 1 0; min-width: 0; text-align: center; background: #fafafa; overflow: hidden; }
    .dashboard-box .value { display: block; font-size: 18px; font-weight: bold; color: #333; }
    .dashboard-box .label { display: block; font-size: 9px; text-transform: uppercase; color: #666; margin-top: 4px; }
    .summary-stats { flex-wrap: nowrap; gap: 4px; }
    .summary-stats .dashboard-box { flex: 1 1 0; min-width: 0; padding: 6px 2px; overflow-wrap: break-word; border-color: #ccc; }
    .summary-stats .dashboard-box .value { font-size: 18px; }
    .summary-stats .dashboard-box .label { font-size: 8px; }
    .summary-stats .stat-total { background: #e6f2ff; border-color: #b3d7ff; }
    .summary-stats .stat-passed { background: #d4edda; border-color: #c3e6cb; }
    .summary-stats .stat-passed .value { color: #155724; }
    .summary-stats .stat-failed { background: #f8d7da; border-color: #f5c6cb; }
    .summary-stats .stat-failed .value { color: #721c24; }
    .summary-stats .stat-skipped { background: #e2e3e5; border-color: #d6d8db; }
    .summary-stats .stat-skipped .value { color: #383d41; }
    .summary-stats .stat-rate { background: #fff3cd; border-color: #ffeeba; }
    .summary-stats .stat-duration { background: #d1ecf1; border-color: #bee5eb; }
    .stat-passed .value { color: #2da94f; }
    .stat-failed .value { color: #d00; }
    .stat-broken .value { color: #f39c12; }
    .stat-skipped .value { color: #aaa; }
    .stat-unknown .value { color: #777; }
    .stat-total .value, .stat-rate .value, .stat-duration .value { color: #333; }
    .spec-files { margin-top: 16px; }
    .spec-files h3 { margin-bottom: 6px; text-transform: none; font-size: 12px; }
    .spec-list { list-style-type: disc; margin: 0 0 0 18px; padding: 0; font-size: 10px; }
    .spec-list li { margin-bottom: 3px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(pageTitle)}</h1>
    <div>Generated (Bermuda time): ${generated} | Tests: ${results.length}</div>
  </div>
  ${dashboardHtml}
  ${testsHtml}
  ${extraSectionHtml}
</body>
</html>`;

  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }
  fs.writeFileSync(OUTPUT_HTML, html, 'utf8');

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const fileUrl = 'file:///' + OUTPUT_HTML.replace(/\\/g, '/');
  await page.goto(fileUrl, { waitUntil: 'load' });
  await page.pdf({
    path: OUTPUT_PDF,
    format: 'A4',
    printBackground: true,
    margin: { top: '1cm', right: '1cm', bottom: '1cm', left: '1cm' }
  });
  await browser.close();

  console.log(`PDF report generated: ${OUTPUT_PDF}`);
}

main().catch(err => {
  console.error('Failed to generate PDF:', err);
  process.exit(1);
});

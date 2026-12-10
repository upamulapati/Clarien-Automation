const fs = require('fs');
const path = require('path');
const xlsx = require('xlsx');

const EXCEL_PATH = path.resolve(__dirname, '../data/test-data.xlsx');
const JSON_PATH = path.resolve(__dirname, '../data/retail-loan-creation-test-data.json');

function getCreationData() {
  const { scenarios } = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
  const scenario = scenarios[0];
  const d = {};

  // Control fields.
  d.instance = '1';
  d.flowName = 'Retailloancreation';
  d.name = 'Create Retail Loan';
  d.sharedKey = '';
  d.menuOption = 'HOAACLA';
  d.function = 'Open';
  d.enabled = 'Y';

  // Top-level data fields.
  const topFields = [
    'Currency',
    'Sol Id',
    'CIF Id',
    'Scheme Code',
    'Loan Amount',
    'Loan Period (Months)',
    'No. Of Instalments',
    'Operative A/c Id',
    'Expiry Date',
  ];
  topFields.forEach((k) => {
    if (scenario[k] !== undefined) d[k] = scenario[k];
  });

  const add = (k, v) => {
    if (v === undefined || v === null) return;
    if (typeof v === 'object') return;
    d[k] = String(v);
  };

  const tabs = scenario.tabs || {};

  // General
  const general = tabs.General || {};
  for (const [k, v] of Object.entries(general)) {
    add(k, v);
    // Also expose old lowercase statement aliases under their canonical names.
    if (k === 'statementWeek') add('Statement Frequency Week', v);
    if (k === 'statementDay') add('Statement Frequency Day', v);
    if (k === 'statementP') add('Statement Frequency Holiday Status', v);
    if (k === 'statementG') add('Statement Frequency Calendar Base', v);
  }

  // A/C Interest
  const acInterest = tabs['A/C Interest'] || {};
  for (const [k, v] of Object.entries(acInterest)) add(k, v);

  // Loan Details - map JSON-specific keys to Excel column names.
  const loanDetails = tabs['Loan Details'] || {};
  for (const [k, v] of Object.entries(loanDetails)) {
    if (k === 'Loan Amt.') {
      add('Loan Amount', v);
    } else if (k === 'Operative A/c. ID') {
      add('Operative A/c Id', v);
    } else {
      add(k, v);
    }
  }

  // L/A Interest
  const laInterest = tabs['L/A Interest'] || {};
  for (const [k, v] of Object.entries(laInterest)) add(k, v);

  // Payment Plan
  const paymentPlan = tabs['Payment Plan'] || {};
  for (const [k, v] of Object.entries(paymentPlan)) add(k, v);

  // Extra Payment Schedule (prefixed columns)
  const eps = tabs['Extra Payment Schedule'] || {};
  for (const [k, v] of Object.entries(eps)) {
    add(`Extra Payment Schedule ${k}`, v);
  }

  // MIS Codes - prefix free fields to avoid clashing with Document.
  const mis = tabs['MIS Codes'] || {};
  for (const [k, v] of Object.entries(mis)) {
    if (k === 'Free Code 1') add('MIS Codes Free Code 1', v);
    else if (k === 'Free Code 2') add('MIS Codes Free Code 2', v);
    else if (k === 'Free Text 1') add('MIS Free Text 1', v);
    else if (k === 'Free Text 2') add('MIS Free Text 2', v);
    else add(k, v);
  }

  // Account Limits
  const accountLimits = tabs['Account Limits'] || {};
  for (const [k, v] of Object.entries(accountLimits)) {
    add(k, v);
    if (k === 'Expiry Date' && !d['Expiry Date']) {
      d['Expiry Date'] = String(v);
    }
  }

  // Others
  const others = tabs.Others || {};
  for (const [k, v] of Object.entries(others)) {
    if (k === 'externalSystemPricingFor') add('External System Pricing For', v);
    else if (k === 'relationshipPricingId') add('Relationship Pricing ID', v);
    else if (k === 'pricingEffectiveDate') add('Pricing Effective Date', v);
    else if (k === 'pricingReviewDate') add('Pricing Review Date', v);
    else add(k, v);
  }

  // Document
  const document = tabs.Document || {};
  for (const [k, v] of Object.entries(document)) {
    if (k === 'scanDetails') add('Scan Details', v);
    else if (k === 'Free Text 1') add('Document Free Text 1', v);
    else if (k === 'Free Text 2') add('Document Free Text 2', v);
    else add(k, v);
  }

  // Related Party
  const related = tabs['Related Party'] || {};
  for (const [k, v] of Object.entries(related)) {
    add(k, v);
  }
  if (related.relatedPartyCifId) {
    d['Add related parties'] = 'Yes';
  }

  // If top-level expiry is still empty, default to Account Limits expiry.
  if (!d['Expiry Date'] && accountLimits['Expiry Date']) {
    d['Expiry Date'] = String(accountLimits['Expiry Date']);
  }

  return d;
}

function main() {
  const creationRow = getCreationData();

  const wb = xlsx.readFile(EXCEL_PATH);
  const oldRows = [];
  if (wb.Sheets['retail_loans']) {
    const data = xlsx.utils.sheet_to_json(wb.Sheets['retail_loans'], { defval: '' });
    oldRows.push(...data);
  }

  // Build header list from creation row plus old headers, preserving order where possible.
  const controlHeaders = ['instance', 'flowName', 'name', 'sharedKey', 'menuOption', 'function', 'enabled'];
  const oldHeaders = oldRows.length ? Object.keys(oldRows[0]) : [];

  // Desired extra downstream columns that may not be in creation row.
  const downstreamCols = [
    'Loan Account Number',
    'Transaction Type',
    'Mode Of Disbursement',
    'Disbursement Amount',
    'Partial',
    'Payoff Value Date',
    'Collect/Refund A/c Id',
    'Reason Code',
    'Reason Description',
    'Chargeoff Mode',
    'Recovery Amount',
    'Source A/c Id',
    'Value Date',
    'Add related parties',
    'Sheet',
    'relationType',
    'Relation Code',
    'Designation Code',
    'relatedPartyCifId',
    'Print Advice for Standing Instruction',
    'Print Deposit Notice',
    'Print Loan Notice',
    'Interest Certificate',
    'Interest Rate Change Advice',
    'Interim Transaction Report (942) required',
    'Exclude from Combined Statement',
  ];

  const headerSet = new Set([...controlHeaders, ...oldHeaders, ...Object.keys(creationRow), ...downstreamCols]);
  const headers = [];
  // Start with controls, then old non-control headers in their old order, then any remaining keys.
  for (const h of controlHeaders) {
    if (headerSet.has(h) && !headers.includes(h)) headers.push(h);
  }
  for (const h of oldHeaders) {
    if (headerSet.has(h) && !headers.includes(h)) headers.push(h);
  }
  for (const h of Object.keys(creationRow)) {
    if (headerSet.has(h) && !headers.includes(h)) headers.push(h);
  }
  for (const h of downstreamCols) {
    if (headerSet.has(h) && !headers.includes(h)) headers.push(h);
  }

  // Build rows.
  const newRows = [];

  // Replace creation row (first old row or append).
  newRows.push(creationRow);

  // Add remaining old rows with enabled=N and no data values.
  for (let i = 1; i < oldRows.length; i++) {
    const r = oldRows[i];
    const out = {};
    for (const h of controlHeaders) {
      if (h === 'enabled') {
        out[h] = 'N';
      } else if (h === 'name') {
        out[h] = r[h] || r['name'] || '';
      } else {
        out[h] = r[h] || '';
      }
    }
    newRows.push(out);
  }

  // Fill missing headers with empty strings.
  const finalRows = newRows.map((r) => {
    const out = {};
    for (const h of headers) {
      out[h] = r[h] !== undefined ? r[h] : '';
    }
    return out;
  });

  const ws = xlsx.utils.json_to_sheet(finalRows, { raw: true });
  wb.Sheets['retail_loans'] = ws;

  // Ensure workbook references the sheet if it was newly created.
  if (!wb.SheetNames.includes('retail_loans')) {
    wb.SheetNames.push('retail_loans');
  }

  xlsx.writeFile(wb, EXCEL_PATH);
  console.log('Rebuilt retail_loans worksheet with', finalRows.length, 'rows and', headers.length, 'columns.');
}

main();

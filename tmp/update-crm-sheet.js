const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const excelPath = path.resolve(__dirname, '../data/test-data.xlsx');
const backupPath = path.resolve(__dirname, '../data/test-data.xlsx.bak2');

// Backup current workbook
fs.copyFileSync(excelPath, backupPath);

const wb = XLSX.readFile(excelPath);
const ws = wb.Sheets['CRM'];
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
const headerRow = rows[0];
const rowIdx = rows.findIndex((r, i) => i > 0 && String(r[0]).trim() === '3');
if (rowIdx === -1) throw new Error('instance 3 row not found');

function setCell(colName, value) {
  const colIdx = headerRow.indexOf(colName);
  if (colIdx === -1) {
    console.warn(`Column not found: ${colName}`);
    return;
  }
  const addr = XLSX.utils.encode_cell({ r: rowIdx, c: colIdx });
  ws[addr] = { t: 's', v: String(value) };
  console.log(`Set ${addr} (${colName}) = ${value}`);
}

setCell('Foreign A/c. Tax Reporting Required', 'Y');
setCell('Foreign Tax Reporting Status', 'NO TIN IS REQUIRED');
setCell('Is Document Verified', 'Y');
setCell('isPreferred', 'Y');

// Recompute the worksheet range in case new cells extended it
const range = XLSX.utils.decode_range(ws['!ref']);
range.e.r = Math.max(range.e.r, rowIdx);
ws['!ref'] = XLSX.utils.encode_range(range);

XLSX.writeFile(wb, excelPath);
console.log('Workbook saved.');

// Regenerate crm-step-data.json
const { resolve } = require('../scripts/crmDataResolver');
resolve('retail', 3, 'CRM');
console.log('Regenerated crm-step-data.json');

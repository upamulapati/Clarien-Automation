const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const excelPath = path.resolve(__dirname, '../data/test-data.xlsx');
const excelBackup = path.resolve(__dirname, '../data/test-data.xlsx.bak');
const layoutPath = path.resolve(__dirname, '../scripts/crmDataLayout.js');
const layoutBackup = path.resolve(__dirname, '../scripts/crmDataLayout.js.bak');

// Backup files before modification
fs.copyFileSync(excelPath, excelBackup);
fs.copyFileSync(layoutPath, layoutBackup);

// 1. Modify Excel workbook: insert code columns before display columns
const wb = XLSX.readFile(excelPath);
const sheetName = 'CRM';
const ws = wb.Sheets[sheetName];
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

const headerRow = rows[0];
const cityOfBirthIdx = headerRow.indexOf('City of Birth');
const customerTypeIdx = headerRow.indexOf('Customer Type');

if (cityOfBirthIdx === -1 || customerTypeIdx === -1) {
  throw new Error(`Could not locate columns: City of Birth=${cityOfBirthIdx}, Customer Type=${customerTypeIdx}`);
}

// Instance 3 is the third data row (header at index 0, so row index 7 is the 8th Excel row)
const instance3RowIdx = rows.findIndex((r, idx) => idx > 0 && Number(r[0]) === 3);
if (instance3RowIdx === -1) {
  throw new Error('Could not locate instance 3 row');
}

// Insert columns in descending index order so lower index insertions do not shift the higher one
function insertColumn(dataRows, atIdx, header, valueRowIdx, value) {
  for (const row of dataRows) {
    row.splice(atIdx, 0, '');
  }
  dataRows[0][atIdx] = header;
  if (valueRowIdx !== undefined && valueRowIdx >= 0) {
    dataRows[valueRowIdx][atIdx] = value;
  }
}

insertColumn(rows, customerTypeIdx, 'customerTypeCode', instance3RowIdx, '41');
insertColumn(rows, cityOfBirthIdx, 'cityOfBirthCode', instance3RowIdx, 'HAMI');

// Replace the CRM sheet with the updated data
wb.Sheets[sheetName] = XLSX.utils.aoa_to_sheet(rows);
XLSX.writeFile(wb, excelPath);

// 2. Update SECTION_RANGES in crmDataLayout.js
// Columns before index 35 are unchanged, [35-41] shift +1, [42+] shift +2
function shiftSectionNumber(n) {
  if (n < 35) return n;
  if (n < 42) return n + 1;
  return n + 2;
}

let layout = fs.readFileSync(layoutPath, 'utf8');
const startMarker = 'const SECTION_RANGES = {';
const startIdx = layout.indexOf(startMarker);
if (startIdx === -1) {
  throw new Error('SECTION_RANGES marker not found in crmDataLayout.js');
}
const endIdx = layout.indexOf('\n};', startIdx);
if (endIdx === -1) {
  throw new Error('SECTION_RANGES closing marker not found');
}
const before = layout.slice(0, startIdx);
const block = layout.slice(startIdx, endIdx + 3);
const after = layout.slice(endIdx + 3);

const updatedBlock = block.replace(/\b(\d{1,3})\b/g, (match, num) => {
  return String(shiftSectionNumber(parseInt(num, 10)));
});

fs.writeFileSync(layoutPath, before + updatedBlock + after, 'utf8');

// 3. Regenerate crm-step-data.json for retail instance 3
const { resolve } = require('../scripts/crmDataResolver');
resolve('retail', 3, 'CRM');

console.log('Done:');
console.log(`  - Inserted cityOfBirthCode=${rows[instance3RowIdx][cityOfBirthIdx]} at column ${cityOfBirthIdx}`);
console.log(`  - Inserted customerTypeCode=${rows[instance3RowIdx][customerTypeIdx]} at column ${customerTypeIdx}`);
console.log('  - Backups saved to:');
console.log('      ' + excelBackup);
console.log('      ' + layoutBackup);

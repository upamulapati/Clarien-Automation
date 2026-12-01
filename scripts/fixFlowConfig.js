const xlsx = require('xlsx');
const fs = require('fs');
const path = require('path');

const excelPath = path.resolve(__dirname, '..', 'data', 'test-data.xlsx');

if (!fs.existsSync(excelPath)) {
  console.error('Excel file not found:', excelPath);
  process.exit(1);
}

const backupPath = path.resolve(__dirname, '..', 'data', `test-data-backup-${Date.now()}.xlsx`);
fs.copyFileSync(excelPath, backupPath);
console.log('Backup created:', backupPath);

const wb = xlsx.readFile(excelPath);
const ws = wb.Sheets['FlowConfig'];
if (!ws) {
  console.error('FlowConfig sheet not found');
  process.exit(1);
}

const rows = xlsx.utils.sheet_to_json(ws);

// Corrected configuration for the transferMaintenance flow.
// All standard posting/verification steps are enabled and point to the right
// TransferMaintenanceData instances, including newly added rows 14 and 15.
// Step 14 (spaccountfunding) remains disabled as requested.
const transferMaintenanceCorrections = {
  1: { dataRowId: '1,15', enabled: 'Y' },
  2: { dataRowId: '1,15', enabled: 'Y' },
  3: { dataRowId: '2,7,8,14', enabled: 'Y' },
  4: { dataRowId: '2,7,8,14', enabled: 'Y' },
  5: { dataRowId: '5', enabled: 'Y' },
  6: { dataRowId: '6', enabled: 'Y' },
  7: { dataRowId: '9', enabled: 'Y' },
  8: { dataRowId: '9', enabled: 'Y' },
  9: { enabled: 'N' },
  10: { enabled: 'N' },
  11: { enabled: 'N' },
  12: { enabled: 'N' },
  13: { enabled: 'N' },
  14: { dataRowId: '3,4', enabled: 'N' },
};

const seenTransferSteps = new Set();
const newRows = [];

for (const r of rows) {
  const flowName = String(r.flowName || '').toLowerCase();
  const step = Number(r.step);

  if (flowName === 'transfermaintenance' && transferMaintenanceCorrections[step] != null) {
    if (seenTransferSteps.has(step)) {
      // Drop duplicate transferMaintenance step rows (e.g. leftover step 14).
      continue;
    }
    seenTransferSteps.add(step);
    const corrected = { ...r, ...transferMaintenanceCorrections[step] };
    corrected.__EMPTY = corrected.__EMPTY ?? '';
    newRows.push(corrected);
  } else {
    newRows.push(r);
  }
}

const newWs = xlsx.utils.json_to_sheet(newRows);
wb.Sheets['FlowConfig'] = newWs;
xlsx.writeFile(wb, excelPath);

console.log('FlowConfig updated in', excelPath);

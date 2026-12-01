const xlsx = require('xlsx');
const path = require('path');
const fs = require('fs');

const excelPath = path.resolve(__dirname, '..', 'data', 'test-data.xlsx');
if (!fs.existsSync(excelPath)) {
  console.error('Excel not found:', excelPath);
  process.exit(1);
}

const wb = xlsx.readFile(excelPath);
const ws = wb.Sheets['FlowConfig'];
const rows = xlsx.utils.sheet_to_json(ws);

console.log('\n=== FlowConfig transferMaintenance rows ===\n');
for (const r of rows.filter(r => String(r.flowName).toLowerCase() === 'transfermaintenance')) {
  console.log(JSON.stringify(r, null, 2));
}

const tm = wb.Sheets['TransferMaintenanceData'];
const tmRows = xlsx.utils.sheet_to_json(tm, { defval: '' });
console.log('\n=== TransferMaintenanceData rows (first 25) ===\n');
for (const r of tmRows.slice(0, 25)) {
  console.log(JSON.stringify({ instance: r.instance, testType: r.testType, enabled: r.enabled }));
}

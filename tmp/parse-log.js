const fs = require('fs');
const path = process.argv[2] || 'tmp/retail-submit-fix5.log';
let s = '';
try { s = fs.readFileSync(path, 'utf8'); } catch (e) { s = fs.readFileSync(path, 'latin1'); }
s = s.replace(/\u0000/g, '').replace(/[^\u0020-\u007E\n\r]/g, ' ');
const lines = s.split(/\r?\n/);
const start = lines.findIndex(l => /TC_RET_SUBMIT|Preparing General Details submission|Submission|Submit via|Clicked actual Submit|Validation errors|CIF ID not captured|Process Selection popup not found/.test(l));
if (start >= 0) {
  console.log(lines.slice(Math.max(0, start - 20), Math.min(lines.length, start + 200)).join('\n'));
} else {
  const indices = lines.map((l, i) => /Submit|submit|CIF ID|Validation errors|Process Selection/.test(l) ? i : -1).filter(i => i >= 0).slice(-40);
  console.log('No submit section. Last relevant lines:');
  for (const i of indices) console.log(i + ': ' + lines[i]);
}

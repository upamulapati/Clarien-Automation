const fs = require('fs');
const path = 'c:/Users/Smartest/Clarien-Automation/tests/pages/CRM/crmRetailEndToEndPage.ts';
const content = fs.readFileSync(path, 'utf8');
const lines = content.split('\n');

const newLines = [
  "    // Activate the Currency sub-tab via the wizard tab driver and wait for the",
  "    // matching formDispFrame to become visible.",
  "    let ccyFrame: any = await this.activateWizardTab(",
  "      'tpageCont6',",
  "      /RetailTF_det|MainTFDetForm|AccountMod_det|CIFMod_det/i,",
  "      'input[name*=\\\"Add\\\"], input[name*=\\\"CCY\\\"], input[name*=\\\"MiscellaneousInfo\\\"], input[name*=\\\"strText10\\\"]'",
  "    );",
  "    if (!ccyFrame) {",
  "      // Fallback: click any visible 'Currency' text and search broadly for the frame.",
  "      for (const f of page.frames()) {",
  "        const t = f.getByText('Currency', { exact: false }).first();",
  "        if (await t.isVisible({ timeout: 3000 }).catch(() => false)) { await t.click(); console.log('\\u2713 Clicked Currency tab (text fallback)'); break; }",
  "      }",
  "      await page.waitForTimeout(this.timeouts.medium);",
  "      ccyFrame = await this.findActiveFormDispFrame(",
  "        page,",
  "        /RetailTF_det|MainTFDetForm|AccountMod_det|CIFMod_det/i,",
  "        'input[name*=\\\"Add\\\"], input[name*=\\\"CCY\\\"], input[name*=\\\"MiscellaneousInfo\\\"], input[name*=\\\"strText10\\\"]'",
  "      );",
  "    }",
  "    if (!ccyFrame) ccyFrame = this.accountFrame || page.frames().find((f: any) => !f.isDetached() && /AccountMod_det|RetailTF_det/i.test(f.url()));",
  "    if (!ccyFrame) { console.log('\\u26a0 Could not locate Currency tab frame'); return; }",
  "",
  "    await page.waitForTimeout(this.timeouts.medium);"
];

const startMarker = '    // before Currency tab';
const endMarker = '    const ccyList = TD.currencies || [TD.validCcyData];';
const start = lines.findIndex(l => l === startMarker);
const end = lines.findIndex(l => l === endMarker);
if (start === -1 || end === -1 || end <= start) {
  console.error('Markers not found', start, end);
  process.exit(1);
}
const result = [...lines.slice(0, start), ...newLines, ...lines.slice(end)];
fs.writeFileSync(path, result.join('\n'), 'utf8');
console.log('Patched Currency tab activation block');

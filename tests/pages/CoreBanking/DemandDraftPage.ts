import { Page, Locator, Frame } from '@playwright/test';
import { captureEvidence } from '../../helpers/evidence';

/**
 * Field metadata for the Excel-driven demand draft fields, mirroring the
 * TopUpDepositPage UiField convention. Keys match the camelCase columns on
 * the demanddraft worksheet (and the JSON field inventory in
 * data/demand-draft-fields.json).
 */
interface UiField {
  key: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'currency'
    | 'date'
    | 'dropdown'
    | 'radio'
    | 'checkbox'
    | 'textarea'
    | 'lookup'
    | 'readonly'
    | 'link';
  inputIndex?: number;
  skipIfFilled?: boolean;
}

// Fields on the HDDMI issuance screen (lower block). Readonly/link entries are
// part of the field inventory and are never filled.
const DD_DETAIL_FIELDS: UiField[] = [
  { key: 'demandDraftSrNo', label: 'Demand Draft Sr. No.', type: 'readonly' },
  { key: 'demandDraftNo', label: 'Demand Draft No.', type: 'readonly' },
  { key: 'demandDraftAmtInHc', label: 'Demand Draft Amt. in HC', type: 'readonly' },
  { key: 'drawnOnBank', label: 'Drawn On', type: 'lookup', inputIndex: 0, skipIfFilled: true },
  { key: 'drawnOnBranch', label: 'Drawn On', type: 'lookup', inputIndex: 1, skipIfFilled: true },
  { key: 'printSolId', label: 'Print Sol ID', type: 'lookup' },
  { key: 'adviceMode', label: 'Advice Mode', type: 'lookup' },
  { key: 'recordDelete', label: 'Del.', type: 'checkbox' },
  { key: 'adviceGenerationPreferential', label: 'Advice Generation Preferential', type: 'radio' },
  { key: 'remarks1', label: 'Remarks 1', type: 'text' },
  { key: 'remarks2', label: 'Remarks 2', type: 'text' },
];

// 'Enter Beneficiary Address Details' popup -> beneficiaryAddress worksheet section.
const BENEFICIARY_ADDRESS_FIELDS: UiField[] = [
  { key: 'mailTo', label: 'Mail To', type: 'dropdown' },
  { key: 'addressLine1', label: 'Address Line 1', type: 'text' },
  { key: 'addressLine2', label: 'Address Line 2', type: 'text' },
  { key: 'addressLine3', label: 'Address Line 3', type: 'text' },
  { key: 'city', label: 'City', type: 'text' },
  { key: 'state', label: 'State', type: 'text' },
  { key: 'country', label: 'Country', type: 'text' },
  { key: 'postalCode', label: 'Postal Code', type: 'text' },
  { key: 'phoneNo', label: 'Phone No.', type: 'text' },
  { key: 'telexNo', label: 'Telex No.', type: 'text' },
  { key: 'faxNo', label: 'Fax No.', type: 'text' },
  { key: 'emailId', label: 'Email ID', type: 'text' },
  { key: 'modeOfDelivery', label: 'Mode of Delivery', type: 'dropdown' },
  { key: 'paymentDetails', label: 'Payment Details', type: 'textarea' },
  { key: 'adviceDetails', label: 'Advice Details', type: 'textarea' },
];

// 'Fee Details' popup -> feeDetails worksheet section. Transaction Type is not
// listed: it is the same field as the top-level transactionType column.
const FEE_DETAIL_FIELDS: UiField[] = [
  { key: 'commissionAccountId', label: 'Commission A/c. ID', type: 'text' },
  { key: 'ccy', label: 'CCY', type: 'text' },
  { key: 'chequeDetails', label: 'Cheque Details', type: 'text', inputIndex: 0 },
  { key: 'chequeDetails2', label: 'Cheque Details', type: 'text', inputIndex: 1 },
  { key: 'chequeDate', label: 'Cheque Date', type: 'date' },
  { key: 'transactionReportCode', label: 'Transaction Report Code', type: 'text' },
];

/**
 * Page object for the Finacle HDDMI (Demand Draft) screens.
 *
 * The methods are label-based so they survive small Finacle HTML id changes.
 * If a field cannot be found by label, the method logs a warning and returns
 * gracefully; assertions live in the spec files.
 */
export class DemandDraftPage {
  readonly page: Page;
  private lastDialogMessages: string[];

  constructor(page: Page, lastDialogMessages?: string[]) {
    this.page = page;
    this.lastDialogMessages = lastDialogMessages || [];
  }

  // ============ Frame Helpers ============
  private getFinwFrame(): Frame {
    const finwFrame = this.page.frame({ name: 'FINW' });
    if (!finwFrame) {
      throw new Error('FINW frame not found!');
    }
    return finwFrame;
  }

  // ============ Row-Based Helpers (Finacle uses heavily nested tables) ============
  private async fillByRowLabel(label: string, value: string, nth = 0) {
    try {
      const finw = this.getFinwFrame();
      const rows = finw.locator('tr, td, th').filter({ hasText: new RegExp(label, 'i') });
      const row = rows.nth(nth);
      if (await row.count().catch(() => 0) === 0) {
        console.log(`Row '${label}' not found`);
        return;
      }
      const input = row.locator('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([disabled]), textarea:not([disabled])').first();
      if (await input.count().catch(() => 0) > 0) {
        await input.scrollIntoViewIfNeeded();
        await input.fill('');
        await input.fill(value);
        await this.page.waitForTimeout(500);
        const valueAfter = await input.inputValue().catch(() => 'n/a');
        console.log(`Row filled '${label}' with '${value}' (value after: '${valueAfter}')`);
      } else {
        console.log(`No enabled input in row '${label}'`);
      }
    } catch (e) {
      console.log(`Could not row fill '${label}': ${e}`);
    }
  }

  private async selectByRowLabel(label: string, value: string, nth = 0) {
    try {
      const finw = this.getFinwFrame();
      const rows = finw.locator('tr, td, th').filter({ hasText: new RegExp(label, 'i') });
      const row = rows.nth(nth);
      if (await row.count().catch(() => 0) === 0) {
        console.log(`Row '${label}' not found`);
        return;
      }
      const select = row.locator('select:not([disabled])').first();
      if (await select.count().catch(() => 0) === 0) {
        console.log(`No enabled select in row '${label}'`);
        return;
      }
      const options = await select.locator('option').allTextContents().catch(() => [] as string[]);
      const normalizeMatch = (s: string) => s.toLowerCase().replace(/[\s\-/]+/g, '');
      const needle = normalizeMatch(value);
      const match = options.find((o) => normalizeMatch(o).includes(needle));
      if (!match) {
        console.log(`No option matching '${value}' in row '${label}'`);
        return;
      }
      const code = match.split('-')[0]?.trim() || match;
      try {
        await select.selectOption({ label: match });
      } catch {
        await select.selectOption(code);
      }
      await this.page.waitForTimeout(1000);
      console.log(`Row selected '${label}' -> '${match}' (code: ${code})`);
    } catch (e) {
      console.log(`Could not row select '${label}': ${e}`);
    }
  }

  // ============ Generic Label-Based Helpers ============
  private async getFieldLocator(label: string, kind: 'input' | 'select', nth = 0, nameHint = ''): Promise<Locator | null> {
    try {
      const finw = this.getFinwFrame();
      const found = await finw.evaluate(
        ({ label, kind, nth, nameHint }) => {
          const normalize = (s: string) =>
            s
              .toLowerCase()
              .replace(/[*.\\/]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          const tokens = normalize(label)
            .split(' ')
            .filter((t) => t.length > 1);
          const labelEls = Array.from(document.querySelectorAll('td, th'));
          const hint = nameHint.toLowerCase().trim();
          let seen = 0;
          for (const td of labelEls) {
            if (td.querySelector('td') || td.querySelector('th')) continue;
            const tdText = normalize((td as HTMLElement).innerText || '');
            if (!tokens.every((tok) => tdText.includes(tok))) continue;
            const row = td.closest('tr') as HTMLTableRowElement | null;
            const cells = row ? Array.from(row.cells) : [];
            const idx = cells.indexOf(td as any);
            const valueCells = idx >= 0 ? cells.slice(idx + 1) : [];
            const roots = valueCells.length > 0 ? [...valueCells, td] : [td];
            const candidates: { el: any; score: number }[] = [];
            for (const root of roots) {
              const selector =
                kind === 'select'
                  ? 'select:not([disabled])'
                  : 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([disabled]), textarea:not([disabled])';
              root.querySelectorAll(selector).forEach((rawEl: any) => {
                const el = rawEl as any;
                const name = (el.name || '').toLowerCase();
                const id = (el.id || '').toLowerCase();
                const attr = `${name} ${id}`;
                const meta = `${(el.getAttribute('title') || '')} ${(el.placeholder || '')} ${(el.getAttribute('aria-label') || '')}`.toLowerCase();
                let score = 1;
                if (hint && (attr.includes(hint) || meta.includes(hint))) score += 100;
                tokens.forEach((tok) => {
                  if (attr.includes(tok) || meta.includes(tok)) score += 10;
                });
                candidates.push({ el: { tag: el.tagName.toLowerCase(), id: el.id, name: el.name }, score });
              });
            }
            if (candidates.length === 0) continue;
            if (seen === nth) {
              candidates.sort((a, b) => b.score - a.score);
              return candidates[0].el;
            }
            seen++;
          }
          return null;
        },
        { label, kind, nth, nameHint }
      );
      if (!found) return null;
      if (found.name) {
        return this.getFinwFrame().locator(`${found.tag}[name="${found.name}"]`).first();
      }
      if (found.id) {
        return this.getFinwFrame().locator(`[id="${found.id}"]`).first();
      }
      return null;
    } catch (e) {
      console.log(`Could not locate field '${label}': ${e}`);
      return null;
    }
  }

  private async fillByLabel(label: string, value: string, nth = 0, nameHint = '') {
    try {
      const input = await this.getFieldLocator(label, 'input', nth, nameHint);
      if (!input) {
        console.log(`No enabled input found for label '${label}'`);
        return;
      }
      await input.scrollIntoViewIfNeeded();
      await input.fill('');
      await input.fill(value);
      await this.page.waitForTimeout(500);
      const valueAfter = await input.inputValue().catch(() => 'n/a');
      console.log(`Filled '${label}' with '${value}' (value after: '${valueAfter}')`);
    } catch (e) {
      console.log(`Could not fill '${label}': ${e}`);
    }
  }

  private async selectByLabel(label: string, value: string, nth = 0, nameHint = '') {
    try {
      const select = await this.getFieldLocator(label, 'select', nth, nameHint);
      if (!select) {
        console.log(`Select label '${label}' not found — skipping`);
        return;
      }
      const optionLocator = select.locator('option');
      const optionCount = await optionLocator.count().catch(() => 0);
      let matchedValue = '';
      let found = false;
      const needle = value.toLowerCase();
      for (let i = 0; i < optionCount; i++) {
        const opt = optionLocator.nth(i);
        const rawText = (await opt.textContent().catch(() => ''))?.trim() ?? '';
        const rawValue = (await opt.getAttribute('value').catch(() => ''))?.trim() ?? '';
        const normalizedText = rawText.toLowerCase().replace(/\s+/g, ' ').trim();
        const optValue = rawValue.toLowerCase();
        if (optValue === needle || normalizedText.includes(needle)) {
          matchedValue = rawValue;
          found = true;
          break;
        }
      }
      if (!found) {
        const options = await optionLocator.allTextContents().catch(() => [] as string[]);
        const values = await optionLocator.evaluateAll((els: any[]) => els.map((e: any) => e.getAttribute('value') || '')).catch(() => [] as string[]);
        console.log(`No option matching '${value}' found for '${label}'. Options: ${JSON.stringify(options.map((t, i) => ({ text: t, value: values[i] })))}`);
        return;
      }
      await select.selectOption({ value: matchedValue });
      await this.page.waitForTimeout(1000);
      console.log(`Selected '${value}' for '${label}' (option value: ${matchedValue})`);
    } catch (e) {
      console.log(`Could not select '${value}' for '${label}': ${e}`);
    }
  }

  private async clickButtonByValue(value: string) {
    try {
      const finwFrame = this.getFinwFrame();
      const selector =
        `input[type="button"][value="${value}"], ` +
        `input[type="submit"][value="${value}"], ` +
        `input[type="button"][value*="${value}"], ` +
        `button:has-text("${value}")`;
      const btn = finwFrame.locator(selector).first();
      if (await btn.count().catch(() => 0) > 0) {
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        await this.page.waitForTimeout(2000);
        console.log(`Clicked button: ${value}`);
      } else {
        console.log(`Button '${value}' not found`);
      }
    } catch (e) {
      console.log(`Could not click button '${value}': ${e}`);
    }
  }

  private async clickButtonById(id: string) {
    try {
      const finwFrame = this.getFinwFrame();
      const btn = finwFrame.locator(`#${id}`).first();
      if (await btn.count().catch(() => 0) > 0) {
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        await this.page.waitForTimeout(2000);
        console.log(`Clicked #${id} button`);
      } else {
        console.log(`Button #${id} not found`);
      }
    } catch (e) {
      console.log(`Could not click #${id}: ${e}`);
    }
  }

  // ============ Header / Function ============
  async selectFunction(value: string) {
    try {
      const finw = this.getFinwFrame();
      const selects = finw.locator('select');
      const count = await selects.count();
      for (let i = 0; i < count; i++) {
        const sel = selects.nth(i);
        const options = await sel.locator('option').allTextContents().catch(() => [] as string[]);
        const match = options.find((o) => o.toLowerCase().includes(value.toLowerCase()));
        if (match) {
          const code = match.split('-')[0]?.trim() || match;
          try {
            await sel.selectOption(code);
          } catch {
            await sel.selectOption({ label: match });
          }
          await this.page.waitForTimeout(1000);
          console.log(`Selected function: ${match}`);
          await captureEvidence(this.page, `Function selected: ${match}`, { function: match });
          return;
        }
      }
      console.log(`Function dropdown matching '${value}' not found`);
    } catch (e) {
      console.log(`Could not select function '${value}': ${e}`);
    }
  }

  // ============ Issuance Details ============
  async enterIssueDate(date: string) {
    await this.fillByLabel('Issue date', date);
    await this.fillByLabel('Issue Date', date);
  }

  async enterValueDate(date: string) {
    await this.fillByLabel('Value date', date);
    await this.fillByLabel('Value Date', date);
  }

  /**
   * Selects the Demand Draft account through the CCY lookup popup.
   * Clicks the lookup icon next to Demand Draft a/c id, fills CCY in the popup,
   * clicks Submit, then selects the requested account from the list.
   */
  async selectDemandDraftAccountByCurrency(currency: string, accountId: string) {
    const finw = this.getFinwFrame();

    // 1) Click the lookup icon next to the Demand Draft a/c id input.
    const popupPromise = this.page.waitForEvent('popup', { timeout: 15000 }).catch(() => null);
    const opened = await finw.evaluate(() => {
      const input = document.querySelector('input[name="ddmi.ddAcctId"], input#ddAcctId') as HTMLInputElement | null;
      if (!input) return false;
      const cell = input.closest('td, th');
      if (!cell) return false;
      const row = cell.closest('tr');
      if (!row) return false;
      // Click the lookup icon next to the DD a/c id input (search_icon / explode / list anchors).
      const icon = row.querySelector('img[src*="search_icon" i], img[alt*="search" i], img[src*="explode" i], img[alt*="explode" i], a[href*="Xplode" i], a[href*="explode" i], a[href*="search_accountId" i], a[onclick*="Xplode" i], a[onclick*="explode" i]') as HTMLElement | null;
      if (icon) { icon.click(); return true; }
      return false;
    });

    const popup = await popupPromise;
    if (!opened || !popup) {
      console.log('Demand Draft lookup popup did not open');
      return;
    }
    let targetFrame: any = popup.mainFrame();
    try {
      await targetFrame.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    } catch {}
    await this.page.waitForTimeout(2000);
    for (const f of popup.frames()) {
      const hasInput = await f.evaluate(() => document.querySelectorAll('input, select, textarea').length > 0).catch(() => false);
      if (hasInput) { targetFrame = f; break; }
    }
    console.log(`Demand Draft lookup using frame: ${targetFrame.url().substring(targetFrame.url().lastIndexOf('/') + 1).substring(0, 80)}`);

    // 2) Fill the CCY field in the popup.
    const ccyResult = await targetFrame.evaluate((ccy: string) => {
      let input = document.querySelector('input[name="AcctCurrency"], input#AcctCurrency') as HTMLInputElement | HTMLSelectElement | null;
      if (!input) input = document.querySelector('input[name="consCrncy"], input#consCrncy, input[name="CCY" i], input#CCY, input[name="ccy" i], input#ccy, input[name*="ccy" i], input[id*="ccy" i], select[name="CCY" i], select#CCY, select[name="ccy" i], select#ccy, select[name*="ccy" i], select[id*="ccy" i]') as HTMLInputElement | HTMLSelectElement | null;
      if (input) {
        if (input.tagName === 'SELECT') {
          (input as HTMLSelectElement).value = ccy;
        } else {
          input.value = ccy;
          input.focus();
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.blur();
          input.dispatchEvent(new Event('blur', { bubbles: true }));
        }
        return { found: true, tag: input.tagName, name: input.getAttribute('name'), id: input.id };
      }
      const allFields = Array.from(document.querySelectorAll('input, select')).map((el: any) => ({ tag: el.tagName, name: el.getAttribute('name') || '', id: el.id || '', placeholder: el.getAttribute('placeholder') || '', text: el.parentElement?.innerText?.substring(0, 60) || '' }));
      return { found: false, fields: allFields };
    }, currency);
    if (!ccyResult.found) {
      console.log('CCY field not found in Demand Draft lookup popup. Fields:', JSON.stringify(ccyResult.fields));
    } else {
      console.log(`Filled CCY with ${currency} (${ccyResult.tag} name=${ccyResult.name} id=${ccyResult.id})`);
    }

    // 3) Click the Submit/Go button in the popup.
    await targetFrame.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('input[type="submit"], input[type="button"], button, a[href^="javascript"]'));
      const btn = buttons.find((el: any) => {
        const text = (el.getAttribute('value') || el.textContent || '').toLowerCase();
        return /submit|go|search|ok/i.test(text);
      }) as HTMLElement | undefined;
      if (btn) btn.click();
    });
    await this.page.waitForTimeout(3000);
    await targetFrame.waitForURL(/search_accountId\.jsp/, { timeout: 15000 }).catch(() => {});
    await targetFrame.waitForFunction(() => document.body.innerText.includes('A/c. ID') || document.querySelectorAll('tr, li, tbody, table').length > 0, { timeout: 15000 }).catch(() => {});

    // Re-discover the results frame in case it navigated and was detached.
    for (const f of popup.frames()) {
      if (f.url().includes('search_accountId') && !f.url().includes('criteria')) { targetFrame = f; break; }
    }
    console.log(`DD lookup results frame: ${targetFrame.url().substring(targetFrame.url().lastIndexOf('/') + 1).substring(0, 80)}`);
    await targetFrame.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await this.page.waitForTimeout(3000);

    // Find the actual sub-frame that contains the account number in the list.
    let listFrame: any = null;
    for (const f of popup.frames()) {
      const hasAcct = await f.evaluate((acct: string) => document.body.innerText.includes(acct), accountId).catch(() => false);
      if (hasAcct) { listFrame = f; break; }
    }
    if (!listFrame) listFrame = targetFrame;
    targetFrame = listFrame;
    console.log(`DD lookup list frame: ${targetFrame.url().substring(targetFrame.url().lastIndexOf('/') + 1).substring(0, 80)}`);
    await targetFrame.waitForFunction((acct: string) => document.body.innerText.includes(acct), accountId, { timeout: 15000 }).catch(() => {});

    // 4) Select the requested account from the list.
    const selected = await targetFrame.evaluate((acctId: string) => {
      const rows = Array.from(document.querySelectorAll('tr, li'));
      for (const row of rows) {
        if ((row as HTMLElement).innerText.includes(acctId)) {
          const radio = row.querySelector('input[type="radio"]') as HTMLInputElement | null;
          const link = row.querySelector('a[href*="javascript"], a') as HTMLElement | null;
          if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); return true; }
          if (link) { link.click(); return true; }
          (row as HTMLElement).click();
          return true;
        }
      }
      return false;
    }, accountId);
    if (selected) {
      console.log(`Selected account ${accountId} from Demand Draft lookup list`);
    } else {
      console.log(`Account ${accountId} not found in Demand Draft lookup list`);
    }

    await this.page.waitForTimeout(2000);
    if (!popup.isClosed()) {
      await popup.close().catch(() => {});
    }
  }

  async selectTransactionType(type: string) {
    const finw = this.getFinwFrame();
    const lower = type.toLowerCase();
    let selectedValue = 'TCI';
    if (lower.includes('cash')) selectedValue = 'C';
    else if (lower.includes('bank') || lower.includes('bank induced')) selectedValue = 'TBI';
    else if (lower.includes('customer') || lower.includes('customer induced')) selectedValue = 'TCI';

    const radio = finw.locator(`input[type="radio"][name="ddmi.purType"][value="${selectedValue}"]`).first();
    if (await radio.count().catch(() => 0) > 0) {
      await radio.click({ force: true }).catch(() => {});
      await finw.evaluate((val: string) => {
        const el = document.querySelector(`input[type="radio"][name="ddmi.purType"][value="${val}"]`) as HTMLInputElement | null;
        if (el) {
          el.checked = true;
          el.dispatchEvent(new Event('click', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, selectedValue).catch(() => {});
      await this.page.waitForTimeout(1000);
      console.log(`Selected Transaction Type value ${selectedValue}: ${type}`);
    } else {
      // Cancellation/post screens expose Transaction Type as a dropdown with simple C / T option values
      const dropdownValue = lower.includes('cash') ? 'C' : 'T';
      const txnTypeSelect =
        (await this.getFieldLocator('Transaction type', 'select')) ??
        (await this.getFieldLocator('Transaction Type', 'select'));
      if (txnTypeSelect) {
        await txnTypeSelect.selectOption({ value: dropdownValue }).catch(async () => {
          await txnTypeSelect.selectOption({ label: dropdownValue === 'C' ? 'C - Cash' : 'T - Transfer' }).catch(() => {});
        });
        await this.page.waitForTimeout(1000);
        console.log(`Selected Transaction Type dropdown value ${dropdownValue}: ${type}`);
      } else {
        await this.selectByRowLabel('Transaction type', type);
        await this.selectByRowLabel('Transaction Type', type);
        await this.selectByLabel('Transaction type', type);
        await this.selectByLabel('Transaction Type', type);
      }
    }
  }

  async selectPurchaserAccountType(type: string) {
    await this.selectByRowLabel('Purchaser A/c. ID', type, 0);
  }

  async enterPurchaserAccountId(accountId: string, _type?: string) {
    const finw = this.getFinwFrame();
    await finw.evaluate((acctId) => {
      const input = document.querySelector('input[name="ddmi.purAcctId"], input#purAcctId') as HTMLInputElement | null;
      if (input) {
        input.value = acctId;
        input.focus();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.blur();
        input.dispatchEvent(new Event('blur', { bubbles: true }));
      }
    }, accountId);
    await this.page.waitForTimeout(1000);
    console.log(`Set Purchaser A/c. ID to '${accountId}'`);
  }

  async clickPurchaserGo() {
    const clicked = await this.getFinwFrame().evaluate((label) => {
      const normalize = (s?: string) => (s || '').toLowerCase().replace(/&nbsp;/g, ' ').replace(/setmandatory\([^)]+\)/g, '').replace(/\*/g, '').trim();
      const labelNorm = normalize(label);
      const iconHint = 'search_icon';
      const allCells = Array.from(document.querySelectorAll('td, th'));
      let labelCell: Element | null = null;
      for (const cell of allCells) {
        if (cell.querySelector('input, select, textarea')) continue;
        const cellText = normalize(cell.textContent || '');
        if (cellText === labelNorm || (cellText.length <= labelNorm.length + 5 && cellText.includes(labelNorm))) {
          labelCell = cell;
          break;
        }
      }
      if (!labelCell) return false;
      const cells: Element[] = [];
      let next: Element | null = labelCell;
      while (next && cells.length < 6) { cells.push(next); next = next.nextElementSibling; }
      const valueCell = cells[1] || null;
      if (valueCell) {
        const input = valueCell.querySelector('input[type="text"], input') as HTMLInputElement | null;
        if (input) {
          input.dispatchEvent(new Event('change', { bubbles: true }));
          input.dispatchEvent(new Event('blur', { bubbles: true }));
          const onchange = (input as any).onchange;
          if (typeof onchange === 'function') onchange.call(input);
          const onblur = (input as any).onblur;
          if (typeof onblur === 'function') onblur.call(input);
        }
      }
      for (const cell of cells) {
        const clickables = Array.from(cell.querySelectorAll('img, input[type=\"image\"], a[href^=\"javascript\"], button, input[type=\"button\"]'));
        for (const el of clickables) {
          const src = ((el as HTMLImageElement | HTMLInputElement).src || '').toLowerCase();
          const alt = ((el as HTMLImageElement).alt || '').toLowerCase();
          const title = (el.getAttribute('title') || '').toLowerCase();
          const value = ((el as HTMLInputElement).value || '').toLowerCase();
          const onclick = (el.getAttribute('onclick') || '').toLowerCase();
          const cls = (el.className || '').toLowerCase();
          if (/line|help|calendar|date|picker|close|reset|clear|logout|signature/i.test(src + alt + title + cls + onclick)) continue;
          if (src.includes(iconHint) || alt.includes(iconHint) || title.includes(iconHint)) {
            (el as HTMLElement).click();
            return true;
          }
        }
      }
      return false;
    }, 'Purchaser A/c. ID');
    if (clicked) {
      console.log('Clicked Purchaser A/c. ID Go/search icon via DOM');
    } else {
      console.log('No Purchaser A/c. ID Go/search icon found, clicking bottom Go');
      const finw = this.getFinwFrame();
      const bottomGo = finw.locator('input[type="button"][value="Go"], input[type="submit"][value="Go"], button:has-text("Go")').last();
      if (await bottomGo.count().catch(() => 0) > 0) await bottomGo.click();
    }
    await this.page.waitForTimeout(3000);
  }

  async enterDemandDraftAmount(amount: string) {
    await this.fillByRowLabel('Demand Draft Amt', amount, 0);
    await this.fillByLabel('Demand draft amt', amount);
    await this.fillByLabel('Demand Draft Amount', amount);
    await this.fillByLabel('DD amount', amount);
  }

  async enterPayee(name: string) {
    await this.fillByRowLabel('Payee', name, 0);
    await this.fillByLabel('Payee', name);
  }

  // ============ Excel-Driven Sections ============

  /**
   * Reads the current value of the input next to a field label inside a scope
   * (FINW frame or a popup page/frame). Returns '' when not found.
   */
  private async getFieldValueInScope(scope: Page | Frame, label: string, nth = 0): Promise<string> {
    try {
      return await scope.evaluate(({ label, nth }) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[\s\-/.]+/g, '');
        const want = norm(label);
        const cells = Array.from(document.querySelectorAll('td, th, label, span'));
        const matches: HTMLInputElement[] = [];
        for (const td of cells) {
          const t = norm((td as HTMLElement).innerText || '');
          if (t !== want && !t.startsWith(want)) continue;
          const row = td.closest('tr');
          const containers = [td.nextElementSibling, row].filter(Boolean) as Element[];
          for (const c of containers) {
            matches.push(
              ...(Array.from(
                c.querySelectorAll(
                  'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]), textarea'
                )
              ) as HTMLInputElement[])
            );
          }
        }
        const el = matches[nth];
        return el ? el.value || '' : '';
      }, { label, nth });
    } catch {
      return '';
    }
  }

  /**
   * Fills the control next to a field label inside a scope. Works for text
   * inputs, textareas, selects and checkboxes. Logs instead of throwing.
   */
  private async fillByLabelInScope(
    scope: Page | Frame,
    label: string,
    value: string,
    kind: 'input' | 'select' | 'textarea' | 'checkbox' = 'input',
    nth = 0,
    anchorLabel = ''
  ): Promise<void> {
    try {
      const result = await scope.evaluate(({ label, value, kind, nth, anchorLabel }) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[\s\-/.]+/g, '');
        const want = norm(label);
        const cells = Array.from(document.querySelectorAll('td, th, label, span'));
        // When an anchor section header is given, only label cells positioned
        // after it in the DOM are considered (e.g. 'Fee Details' vs the
        // identically named 'Purchase Details' fields earlier on the screen).
        const anchors = anchorLabel
          ? cells.filter((td) => {
              const t = norm((td as HTMLElement).innerText || '');
              return t === norm(anchorLabel) || t.startsWith(norm(anchorLabel));
            })
          : [];
        const afterAnchor = (el: Element) =>
          anchors.length === 0 ||
          anchors.some((a) => (a.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
        const matches: Element[] = [];
        const sel =
          kind === 'select'
            ? 'select:not([disabled])'
            : kind === 'textarea'
            ? 'textarea:not([disabled])'
            : kind === 'checkbox'
            ? 'input[type="checkbox"]:not([disabled])'
            : 'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([disabled]), textarea:not([disabled])';
        for (const td of cells) {
          const t = norm((td as HTMLElement).innerText || '');
          if (t !== want && !t.startsWith(want)) continue;
          if (!afterAnchor(td)) continue;
          const row = td.closest('tr');
          const containers = [td.nextElementSibling, row].filter(Boolean) as Element[];
          for (const c of containers) {
            matches.push(...Array.from(c.querySelectorAll(sel)));
          }
        }
        const el = matches[nth] as any;
        if (!el) return 'not-found';
        if (el.readOnly) return 'readonly';
        if (kind === 'select') {
          const v = norm(value);
          const opt = Array.from(el.options || []).find(
            (o: any) => norm(o.textContent).includes(v) || norm(o.value).includes(v)
          ) as any;
          if (!opt) {
            return 'no-option:' + Array.from(el.options || []).map((o: any) => o.textContent).join('|');
          }
          el.value = opt.value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return `selected:${opt.textContent}`;
        }
        if (kind === 'checkbox') {
          const wantChecked = /^(y|yes|true|1|checked)$/i.test(value);
          el.checked = wantChecked;
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return `checked:${wantChecked}`;
        }
        el.value = '';
        el.value = value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return 'filled';
      }, { label, value, kind, nth, anchorLabel });
      console.log(`fill '${label}' (${kind}) -> ${result}`);
    } catch (e) {
      console.log(`Could not fill '${label}' in scope: ${e}`);
    }
  }

  /**
   * Clicks the radio option whose adjacent text matches `value`, preferring
   * radios in the same row as the group label.
   */
  private async selectRadioInScope(scope: Page | Frame, groupLabel: string, value: string, anchorLabel = ''): Promise<void> {
    try {
      const result = await scope.evaluate(({ groupLabel, value, anchorLabel }) => {
        const norm = (s: string) => (s || '').toLowerCase().replace(/[\s\-/.]+/g, '');
        const want = norm(value);
        const allCells = Array.from(document.querySelectorAll('td, th, label, span'));
        const anchors = anchorLabel
          ? allCells.filter((td) => {
              const t = norm((td as HTMLElement).innerText || '');
              return t === norm(anchorLabel) || t.startsWith(norm(anchorLabel));
            })
          : [];
        const afterAnchor = (el: Element) =>
          anchors.length === 0 ||
          anchors.some((a) => (a.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
        const radios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
        const matching = radios.filter((r) => {
          const cell = r.closest('td, th') as Element | null;
          const sib =
            ((r.nextSibling && r.nextSibling.textContent) || '') +
            ' ' +
            ((r.previousSibling && r.previousSibling.textContent) || '');
          const parent = r.parentElement as HTMLElement | null;
          const parentHasOtherRadios = parent ? parent.querySelectorAll('input[type="radio"]').length > 1 : false;
          const cellTxt = cell ? ((cell.nextElementSibling && (cell.nextElementSibling as HTMLElement).innerText) || '') : '';
          const txt = norm(sib + ' ' + cellTxt + ' ' + (parentHasOtherRadios ? '' : parent ? parent.innerText : ''));
          return txt.includes(want);
        });
        let target: HTMLInputElement | undefined;
        const labelCell = Array.from(document.querySelectorAll('td, th, label')).find(
          (td) =>
            norm((td as HTMLElement).innerText || '').includes(norm(groupLabel)) &&
            !td.querySelector('input, select, textarea') &&
            afterAnchor(td)
        );
        if (labelCell) {
          const row = labelCell.closest('tr');
          if (row) target = matching.find((r) => row.contains(r));
        }
        if (!target) target = matching.find((r) => afterAnchor(r));
        if (!target) target = matching[0];
        if (!target) return 'no-match';
        target.click();
        return 'clicked';
      }, { groupLabel, value, anchorLabel });
      console.log(`radio '${groupLabel}' -> ${result}`);
    } catch (e) {
      console.log(`Could not select radio '${groupLabel}': ${e}`);
    }
  }

  /** Clicks a link/button inside the FINW frame whose text matches the regex. */
  private async clickSubScreenLink(textRx: RegExp) {
    const finw = this.getFinwFrame();
    const clicked = await finw.evaluate((src) => {
      const rx = new RegExp(src, 'i');
      const textOf = (el: Element) => (((el as any).value || (el as HTMLElement).innerText || '') as string).trim();
      // Prefer real anchors/buttons — clicking a wrapping td/span does nothing.
      for (const el of Array.from(document.querySelectorAll('a, input[type="button"], input[type="submit"], button'))) {
        if (rx.test(textOf(el))) {
          (el as HTMLElement).click();
          return 'link';
        }
      }
      for (const el of Array.from(document.querySelectorAll('span, td'))) {
        if (rx.test(textOf(el))) {
          const nested = el.querySelector('a, input[type="button"], input[type="submit"], button');
          if (nested) {
            (nested as HTMLElement).click();
            return 'nested';
          }
          (el as HTMLElement).click();
          return 'cell';
        }
      }
      return 'not-found';
    }, textRx.source);
    console.log(`Sub-screen link ${textRx} click -> ${clicked}`);
    await this.page.waitForTimeout(1000);
  }

  /**
   * Opens a sub-screen (link or button). Returns the scope to fill in plus
   * whether the sub-screen actually opened: the popup's input-bearing frame
   * when a new window opens, or the frame hosting the sub-screen title when
   * it renders in-page. When nothing opens, returns the FINW frame with
   * opened=false so callers can skip fills instead of writing into the main
   * form or clicking its buttons.
   */
  private async openSubScreen(
    open: () => Promise<void>,
    titleRx: RegExp
  ): Promise<{ scope: Page | Frame; opened: boolean }> {
    const popupPromise = this.page.waitForEvent('popup', { timeout: 8000 }).catch(() => null);
    await open();
    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      await popup.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
      for (const f of popup.frames()) {
        const n = await f.evaluate(() => document.querySelectorAll('input,select,textarea').length).catch(() => 0);
        if (n > 0) return { scope: f, opened: true };
      }
      return { scope: popup, opened: true };
    }
    await this.page.waitForTimeout(1500);
    for (const f of this.page.frames()) {
      const found = await f
        .evaluate((src: string) => {
          const rx = new RegExp(src, 'i');
          const hasTitle = Array.from(document.querySelectorAll('td, th, span, h1, h2, h3, h4, h5, h6')).some((e) =>
            rx.test(((e as HTMLElement).innerText || '').trim())
          );
          return hasTitle && document.querySelectorAll('input,select,textarea').length > 0;
        }, titleRx.source)
        .catch(() => false);
      if (found) return { scope: f, opened: true };
    }
    return { scope: this.getFinwFrame(), opened: false };
  }

  /** Clicks OK/Accept/Submit inside a sub-screen scope to confirm it. */
  private async clickOkInScope(scope: Page | Frame) {
    await scope.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, a'));
      const ok = btns.find((b) => /^\s*(ok|accept|submit|close|go)\s*$/i.test(((b as any).value || (b as HTMLElement).innerText || '').trim()));
      if (ok) (ok as HTMLElement).click();
    });
    await this.page.waitForTimeout(1500);
    console.log('Clicked OK/Accept on sub-screen');
  }

  /**
   * Fills the remaining issuance fields (Drawn On, Print Sol ID, Advice Mode,
   * Del. checkbox, Advice Generation Preferential, Remarks) from worksheet data.
   */
  async fillIssuanceDetails(data: any = {}) {
    const finw = this.getFinwFrame();
    await captureEvidence(this.page, 'Demand draft issuance details - before');
    for (const field of DD_DETAIL_FIELDS) {
      const value = String(data?.[field.key] ?? '').trim();
      if (!value) continue;
      if (field.skipIfFilled) {
        const current = await this.getFieldValueInScope(finw, field.label, field.inputIndex ?? 0);
        if (current) {
          console.log(`Skipping '${field.label}'[${field.inputIndex ?? 0}] — already '${current}'`);
          continue;
        }
      }
      switch (field.type) {
        case 'dropdown':
          await this.fillByLabelInScope(finw, field.label, value, 'select', field.inputIndex ?? 0);
          break;
        case 'radio':
          await this.selectRadioInScope(finw, field.label, value);
          break;
        case 'checkbox':
          await this.fillByLabelInScope(finw, field.label, value, 'checkbox', field.inputIndex ?? 0);
          break;
        case 'readonly':
        case 'link':
          break;
        default:
          await this.fillByLabelInScope(
            finw,
            field.label,
            value,
            field.type === 'textarea' ? 'textarea' : 'input',
            field.inputIndex ?? 0
          );
      }
    }
    await captureEvidence(this.page, 'Demand draft issuance details filled', {});
  }

  /**
   * Opens 'Enter Beneficiary Address Details', fills the Address Details
   * sub-screen from the beneficiaryAddress worksheet section, then confirms.
   */
  async fillBeneficiaryAddressDetails(sectionData: any = {}) {
    const hasData = BENEFICIARY_ADDRESS_FIELDS.some((f) => String(sectionData?.[f.key] ?? '').trim() !== '');
    if (!hasData) {
      console.log('No beneficiaryAddress data provided — skipping Address Details sub-screen');
      return;
    }
    const { scope, opened } = await this.openSubScreen(async () => {
      const finw = this.getFinwFrame();
      // <a id="addressDetails" href="Javascript:showAddressDetails()">Enter Beneficiary Address Details</a>
      const link = finw.locator('#addressDetails').first();
      if ((await link.count().catch(() => 0)) > 0) {
        await link.click().catch(() => {});
      } else {
        await this.clickSubScreenLink(/beneficiary address details/i);
      }
    }, /^address\s*details$/i);
    if (!opened) {
      console.log('Beneficiary address sub-screen did not open — skipping its fields');
      return;
    }
    // Screenshot the sub-screen itself when it opened as a separate window.
    const evidenceTarget = typeof (scope as Page).screenshot === 'function' ? (scope as Page) : this.page;
    await captureEvidence(evidenceTarget, 'Beneficiary address details - before');
    for (const field of BENEFICIARY_ADDRESS_FIELDS) {
      const value = String(sectionData?.[field.key] ?? '').trim();
      if (!value) continue;
      const kind = field.type === 'dropdown' ? 'select' : field.type === 'textarea' ? 'textarea' : 'input';
      await this.fillByLabelInScope(scope, field.label, value, kind, field.inputIndex ?? 0);
    }
    await captureEvidence(evidenceTarget, 'Beneficiary address details filled', {});
    await this.clickOkInScope(scope);
  }

  /**
   * Opens 'Fee Details', sets the Transaction Type radio and fills the
   * feeDetails worksheet section, then confirms.
   */
  /**
   * Fills the inline 'Fee Details' section of the HDDMI screen from the
   * feeDetails worksheet section. Fee Details renders on the main screen (not
   * a popup) and repeats field names from 'Purchase Details', so fills are
   * anchored to elements after the 'Fee Details' header.
   */
  async fillFeeDetails(sectionData: any = {}, transactionType = '') {
    const hasData =
      FEE_DETAIL_FIELDS.some((f) => String(sectionData?.[f.key] ?? '').trim() !== '') || !!transactionType;
    if (!hasData) {
      console.log('No feeDetails data provided — skipping Fee Details section');
      return;
    }
    const finw = this.getFinwFrame();
    await captureEvidence(this.page, 'Fee details - before');
    const anchor = 'Fee Details';
    if (transactionType) {
      await this.selectRadioInScope(finw, 'Transaction Type', transactionType, anchor);
    }
    for (const field of FEE_DETAIL_FIELDS) {
      const value = String(sectionData?.[field.key] ?? '').trim();
      if (!value) continue;
      await this.fillByLabelInScope(finw, field.label, value, 'input', field.inputIndex ?? 0, anchor);
    }
    await captureEvidence(this.page, 'Fee details filled', {});
  }

  /**
   * Opens 'Denomination Details' on the HDDMI screen (required for Cash
   * transaction type before Submit), fills 'No. of Notes/Coins' per
   * denomination row from worksheet entries, then confirms with OK.
   * Returns the totals read from the Capture Denominations screen.
   */
  async fillDenominationDetails(entries: { value: string; quantity: string }[] = []) {
    if (!entries.length) {
      console.log('No denomination entries provided — skipping Denomination Details');
      return null;
    }
    const { scope, opened } = await this.openSubScreen(
      async () => { await this.clickSubScreenLink(/denomination\s*details/i); },
      /capture\s*denominations?|denomination/i
    );
    if (!opened) {
      console.log('Denomination Details sub-screen did not open — skipping');
      return null;
    }
    const evidenceTarget = typeof (scope as Page).screenshot === 'function' ? (scope as Page) : this.page;
    await captureEvidence(evidenceTarget, 'Capture Denominations - before');

    for (const entry of entries) {
      const result = await scope.evaluate((args: any) => {
        const { targetDenomination, targetQuantity } = args;
        const norm = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
        const getNum = (s: string): number | null => {
          const m = String(s).replace(/,/g, '').match(/(\d+\.?\d*|\.\d+)/);
          return m ? parseFloat(m[1]) : null;
        };
        const getCellText = (cell: HTMLElement): string => {
          const input = cell.querySelector('input, select') as HTMLInputElement | HTMLSelectElement | null;
          if (input && (input.value || '') !== '') return input.value;
          return cell.innerText || '';
        };
        const isQtyHeader = (text: string): boolean => {
          const n = norm(text);
          if (n.includes('returned') || n.includes('strap') || n.includes('bundle') || n.includes('value')) return false;
          return n.includes('notes') || n.includes('coins') || n.includes('qty') || n.includes('quantity') || n.includes('noof');
        };

        const tables = Array.from(document.querySelectorAll('table')) as HTMLTableElement[];
        let targetTable: HTMLTableElement | null = null;
        let headerRow: HTMLTableRowElement | null = null;
        let denomIdx = -1;
        let qtyIdx = -1;
        for (const table of tables) {
          const rows = Array.from(table.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr')) as HTMLTableRowElement[];
          for (const row of rows) {
            const cells = Array.from(row.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH') as HTMLElement[];
            if (!cells.length) continue;
            const headers = cells.map((c) => c.innerText || '');
            const dIdx = headers.findIndex((h) => norm(h).includes('denomination'));
            if (dIdx === -1) continue;
            const qIdx = headers.findIndex((h, i) => i !== dIdx && isQtyHeader(h));
            if (qIdx !== -1) { targetTable = table; headerRow = row; denomIdx = dIdx; qtyIdx = qIdx; break; }
          }
          if (targetTable) break;
        }
        if (!targetTable || !headerRow) return { filled: false, reason: 'denomination table not found' };

        const targetNum = parseFloat(targetDenomination);
        const rows = Array.from(targetTable.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr')) as HTMLTableRowElement[];
        for (const row of rows) {
          if (row === headerRow) continue;
          const cells = Array.from(row.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH') as HTMLElement[];
          if (cells.length <= denomIdx || cells.length <= qtyIdx) continue;
          const cellNum = getNum(getCellText(cells[denomIdx]));
          if (cellNum === null || Math.abs(cellNum - targetNum) >= 1e-6) continue;
          const qtyInput = Array.from(cells[qtyIdx].querySelectorAll('input:not([disabled])'))
            .find((el: any) => el.offsetParent !== null && el.type !== 'hidden') as HTMLInputElement | undefined;
          if (!qtyInput) return { filled: false, reason: 'quantity input not found', denomination: targetDenomination };
          qtyInput.focus();
          qtyInput.value = '';
          qtyInput.dispatchEvent(new Event('focus', { bubbles: true }));
          qtyInput.value = String(targetQuantity);
          qtyInput.dispatchEvent(new InputEvent('input', { bubbles: true }));
          qtyInput.dispatchEvent(new Event('change', { bubbles: true }));
          qtyInput.blur();
          qtyInput.dispatchEvent(new Event('blur', { bubbles: true }));
          return { filled: true, denomination: getCellText(cells[denomIdx]).trim(), quantity: String(targetQuantity) };
        }
        return { filled: false, reason: `denomination row ${targetDenomination} not found` };
      }, { targetDenomination: entry.value, targetQuantity: entry.quantity });
      console.log(`Denomination ${entry.value} x ${entry.quantity} -> ${JSON.stringify(result)}`);
      if (!result.filled) throw new Error(`Could not fill denomination ${entry.value}: ${result.reason}`);
    }

    const totals = await scope.evaluate(() => {
      const grab = (label: string): string => {
        // Match a single label cell exactly so we don't pick up a button like 'Add'.
        const rx = new RegExp('^\\s*' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:?\\.?\\s*$', 'i');
        for (const td of Array.from(document.querySelectorAll('td, th'))) {
          const el = td as HTMLElement;
          if (!rx.test((el.innerText || '').trim())) continue;
          const row = el.closest('tr');
          const inp = row?.querySelector(
            'input:not([type="button"]):not([type="submit"]):not([type="radio"]):not([type="checkbox"]):not([type="hidden"])'
          ) as HTMLInputElement | null;
          if (inp && inp.value) return inp.value.trim();
          const m = (row?.innerText || '').replace(/,/g, '').match(/\d+\.?\d*/g);
          if (m) return m[m.length - 1];
        }
        return '';
      };
      return {
        transactionAmt: grab('Transaction Amt'),
        cashReceived: grab('Total Cash Received'),
        netAmt: grab('Net Amt'),
      };
    });
    console.log(`Denomination totals: ${JSON.stringify(totals)}`);
    await captureEvidence(evidenceTarget, 'Capture Denominations - after', totals as any);
    await this.clickOkInScope(scope);
    return totals;
  }

  // ============ Action Buttons ============

  private async acceptExceptionPopup(timeout = 10000): Promise<void> {
    const start = Date.now();
    const clicked = new Set<Page>();
    while (Date.now() - start < timeout) {
      for (const popup of this.page.context().pages()) {
        if (popup.url().includes('excp_popup_screen') && !popup.isClosed() && !clicked.has(popup)) {
          try {
            await popup.waitForLoadState('domcontentloaded', { timeout: 3000 }).catch(() => {});
            const accept = popup.locator('input#accept, input[type="button"][value="Accept" i], input[type="submit"][value="Accept" i], button:has-text("Accept")').first();
            if ((await accept.count().catch(() => 0)) > 0) {
              await accept.click().catch(() => {});
              clicked.add(popup);
              console.log('Accepted exception popup');
              await popup.waitForEvent('close', { timeout: 15000 }).catch(() => {});
            }
          } catch {}
        }
      }
      await this.page.waitForTimeout(500);
    }
    if (clicked.size > 0) {
      await this.page.waitForTimeout(2000);
    }
  }

  async clickFeeDetails() {
    await this.clickButtonByValue('Fee details');
    await this.clickButtonByValue('Fee Details');
    await this.clickButtonById('feeDetails');
  }

  /**
   * Opens the 'Fee details' sub-screen (popup window or in-page), captures it
   * for evidence, then confirms with OK. Used on Post/Modify screens where Fee
   * Details only needs review, not editing.
   */
  /**
   * Clicks the 'Fee Details' button, captures the fee screen ('Fee for Demand
   * Draft Issue' — popup window or in-page), then confirms it. The sub-screen
   * confirms with 'Accept'; 'Ok' is attempted as a fallback for screens that
   * use it.
   */
  async viewFeeDetails(stepName = 'Fee details') {
    const popupPromise = this.page.waitForEvent('popup', { timeout: 8000 }).catch(() => null);
    await this.clickFeeDetails();
    const popup = await popupPromise;
    if (popup) {
      await popup.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => {});
      await this.page.waitForTimeout(1500);
      await captureEvidence(popup, `${stepName} - record loaded`);
      await this.clickOkInScope(popup);
      return;
    }
    await this.page.waitForTimeout(2000);
    await captureEvidence(this.page, `${stepName} - record loaded`);
    await this.clickAccept();
    await this.clickOk();
  }

  async clickAccept() {
    await this.clickButtonByValue('Accept');
    await this.clickButtonById('Accept');
    await this.page.waitForTimeout(1000);
    await captureEvidence(this.page, 'Demand draft Accept clicked', {});
  }

  async logAllFieldLabels() {
    const finw = this.getFinwFrame();
    await finw.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('td.textlabel, td.textlabel1, th.textlabel, th.textlabel1'));
      const rows = cells.map((td, i) => {
        const label = (td as HTMLElement).innerText.replace(/\s+/g, ' ').replace(/setMandatory\([^)]*\)/gi, '').trim();
        const valueCell = td.nextElementSibling;
        const input = valueCell ? valueCell.querySelector('input:not([type="hidden"]), select, textarea') as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) | null : null;
        return {
          i,
          label,
          tag: input?.tagName || 'none',
          name: input?.getAttribute('name') || '',
          id: input?.getAttribute('id') || '',
          max: (input as HTMLInputElement)?.maxLength ?? '-',
          value: input?.value || ''
        };
      });
      console.log('=== ALL FIELD LABELS ===');
      rows.forEach((r) => console.log(JSON.stringify(r)));
    });
  }

  async clickSubmit() {
    const finw = this.getFinwFrame();
    // Prefer explicit action buttons (Submit/Cancel/Delete/Post) over a generic Go
    const actionBtn = finw.locator(
      'input[type="button"][value="Submit" i], input[type="submit"][value="Submit" i], ' +
      'input[type="button"][value="Cancel" i], input[type="submit"][value="Cancel" i], ' +
      'input[type="button"][value="Delete" i], input[type="submit"][value="Delete" i], ' +
      'input[type="button"][value="Post" i], input[type="submit"][value="Post" i], ' +
      '#Submit, #Cancel, #Delete, #Post, ' +
      'button:has-text("Submit"), button:has-text("Cancel"), button:has-text("Delete"), button:has-text("Post")'
    ).first();
    if (await actionBtn.count().catch(() => 0) > 0) {
      await actionBtn.click();
      console.log('Clicked action submit button');
    } else {
      const goBtn = finw.locator('input[type="button"][value="Go"], input[type="submit"][value="Go"], button:has-text("Go")').last();
      if (await goBtn.count().catch(() => 0) > 0) {
        await goBtn.click();
        console.log('Clicked bottom Go (submit)');
      } else {
        await this.clickButtonById('Submit');
        await this.clickButtonByValue('Submit');
        await this.clickButtonByValue('Go');
      }
    }
    await this.acceptExceptionPopup(10000);
    await this.page.waitForTimeout(3000);
    await captureEvidence(this.page, 'Demand draft submit clicked', {});
  }

  async clickOk() {
    await this.clickButtonByValue('Ok');
    await this.clickButtonByValue('OK');
    await this.clickButtonById('Ok');
    await this.page.waitForTimeout(1000);
    await captureEvidence(this.page, 'Demand draft Ok clicked', {});
  }

  async clickGo() {
    // Try the Go button that comes after the Transaction Id input in the DOM
    const txnInput = await this.getFieldLocator('Transaction id', 'input').catch(() => null);
    const clickedNextTo = await (txnInput?.evaluate((el: HTMLElement) => {
      const goSelector = 'input[type="button"][value="Go" i], input[type="submit"][value="Go" i], input[type="image"][alt*="Go" i], input[type="image"][title*="Go" i], button';
      const allGo = Array.from(document.querySelectorAll(goSelector));
      const firstAfter = allGo.find((go) => (el.compareDocumentPosition(go) & Node.DOCUMENT_POSITION_FOLLOWING)) as HTMLElement | undefined;
      if (firstAfter) { firstAfter.click(); return true; }
      return false;
    }) ?? Promise.resolve(false));
    if (!clickedNextTo) {
      await this.clickButtonById('Go');
      await this.clickButtonByValue('Go');
    } else {
      console.log('Clicked Go after Transaction Id input');
      await this.page.waitForTimeout(1000);
    }
    await this.acceptExceptionPopup(10000);
    await captureEvidence(this.page, 'Demand draft Go clicked', {});
  }

  // ============ Transaction ID Capture ============
  private async getTransactionIdRowInput(index: number): Promise<Locator | null> {
    try {
      const finw = this.getFinwFrame();
      const found = await finw.evaluate((idx: number) => {
        const normalize = (s: string) => s.toLowerCase().replace(/[*.\\/]+/g, ' ').replace(/\s+/g, ' ').trim();
        const isLabel = (text: string) => {
          const t = normalize(text);
          return t.includes('transaction') && (t.includes('id') || t.includes('#')) && !t.includes('type') && !t.includes('date');
        };
        const labels = Array.from(document.querySelectorAll('td, th')).filter(td => !td.querySelector('td') && !td.querySelector('th') && isLabel((td as HTMLElement).innerText || ''));
        for (const label of labels) {
          const tr = (label as any).closest('tr') as HTMLTableRowElement | null;
          if (!tr) continue;
          const inputs = Array.from(tr.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([disabled]), textarea:not([disabled])')).filter((el: any) => (el as HTMLElement).offsetParent !== null);
          if (inputs.length > idx) {
            const el = inputs[idx] as any;
            return { tag: el.tagName.toLowerCase(), id: el.id, name: el.name };
          }
        }
        return null;
      }, index);
      if (!found) return null;
      if (found.name) return finw.locator(`${found.tag}[name="${found.name}"]`).first();
      if (found.id) return finw.locator(`${found.tag}[id="${found.id}"]`).first();
      return null;
    } catch (e) {
      console.log(`Could not locate transaction row input at index ${index}: ${e}`);
      return null;
    }
  }

  async enterTransactionId(transactionId: string) {
    const first = await this.getTransactionIdRowInput(0);
    if (first) {
      await first.fill('');
      await first.fill(transactionId);
      const after = await first.inputValue().catch(() => '');
      console.log(`Filled Transaction ID in first field: ${after}`);
      return;
    }
    await this.fillByLabel('Transaction id', transactionId);
    await this.fillByLabel('Transaction Id', transactionId);
    await this.fillByLabel('Transaction ID', transactionId);
  }

  async getTransactionId(): Promise<string | null> {
    const messages = this.lastDialogMessages;
    const patterns = [
      /(?:transaction|txn|tran)\s*(?:id|#|ref|number)?\s*[:=]?\s*([A-Z]{1,3}\d{2,})/i,
      /(?:transaction|txn|tran)\s*(?:id|#|ref|number)?\s*[:=]?\s*([A-Z]\d{3,})/i,
      /\b(CB\d{2,})\b/i,
      /\b(S\d{10,})\b/,
      /\b(\d{8,})\b/,
    ];

    // 1) Dialog messages first
    for (const msg of messages) {
      for (const pat of patterns) {
        const m = msg.match(pat);
        if (m && m[1]) {
          console.log(`Extracted DD Transaction ID from dialog: ${m[1]}`);
          return m[1];
        }
      }
    }

    // 2) FINW frame body
    const finwFrame = this.getFinwFrame();
    const candidates = [
      '#pmtOrdId',
      '#paymentOrderId',
      '#payOrderId',
      '#pymtOrdId',
      '#ordId',
      '#pmtOrderId',
      'input[name="paymentOrderId"]',
      'input[name="pmtOrdId"]',
      'input[name="tranId"]',
      '#tranId',
      'input[name="transactionId"]',
      'input[name="txnId"]',
      '#transactionId',
      '#txnId',
      'input[id="transactionId"]',
      'input[id="txnId"]',
      '[name*="transactionId" i]',
      '[id*="transactionId" i]',
    ];
    for (const sel of candidates) {
      const el = finwFrame.locator(sel).first();
      if (await el.count().catch(() => 0) > 0) {
        const val = (await el.inputValue().catch(() => '')).trim();
        if (val) {
          console.log(`Extracted DD Transaction ID from field ${sel}: ${val}`);
          return val;
        }
      }
    }

    // 3) Scan all frames for transaction id patterns
    for (const frame of this.page.frames()) {
      const text = await frame.evaluate(() => document.body?.innerText || '').catch(() => '');
      for (const pat of patterns) {
        const m = text.match(pat);
        if (m && m[1]) {
          console.log(`Extracted DD Transaction ID from frame '${frame.name() || 'main'}': ${m[1]}`);
          return m[1];
        }
      }
    }

    console.log('Could not extract DD Transaction ID');
    return null;
  }

  async logFieldIcons() {
    const info = await this.getFinwFrame().evaluate(() => {
      return Array.from(document.querySelectorAll('tr'))
        .map((tr) => {
          const tds = Array.from(tr.querySelectorAll('td, th'));
          const first = tds[0] as HTMLElement | undefined;
          const second = tds[1] as HTMLElement | undefined;
          const label = [first, second].map((c) => (c ? (c.textContent || '').trim() : '')).join(' | ');
          const icons = Array.from(tr.querySelectorAll('img, input[type="image"], a[href^="javascript"], button, input[type="button"]'))
            .slice(0, 4)
            .map((el) => {
              const tag = el.tagName;
              const src = ((el as HTMLImageElement | HTMLInputElement).src || '').split('/').pop() || '';
              const alt = ((el as HTMLImageElement).alt || '');
              const title = el.getAttribute('title') || '';
              const value = ((el as HTMLInputElement).value || '');
              const onclick = (el.getAttribute('onclick') || '').slice(0, 60);
              return { tag, src, alt, title, value, onclick };
            });
          return { label, icons };
        })
        .filter((r) => /demand draft|purchaser|transaction type/i.test(r.label));
    });
    console.log('FIELD ICONS:', JSON.stringify(info, null, 2));
  }

  async getPageText(): Promise<string> {
    try {
      const finwFrame = this.getFinwFrame();
      return await finwFrame.locator('body').innerText().catch(() => '');
    } catch (e) {
      console.log(`Could not read page text: ${e}`);
      return '';
    }
  }

  async getStatusMessage(): Promise<string> {
    try {
      const finw = this.getFinwFrame();
      const raw = (await finw.locator('body').textContent({ timeout: 3000 }).catch(() => '')) || '';
      const normalized = raw
        .replace(/\\+(?=[<>/])/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      const successRegex = /(added|verified|cancelled|posted|deleted|completed|successfully)/i;
      const match = normalized.match(successRegex);
      if (match && match.index !== undefined) {
        const start = Math.max(0, match.index - 60);
        const end = Math.min(normalized.length, match.index + 120);
        return normalized.substring(start, end).trim();
      }
      return normalized;
    } catch (e) {
      console.log(`Could not get status message: ${e}`);
      return '';
    }
  }

  private async getSrlInput(): Promise<Locator | null> {
    try {
      const first = await this.getTransactionIdRowInput(0);
      const firstVal = first ? (await first.inputValue().catch(() => '')).trim() : '';
      if (firstVal) {
        const finw = this.getFinwFrame();
        const found = await finw.evaluate((txn: string) => {
          const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([disabled])')) as HTMLInputElement[];
          for (let i = 0; i < inputs.length; i++) {
            const el = inputs[i];
            if (el.offsetParent === null) continue;
            if (el.value.trim() === txn) {
              let parent = el.parentElement as HTMLElement | null;
              while (parent && parent.tagName !== 'TD' && parent.tagName !== 'TH') parent = parent.parentElement as HTMLElement | null;
              if (parent) {
                const siblings = Array.from(parent.querySelectorAll('input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]):not([type="button"]):not([type="submit"]):not([disabled])')) as HTMLInputElement[];
                const idx = siblings.indexOf(el);
                if (idx >= 0 && siblings[idx + 1]) {
                  const s = siblings[idx + 1];
                  return { tag: s.tagName.toLowerCase(), id: s.id, name: s.name };
                }
              }
              for (let j = i + 1; j < inputs.length; j++) {
                if (inputs[j].offsetParent !== null) {
                  return { tag: inputs[j].tagName.toLowerCase(), id: inputs[j].id, name: inputs[j].name };
                }
              }
            }
          }
          return null;
        }, firstVal);
        if (found) {
          console.log(`Located SRL input after Transaction ID field: ${JSON.stringify(found)}`);
          if (found.name) return finw.locator(`${found.tag}[name="${found.name}"]`).first();
          if (found.id) return finw.locator(`${found.tag}[id="${found.id}"]`).first();
        }
      }
      return this.getTransactionIdRowInput(1);
    } catch (e) {
      console.log(`Could not locate SRL input: ${e}`);
      return this.getTransactionIdRowInput(1);
    }
  }

  async getDemandDraftSrlNo(): Promise<string | null> {
    try {
      const srlInput = await this.getSrlInput();
      if (srlInput) {
        const val = (await srlInput.inputValue().catch(() => '')).trim();
        if (val && /^\d+$/.test(val)) {
          console.log(`Extracted DD Srl No from Transaction ID row: ${val}`);
          return val;
        }
      }

      const finw = this.getFinwFrame();
      const candidates = [
        'input[name="ddc.pTranSrlNum"]',
        'input[id="pTranSrlNum"]',
        'input[name="ddmi.demandDraftSlNo"]',
        'input[name="ddmi.ddSrlNo"]',
        'input[name="ddSrlNo"]',
        'input[id="ddSrlNo"]',
        'input[name*="srlNo" i]',
        'input[id*="srlNo" i]',
        'input[name*="pTranSrl" i]',
        'input[id*="pTranSrl" i]',
        'input[name*="demandDraftSrl" i]',
        'input[id*="demandDraftSrl" i]',
      ];
      for (const sel of candidates) {
        const el = finw.locator(sel).first();
        if (await el.count().catch(() => 0) > 0) {
          const val = (await el.inputValue().catch(() => '')).trim();
          if (val && /^\d+$/.test(val)) {
            console.log(`Extracted DD Srl No from field ${sel}: ${val}`);
            return val;
          }
        }
      }
      const bodyText = ((await finw.locator('body').textContent().catch(() => '')) || '')
        .replace(/\s+/g, ' ')
        .trim();
      const labelMatch = bodyText.match(/Demand\s+Draft\s+Srl\.?\s*No\.?\s*[:\-]?\s*(\d+)/i);
      if (labelMatch && labelMatch[1]) {
        console.log(`Extracted DD Srl No from label: ${labelMatch[1]}`);
        return labelMatch[1];
      }
      const tableMatch = bodyText.match(/\bSrl\.?\s*No\.?\s*[:\-]?\s*(\d+)\b/i);
      if (tableMatch && tableMatch[1]) {
        console.log(`Extracted DD Srl No from table: ${tableMatch[1]}`);
        return tableMatch[1];
      }
      console.log('Could not extract DD Srl No');
      return null;
    } catch (e) {
      console.log(`Could not get DD Srl No: ${e}`);
      return null;
    }
  }

  async enterDemandDraftSrlNo(value: string) {
    if (!value) return;
    try {
      const srlInput = await this.getSrlInput();
      if (srlInput) {
        await srlInput.scrollIntoViewIfNeeded();
        await srlInput.fill('');
        await srlInput.fill(value);
        const after = await srlInput.inputValue().catch(() => '');
        console.log(`Filled DD Srl No in second Transaction ID field: ${after}`);
        return;
      }

      const finw = this.getFinwFrame();
      const candidates = [
        'input[name="ddc.pTranSrlNum"]',
        'input[id="pTranSrlNum"]',
        'input[name="ddmi.demandDraftSlNo"]',
        'input[name="ddmi.ddSrlNo"]',
        'input[name="ddSrlNo"]',
        'input[id="ddSrlNo"]',
        'input[name*="srlNo" i]',
        'input[id*="srlNo" i]',
        'input[name*="pTranSrl" i]',
        'input[id*="pTranSrl" i]',
        'input[name*="demandDraftSrl" i]',
        'input[id*="demandDraftSrl" i]',
      ];
      for (const sel of candidates) {
        const el = finw.locator(sel).first();
        if (await el.count().catch(() => 0) > 0) {
          await el.scrollIntoViewIfNeeded();
          await el.fill('');
          await el.fill(value);
          const after = await el.inputValue().catch(() => '');
          console.log(`Filled DD Srl No with selector ${sel}: ${after}`);
          return;
        }
      }
      const labelInput =
        (await this.getFieldLocator('Demand Draft Srl No', 'input', 0, 'srl')) ??
        (await this.getFieldLocator('Demand Draft Serial No', 'input', 0, 'srl')) ??
        (await this.getFieldLocator('Transaction id', 'input', 0, 'srl'));
      if (labelInput) {
        await labelInput.scrollIntoViewIfNeeded();
        await labelInput.fill('');
        await labelInput.fill(value);
        const after = await labelInput.inputValue().catch(() => '');
        console.log(`Filled DD Srl No by label: ${after}`);
        return;
      }
      console.log(`Could not locate DD Srl No input for value ${value}`);
    } catch (e) {
      console.log(`Could not enter DD Srl No: ${e}`);
    }
  }
}

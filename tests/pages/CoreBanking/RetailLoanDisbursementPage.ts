import { Page } from '@playwright/test';
import { getApplicationDate } from '../../helpers/common';
import { AccountPage } from './AccountPage';

export interface RetailLoanDisbursementData {
  loanAccountNumber: string;
  transactionType?: string;
  modeOfDisbursement?: string;
  disbursementAmount?: string;
  partial?: boolean;
  functionOption?: string;

  // Additional disbursement detail fields (driven by retail_loans Excel columns)
  valueDate?: string;
  creditAccountNumber?: string;
  rateCode?: string;
  rate?: string;
  transactionTreasuryRate?: string;
  transactionId?: string;
  partTranSrlNo?: string;
  transactionDate?: string;
  beneficiaryChargesApplicable?: string;
  transactionRemarks?: string;
}

export class RetailLoanDisbursementPage extends AccountPage {
  constructor(page: Page) {
    super(page);
  }

  private async selectTransactionTypeRadio(type: string) {
    const finwFrame = this.getFinwFrame();
    const typeLower = type.toLowerCase();

    // 1. Try Playwright's getByLabel (associated <label for> or aria-label).
    const labelLoc = finwFrame.getByLabel(type, { exact: false }).or(finwFrame.getByLabel(type.charAt(0).toUpperCase() + type.slice(1), { exact: false })).locator('input[type="radio"]').first();
    if (await labelLoc.count() > 0) {
      await labelLoc.check({ timeout: 10000 });
      console.log(`Selected transaction type via getByLabel: ${type}`);
      return;
    }

    // 2. Click the visible label text directly (avoids stale/ambiguous cell text).
    const labelByText = finwFrame.locator('label, span, td, div').filter({ hasText: new RegExp(`^\\s*${type}\\s*$`, 'i') }).first();
    if (await labelByText.count() > 0 && await labelByText.isVisible().catch(() => false)) {
      await labelByText.click({ timeout: 10000 });
      console.log(`Selected transaction type by clicking label: ${type}`);
      return;
    }

    // 3. Find the radio whose value or label matches the requested type.
    const radios = finwFrame.locator('input[type="radio"]');
    const radioCount = await radios.count();
    for (let i = 0; i < radioCount; i++) {
      const radio = radios.nth(i);
      const value = (await radio.getAttribute('value').catch(() => '')) || '';
      const radioId = await radio.getAttribute('id').catch(() => null);
      let label = '';
      if (radioId) {
        label = (await finwFrame.locator(`label[for="${radioId}"]`).innerText().catch(() => '')).trim();
      }
      if (!label) {
        label = (await radio.evaluate((el: any) => {
          const parent = el.closest('label');
          if (parent) return parent.innerText.trim();
          const next = el.nextSibling;
          return next ? next.textContent?.trim() || '' : '';
        }).catch(() => '')).trim();
      }
      const text = (label || value).toLowerCase();
      if (
        text === typeLower ||
        value.toLowerCase() === typeLower ||
        label.toLowerCase() === typeLower ||
        (typeLower === 'transfer' && (value.toLowerCase() === 't' || value.toLowerCase().startsWith('t'))) ||
        (typeLower === 'cash' && value.toLowerCase() === 'c')
      ) {
        await radio.check({ timeout: 10000 });
        console.log(`Selected transaction type by value/label: ${type} (${value || label})`);
        return;
      }
    }

    // 4. Last resort: DOM evaluate, matching exact label/value only.
    const selected = await finwFrame.evaluate((t) => {
      const tLower = t.toLowerCase();
      const radios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      for (const r of radios) {
        if (r.disabled) continue;
        const label = r.id ? (document.querySelector(`label[for="${r.id}"]`) as HTMLElement | null) : null;
        const labelText = label ? (label.innerText || '').trim() : (r.closest('label') as HTMLElement | null)?.innerText?.trim() || '';
        const valueText = (r.value || '').trim().toLowerCase();
        if (labelText.toLowerCase() === tLower || valueText === tLower || (tLower === 'transfer' && (valueText === 't' || valueText.startsWith('t')))) {
          r.checked = true;
          r.dispatchEvent(new Event('change', { bubbles: true }));
          r.dispatchEvent(new Event('click', { bubbles: true }));
          return { id: r.id, name: r.name, value: r.value, label: labelText };
        }
      }
      return null;
    }, type);

    if (selected) {
      console.log(`Selected transaction type radio: ${JSON.stringify(selected)}`);
      return;
    }

    const dropdownSelected = await this.selectOptionByLabel('Transaction Type', type);
    if (dropdownSelected) {
      console.log(`Selected transaction type dropdown: ${type}`);
      return;
    }

    console.log(`Could not select transaction type: ${type}`);
  }

  private async selectModeOfDisbursement(mode: string): Promise<boolean> {
    const finwFrame = this.getFinwFrame();
    const modeLower = mode.toLowerCase();

    // 1. Native <select> (visible or hidden) whose options contain the mode.
    const selects = finwFrame.locator('select');
    const count = await selects.count();
    for (let i = 0; i < count; i++) {
      const sel = selects.nth(i);
      const options = await sel.evaluate((el) =>
        Array.from((el as HTMLSelectElement).options).map((o, idx) => ({ index: idx, text: o.text, value: o.value }))
      );
      const normalize = (s: string) => s.toLowerCase().replace(/[\s.]/g, '');
      const modeNorm = normalize(mode);
      const option = options.find(o => normalize(o.text).includes(modeNorm) || o.text.toLowerCase().includes(modeLower));
      if (option) {
        try {
          await sel.selectOption({ label: option.text }, { timeout: 8000 });
        } catch {
          try {
            await sel.selectOption({ index: option.index }, { timeout: 8000 });
          } catch {
            await sel.evaluate((el, idx) => { (el as HTMLSelectElement).selectedIndex = idx; }, option.index);
          }
        }
        await sel.dispatchEvent('change');
        await this.page.waitForTimeout(1000);
        console.log(`Selected mode of disbursement '${option.text}' (#${await sel.getAttribute('id') || 'select'} value=${option.value})`);
        return true;
      }
    }

    // 2. Custom dropdown: click the field labelled 'Mode of Disbursement', then click the option.
    const row = finwFrame.locator('tr, div, li').filter({ hasText: /Mode of Disbursement/i }).first();
    const field = row.locator('input[type="text"], input:not([type]), select, button, div, span').first();
    if (await field.count() > 0 && await field.isVisible().catch(() => false)) {
      await field.click({ timeout: 10000 });
      await this.page.waitForTimeout(800);
      const option = finwFrame.locator('li, div, span, a').filter({ hasText: /A\/C\.?\s+Transfer/i }).first();
      if (await option.count() > 0 && await option.isVisible().catch(() => false)) {
        await option.click({ timeout: 10000 });
        await this.page.waitForTimeout(1000);
        console.log('Selected a/c transfer from custom dropdown');
        return true;
      }
    }

    return false;
  }

  private async fillOptionalText(label: string, value?: string): Promise<boolean> {
    if (value === undefined || value === null || String(value).trim() === '') return false;
    const ok = await this.fillByLabel(label, String(value));
    if (!ok) {
      console.log(`Could not fill '${label}' with '${value}'`);
    }
    return ok;
  }

  private async selectRadioByLabel(labelKeyword: string, optionKeyword: string): Promise<boolean> {
    const finwFrame = this.getFinwFrame();
    const optionLower = optionKeyword.toLowerCase().trim();
    try {
      const label = finwFrame.locator('td, label, th, div, span, legend').filter({ hasText: new RegExp(labelKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }).first();
      if ((await label.count()) === 0) return false;
      const container = finwFrame.locator('tr, div, fieldset').filter({ has: label }).first();
      const radios = container.locator('input[type="radio"]');
      const count = await radios.count();
      for (let i = 0; i < count; i++) {
        const radio = radios.nth(i);
        const radioValue = (await radio.getAttribute('value').catch(() => '')) || '';
        const radioId = await radio.getAttribute('id').catch(() => null);
        let radioLabel = '';
        if (radioId) {
          const forLabel = finwFrame.locator(`label[for="${radioId}"]`).first();
          if (await forLabel.count() > 0) {
            radioLabel = (await forLabel.innerText().catch(() => '')).trim();
          }
        }
        if (!radioLabel) {
          radioLabel = (await radio.evaluate((el: any) => {
            const parent = el.closest('label');
            if (parent) return parent.innerText.trim();
            const next = el.nextSibling;
            return next ? next.textContent?.trim() || '' : '';
          }).catch(() => '')).trim();
        }
        const text = (radioLabel || radioValue).toLowerCase();
        if (
          text.includes(optionLower) ||
          text.startsWith(optionLower) ||
          radioValue.toLowerCase() === optionLower ||
          (optionLower === 'yes' && (text === 'yes' || text === 'y')) ||
          (optionLower === 'no' && (text === 'no' || text === 'n'))
        ) {
          await radio.check({ timeout: 5000 }).catch(() => {});
          await this.page.waitForTimeout(500);
          console.log(`Selected radio '${labelKeyword}' = '${optionKeyword}'`);
          return true;
        }
      }
    } catch (e) {
      console.log(`selectRadioByLabel '${labelKeyword}' = '${optionKeyword}' failed: ${e}`);
    }
    console.log(`Could not select radio '${labelKeyword}' = '${optionKeyword}'`);
    return false;
  }

  private async selectOptionalRadio(label: string, value?: string): Promise<boolean> {
    if (!value) return false;
    const ok = await this.selectRadioByLabel(label, String(value));
    if (!ok) console.log(`Could not select '${label}' = '${value}'`);
    return ok;
  }

  private async fillByExactLabel(labelText: string, value: string): Promise<boolean> {
    const finwFrame = this.getFinwFrame();
    try {
      const result = await finwFrame.evaluate(
        ({ label, val }) => {
          const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
          const labelNorm = normalize(label);

          const isVisible = (el: Element) => {
            const r = (el as HTMLElement).getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          };

          const hasInputInRow = (el: Element) => {
            const row = el.closest('tr');
            if (!row) return false;
            return !!row.querySelector('input[type="text"], input[type="number"], input:not([type]), textarea');
          };

          const cells = Array.from(document.querySelectorAll('td, th, label, span, legend'));
          const labelCell = cells.find(el => {
            const t = normalize(el.textContent?.trim() || '');
            return t && t === labelNorm && isVisible(el) && hasInputInRow(el);
          });

          if (!labelCell) return { ok: false, reason: `exact label not found: ${label}` };

          const row = labelCell.closest('tr');
          if (!row) return { ok: false, reason: 'no row for label' };

          const setInput = (input: HTMLInputElement) => {
            input.focus();
            input.value = val;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.blur();
          };

          const isTextInput = (el: Element | null): el is HTMLInputElement => {
            if (!el) return false;
            const input = el as HTMLInputElement;
            if (input.tagName === 'TEXTAREA') return true;
            if (input.tagName !== 'INPUT') return false;
            const t = input.type;
            return t === 'text' || t === 'number' || (!t && input.getAttribute('type') === null);
          };

          const labelRect = (labelCell as HTMLElement).getBoundingClientRect();

          // Try the sibling cell first (typical Finacle label + value layout).
          let sibling = labelCell.nextElementSibling;
          while (sibling) {
            const input = isTextInput(sibling)
              ? (sibling as HTMLInputElement)
              : (sibling.querySelector('input[type="text"], input[type="number"], input:not([type]), textarea') as HTMLInputElement | null);
            if (input) {
              setInput(input);
              return { ok: true, via: 'sibling' };
            }
            sibling = sibling.nextElementSibling;
          }

          // Fallback: first input in the same row that is positioned to the right of the label.
          const inputs = Array.from(row.querySelectorAll('input[type="text"], input[type="number"], input:not([type]), textarea')) as HTMLInputElement[];
          const candidate = inputs.find(el => {
            const r = (el as HTMLElement).getBoundingClientRect();
            return r.left > labelRect.right;
          });
          if (candidate) {
            setInput(candidate);
            return { ok: true, via: 'row' };
          }

          return { ok: false, reason: 'no input after exact label' };
        },
        { label: labelText, val: value }
      );

      console.log(`fillByExactLabel("${labelText}", "${value}"): ${JSON.stringify(result)}`);
      return result.ok;
    } catch (e) {
      console.log(`fillByExactLabel "${labelText}" failed: ${e}`);
      return false;
    }
  }

  private async fillOptionalExactText(label: string, value?: string): Promise<boolean> {
    if (value === undefined || value === null || String(value).trim() === '') return false;
    const ok = await this.fillByExactLabel(label, String(value));
    if (!ok) console.log(`Could not exact-fill '${label}' with '${value}'`);
    return ok;
  }

  private async fillRateCode(rateCode?: string): Promise<boolean> {
    if (!rateCode) return false;
    console.log(`Filling Rate Code lookup: ${rateCode}`);
    if (await this.selectLookupFirstOption('Rate Code', String(rateCode))) {
      console.log(`Selected Rate Code via lookup: ${rateCode}`);
      return true;
    }
    console.log(`Lookup not available for Rate Code; falling back to direct fill`);
    return this.fillOptionalExactText('Rate Code', rateCode);
  }

  private async fillDisbursementDetails(data: RetailLoanDisbursementData): Promise<void> {
    console.log('Filling optional disbursement detail fields if configured...');
    await this.fillOptionalText('Value Date', data.valueDate);
    await this.fillOptionalText('Transaction Date', data.transactionDate);
    await this.fillOptionalText('Credit A/c No', data.creditAccountNumber);
    await this.fillRateCode(data.rateCode);
    await this.fillOptionalExactText('Rate', data.rate);
    await this.fillOptionalExactText('Transaction Treasury Rate', data.transactionTreasuryRate);
    await this.fillOptionalText('Transaction ID', data.transactionId);
    await this.fillOptionalText('Part Tran. Srl No', data.partTranSrlNo);
    await this.fillOptionalText('Transaction Remarks', data.transactionRemarks);
    await this.selectOptionalRadio('Beneficiary Charges Applicable', data.beneficiaryChargesApplicable);
  }

  private async clickGoButton() {
    const finwFrame = this.getFinwFrame();
    const selectors = [
      'input[type="button"][value="Go" i]',
      'input[type="submit"][value="Go" i]',
      '#Go',
      'button:has-text("Go")'
    ];
    for (const sel of selectors) {
      const loc = finwFrame.locator(sel).first();
      if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
        await loc.scrollIntoViewIfNeeded();
        await loc.click({ timeout: 10000 });
        console.log(`Clicked Go button (${sel})`);
        return;
      }
    }
    console.log('Go button not found or not visible');
    await this.dumpFinwElements('clickGoButton');
  }

  private async clickAddForDisbursementDetails() {
    const finwFrame = this.getFinwFrame();
    const selectors = [
      '#laDisbDet_AddNew',
      'input[type="button"][value="Add" i]',
      'input[type="submit"][value="Add" i]',
      'button:has-text("Add")'
    ];
    for (const sel of selectors) {
      const loc = finwFrame.locator(sel).first();
      if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
        await loc.scrollIntoViewIfNeeded();
        await loc.click({ timeout: 10000 });
        console.log(`Clicked Add for disbursement details (${sel})`);
        return;
      }
    }
    console.log('Add button for disbursement details not found or not visible');
  }

  private async handleAccountValidationPopup() {
    try {
      const deadline = Date.now() + 10000;
      let popup: import('@playwright/test').Page | null = null;
      while (Date.now() < deadline) {
        for (const p of this.page.context().pages()) {
          if (p === this.page || p.isClosed()) continue;
          if (/VALACCTID|foracid|acctid|accountid|ladisb|validation/i.test(p.url())) { popup = p; break; }
        }
        if (popup) break;
        await this.page.waitForTimeout(500);
      }
      if (!popup || popup.isClosed()) return;

      const bodyText = (await popup.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 300);
      if (popup.isClosed()) return;

      let buttons: any[] = [];
      try {
        buttons = await popup.locator('input[type="button"], input[type="submit"], button, a').evaluateAll((els: any[]) =>
          els.filter(e => e.id || e.name || (e.value || '').toString().trim() || (e.innerText || e.textContent || '').toString().trim())
            .map(e => ({ tag: e.tagName, id: e.id, name: e.name, type: e.type || '', value: (e.value || '').toString().trim().slice(0, 50), text: (e.innerText || e.textContent || '').toString().trim().slice(0, 50) }))
        );
      } catch {
        // Popup may have closed while reading buttons.
      }
      console.log(`Account validation popup body: ${bodyText}`);
      console.log(`Account validation popup buttons: ${JSON.stringify(buttons)}`);

      if (popup.isClosed()) return;

      const cancelSel = 'input[type="button"][value*="Cancel" i], input[type="submit"][value*="Cancel" i], #Cancel, #cancel, button:has-text("Cancel"), a:has-text("Cancel"), input[type="button"][value*="Close" i], input[type="submit"][value*="Close" i], #Close, #close, button:has-text("Close"), a:has-text("Close")';
      const cancel = popup.locator(cancelSel).first();
      if (await cancel.count() > 0 && await cancel.isVisible().catch(() => false)) {
        await cancel.click({ timeout: 10000 }).catch(() => {});
        console.log('Clicked Cancel/Close on account validation popup');
      } else {
        await popup.close().catch(() => {});
        console.log('Closed account validation popup');
      }
      await this.page.waitForTimeout(3000);
    } catch (e) {
      console.log(`handleAccountValidationPopup encountered an issue: ${e}`);
    }
  }

  private async dumpFinwElements(context: string) {
    try {
      const finwFrame = this.getFinwFrame();
      const elements = await finwFrame.evaluate(() => {
        const out: any[] = [];
        const tags = ['input', 'button', 'select', 'a', 'img', 'textarea'];
        tags.forEach(tag => {
          document.querySelectorAll(tag).forEach((el: any) => {
            const value = (el.value || '').toString().slice(0, 80);
            const text = (el.innerText || el.textContent || '').toString().slice(0, 80).trim();
            if (el.id || el.name || value || text) {
              out.push({
                tag: el.tagName.toLowerCase(),
                id: el.id || '',
                name: el.name || '',
                type: el.type || '',
                value,
                text,
                title: el.title || '',
                src: el.src || ''
              });
            }
          });
        });
        return out;
      });
      console.log(`--- FINW elements dump [${context}] (count: ${elements.length}) ---`);
      for (const el of elements.slice(0, 60)) {
        console.log(JSON.stringify(el));
      }
      console.log('--- end dump ---');
    } catch (e) {
      console.log(`Could not dump FINW elements: ${e}`);
    }
  }

  private async handleSanctionLimitDialog() {
    const acceptSelector = 'input[type="button"][value*="Accept" i], input[type="submit"][value*="Accept" i], #Accept, #accept, a:has-text("Accept")';
    // Accept any already-open popup that looks like a sanction/disbursed limit warning.
    for (const p of this.page.context().pages()) {
      if (p === this.page || p.isClosed()) continue;
      const text = (await p.locator('body').innerText().catch(() => '')).toLowerCase();
      if (text.includes('sanction') || text.includes('disbursed amount') || text.includes('exceeds')) {
        const accept = p.locator(acceptSelector).first();
        if (await accept.count() > 0 && await accept.isVisible().catch(() => false)) {
          await accept.click({ timeout: 10000 });
          console.log('Accepted existing sanction-limit popup');
          await this.page.waitForTimeout(1500);
        }
      }
    }
    // Also wait briefly for a popup that may open right now.
    const popup = await this.page.waitForEvent('popup', { timeout: 3000 }).catch(() => null);
    if (popup && !popup.isClosed()) {
      const text = (await popup.locator('body').innerText().catch(() => '')).toLowerCase();
      if (text.includes('sanction') || text.includes('disbursed amount') || text.includes('exceeds')) {
        const accept = popup.locator(acceptSelector).first();
        if (await accept.count() > 0 && await accept.isVisible().catch(() => false)) {
          await accept.click({ timeout: 10000 });
          console.log('Accepted sanction-limit popup');
        }
      }
      await this.page.waitForTimeout(1500);
    }
  }

  private async waitForAccountFetchPopup() {
    try {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        let fetchPopup: import('@playwright/test').Page | null = null;
        for (const p of this.page.context().pages()) {
          if (p === this.page || p.isClosed()) continue;
          if (/LOANACCTFETCH|LOANACCT|loanacct|loan_account/i.test(p.url())) { fetchPopup = p; break; }
        }
        if (!fetchPopup) {
          console.log('No loan account fetch popup found/open');
          return;
        }
        if (fetchPopup.isClosed()) {
          console.log('Loan account fetch popup already closed');
          return;
        }
        console.log(`Waiting for loan account fetch popup to close: ${fetchPopup.url().slice(-70)}`);
        try {
          await fetchPopup.waitForEvent('close', { timeout: 5000 });
          console.log('Loan account fetch popup closed');
          await this.page.waitForTimeout(1500);
          return;
        } catch {
          // still open, continue polling
        }
        await this.page.waitForTimeout(500);
      }
      console.log('Timeout waiting for loan account fetch popup; attempting force-close');
      for (const p of this.page.context().pages()) {
        if (p === this.page || p.isClosed()) continue;
        if (/LOANACCTFETCH|LOANACCT|loanacct|loan_account/i.test(p.url())) {
          await p.close().catch(() => {});
          console.log('Force-closed loan account fetch popup');
        }
      }
      await this.page.waitForTimeout(1500);
    } catch (e) {
      console.log(`waitForAccountFetchPopup encountered an issue: ${e}`);
    }
  }

  private async getDisbursementAmount(): Promise<string | null> {
    const finwFrame = this.getFinwFrame();
    const labels = ['Disbursement Amt.', 'Disbursement Amt', 'Disbursement Amount'];
    const candidateIds = ['disbAmt', 'disbursementAmt', 'disbursementAmount', 'disbAmount', 'disb_amt', 'laDisbAmt', 'reqDisbAmt', 'disbursedAmt', 'ladisb.disbAmt'];
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      for (const label of labels) {
        const value = await this.getValueByAmountLabel(label);
        if (value) {
          const num = parseFloat(value.replace(/,/g, ''));
          if (!isNaN(num) && num > 0) return value;
        }
      }
      const byId = await finwFrame.evaluate((ids) => {
        for (const id of ids) {
          const el = document.getElementById(id) as HTMLInputElement | null || document.querySelector(`input[name*="${id}" i]`) as HTMLInputElement | null;
          if (el?.value) return el.value.trim();
        }
        return null;
      }, candidateIds).catch(() => null);
      if (byId) {
        const num = parseFloat(byId.replace(/,/g, ''));
        if (!isNaN(num) && num > 0) return byId;
      }
      await this.page.waitForTimeout(500);
    }
    return null;
  }

  private async getValueByAmountLabel(labelText: string): Promise<string | null> {
    const finwFrame = this.getFinwFrame();
    const value = await finwFrame.evaluate(({ label }) => {
      const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const labelLower = normalize(label);
      const cells = Array.from(document.querySelectorAll<HTMLElement>('td, th, label, div, span, p'));
      const labelCell = cells.find(el => {
        const t = normalize(el.textContent || '');
        return t.startsWith(labelLower);
      });
      if (!labelCell) return null;
      let containingCell: HTMLElement | null = labelCell;
      while (containingCell && containingCell.tagName !== 'TD' && containingCell.tagName !== 'TH' && containingCell.tagName !== 'BODY') {
        containingCell = containingCell.parentElement as HTMLElement | null;
      }
      let valueCell: HTMLElement | null = null;
      if (containingCell && (containingCell.tagName === 'TD' || containingCell.tagName === 'TH')) {
        valueCell = containingCell.nextElementSibling as HTMLElement | null;
        if (!valueCell) {
          const row = containingCell.closest('tr');
          if (row) {
            const children = Array.from(row.children) as HTMLElement[];
            const idx = children.indexOf(containingCell);
            if (idx >= 0 && children.length > idx + 1) valueCell = children[idx + 1];
          }
        }
      }
      if (valueCell) {
        const input = valueCell.querySelector('input[type="text"], input:not([type])') as HTMLInputElement | null;
        if (input) return (input.value || '').trim();
        return (valueCell.innerText || valueCell.textContent || '').trim();
      }
      const forAttr = labelCell.getAttribute('for');
      if (forAttr) {
        const el = document.getElementById(forAttr) as HTMLInputElement | null;
        if (el) return (el.value || '').trim();
      }
      let sibling = labelCell.nextElementSibling;
      while (sibling) {
        const input = sibling.querySelector('input[type="text"], input:not([type])') as HTMLInputElement | null;
        if (input) return (input.value || '').trim();
        const siblingText = (sibling.textContent?.trim() || '') || (sibling as HTMLElement).innerText?.trim();
        if (siblingText) return siblingText;
        sibling = sibling.nextElementSibling;
      }
      return null;
    }, { label: labelText }).catch(() => null);
    return value ?? null;
  }

  async createDisbursement(data: RetailLoanDisbursementData): Promise<{ message: string | null; screenshot: Buffer; actualAmount: string | null }> {
    console.log(`Starting HLADISB disbursement creation for loan: ${data.loanAccountNumber}`);

    await this.selectCoreServer();
    await this.searchMenu('HLADISB');
    await this.page.waitForTimeout(3000);

    const selectedFunction = data.functionOption ?? 'Disbursement';
    console.log(`Selecting ${selectedFunction} function...`);
    let functionSelected = await this.selectFunction(selectedFunction);
    if (!functionSelected) {
      console.log('Function dropdown not found, retrying menu search...');
      await this.searchMenu('HLADISB');
      await this.page.waitForTimeout(3000);
      functionSelected = await this.selectFunction(selectedFunction);
    }
    if (!functionSelected) {
      throw new Error(`Could not select '${selectedFunction}' function for HLADISB`);
    }
    await this.page.waitForTimeout(2000);

    console.log('Entering loan account id...');
    const accountFilled = await this.fillByLabel('A/c Id', data.loanAccountNumber);
    if (!accountFilled) {
      await this.enterHacmAccountId(data.loanAccountNumber);
    }

    console.log('Handling account validation popup...');
    await this.handleAccountValidationPopup();
    await this.waitForAccountFetchPopup();

    let disbursementAmount: string | undefined = data.disbursementAmount;
    if (data.partial && !disbursementAmount) {
      console.log('Reading auto-populated disbursement amount for partial disbursement...');
      const fullAmount = await this.getDisbursementAmount();
      if (fullAmount) {
        const numeric = parseFloat(fullAmount.replace(/,/g, ''));
        if (!isNaN(numeric)) {
          disbursementAmount = (numeric / 2).toFixed(2);
          console.log(`Auto Disbursement Amt: ${fullAmount} -> partial half: ${disbursementAmount}`);
        } else {
          throw new Error(`Could not parse auto-populated Disbursement Amount: ${fullAmount}`);
        }
      } else {
        throw new Error('Auto-populated Disbursement Amount not found for partial disbursement');
      }
    }

    const transactionType = data.transactionType ?? 'Transfer';
    console.log(`Selecting transaction type: ${transactionType}`);
    await this.selectTransactionTypeRadio(transactionType);

    if (disbursementAmount) {
      console.log(`Clearing and entering disbursement amount: ${disbursementAmount}`);
      const amountLabels = ['Disbursement Amt.', 'Disbursement Amt', 'Disbursement Amount'];
      let amountFilled = false;
      for (const label of amountLabels) {
        amountFilled = await this.fillByLabel(label, disbursementAmount);
        if (amountFilled) break;
      }
      if (!amountFilled) {
        console.error('Could not fill Disbursement Amt. by label; trying direct row fallback');
        const finwFrame = this.getFinwFrame();
        const row = finwFrame.locator('tr').filter({ hasText: /(?<!Partial\s)Disbursement\s*Amt/i }).first();
        const input = row.locator('input[type="text"], input:not([type])').first();
        if (await input.count() > 0 && await input.isEditable().catch(() => false)) {
          await input.fill(disbursementAmount);
          await input.blur();
          amountFilled = true;
        }
      }
      if (!amountFilled) {
        throw new Error(`Could not set Disbursement Amount to ${disbursementAmount}`);
      }
      await this.page.waitForTimeout(500);
    }

    await this.handleSanctionLimitDialog();

    console.log('Clicking Accept...');
    await this.clickAccept();
    await this.page.waitForTimeout(4000);

    console.log('Clicking Go...');
    await this.clickGoButton();
    await this.page.waitForTimeout(3000);

    console.log('Clicking Accept on charges...');
    await this.clickAccept();
    await this.page.waitForTimeout(3000);

    const mode = data.modeOfDisbursement ?? 'a/c transfer';
    console.log(`Selecting mode of disbursement: ${mode}`);
    const modeSelected = await this.selectModeOfDisbursement(mode);
    if (!modeSelected) {
      console.log('Mode of disbursement not selected; dumping FINW controls');
      await this.dumpFinwElements('selectModeOfDisbursement');
    }

    await this.fillDisbursementDetails(data);

    console.log('Clicking Accept before submit...');
    await this.clickAccept();
    await this.page.waitForTimeout(2000);

    console.log('Clicking Submit...');
    await this.clickSubmit();
    await this.acceptWarningPopup();

    let message = await this.getStatusMessage();
    if (!message) {
      for (const frame of this.page.frames()) {
        const bodyText = (await frame.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
        const successMatch = bodyText.match(/[^.!?]*(?:done|completed|submitted|disbursed|verified|created|added)\s+successfully[^.!?]*(?:[.!?]|$)/i)
          || bodyText.match(/[^.!?]*\bsuccessful(?:ly)?\b[^.!?]*(?:[.!?]|$)/i);
        if (successMatch) {
          message = successMatch[0].trim();
          break;
        }
      }
    }
    let actualAmount = await this.getDisbursementAmount();
    if (!actualAmount && disbursementAmount) {
      actualAmount = disbursementAmount;
      console.log(`Post-submit UI amount not found; using entered amount: ${actualAmount}`);
    }
    console.log(`Post-submit disbursed amount: ${actualAmount}`);
    const screenshot = await this.page.screenshot({ fullPage: true });
    console.log(`Disbursement creation message: ${message}`);
    return { message, screenshot, actualAmount };
  }

  async verifyDisbursement(data: RetailLoanDisbursementData): Promise<{ message: string | null; screenshot: Buffer; transactionId: string | null; transactionDate: string | null }> {
    console.log(`Starting HLADISB disbursement verification for loan: ${data.loanAccountNumber}`);

    // 1. Login is handled by the calling spec with a different user.
    await this.selectCoreServer();

    // 2. Type menu option "HLADISB".
    console.log('Searching for HLADISB menu...');
    await this.searchMenu('HLADISB');
    await this.page.waitForTimeout(3000);

    // 3. Transaction type -- Select transfer.
    const transactionType = data.transactionType ?? 'Transfer';
    console.log(`Selecting transaction type: ${transactionType}`);
    await this.selectTransactionTypeRadio(transactionType);
    await this.page.waitForTimeout(1000);

    // 3. Function - V-Verify.
    console.log('Selecting Verify function...');
    await this.selectFunction('Verify');
    await this.page.waitForTimeout(2000);

    // 4. Enter loan a/c id, click Accept.
    console.log(`Entering loan account id: ${data.loanAccountNumber}`);
    const accountFilled = await this.fillByLabel('A/c Id', data.loanAccountNumber);
    if (!accountFilled) {
      await this.enterHacmAccountId(data.loanAccountNumber);
    } else {
      // Trigger the account-validation lookup.
      await this.enterHacmAccountId(data.loanAccountNumber);
    }

    const valueDate = await getApplicationDate(this.page);
    console.log(`Entering transaction value date if available: ${valueDate}`);
    await this.fillByLabel('Transaction Value Date', valueDate);
    await this.fillByLabel('Value Date', valueDate);

    console.log('Clicking Accept...');
    await this.clickAccept();
    await this.page.waitForTimeout(4000);

    // 5. Click go, click accept.
    console.log('Clicking Go...');
    await this.clickGo();
    await this.page.waitForTimeout(3000);

    console.log('Clicking Accept...');
    await this.clickAccept();
    await this.page.waitForTimeout(3000);

    // 6. Click accept, click submit.
    console.log('Clicking Accept...');
    await this.clickAccept();
    await this.page.waitForTimeout(3000);

    console.log('Clicking Submit...');
    await this.clickSubmit();
    await this.acceptWarningPopup();

    // 7. Capture the disbursement done successfully message.
    const message = await this.getStatusMessage();
    const screenshot = await this.page.screenshot({ fullPage: true });
    console.log(`Disbursement verification message: ${message}`);

    const finwFrame = this.getFinwFrame();
    const pageText = await finwFrame.locator('body').innerText().catch(() => '') || '';
    const transactionId = this.extractTransactionId(message) || this.extractTransactionId(pageText);
    const transactionDate = this.extractTransactionDate(message) || this.extractTransactionDate(pageText) || await getApplicationDate(this.page);

    console.log('Captured transaction ID:', transactionId ?? 'NOT CAPTURED');
    console.log('Captured transaction date:', transactionDate ?? 'NOT CAPTURED');

    return { message, screenshot, transactionId, transactionDate };
  }

  private extractTransactionId(text: string | null): string | null {
    if (!text) return null;
    const match = text.match(/(?:Transaction\s*(?:Id|No|#)?|Tran\s*Id|Transaction\s*Ref)\s*[:\s]*([A-Z0-9]*\d[A-Z0-9]{2,})/i)
      ?? text.match(/\b([A-Z]{2,}\d{2,})\b/);
    return match ? match[1] : null;
  }

  private extractTransactionDate(text: string | null): string | null {
    if (!text) return null;
    const match = text.match(/(?:Transaction\s*Date|Tran\s*Date|Txn\s*Date)\s*[:\s]*(\d{2}[/-]\d{2}[/-]\d{4})/i)
      ?? text.match(/\b(\d{2}[/-]\d{2}[/-]\d{4})\b/);
    if (!match) return null;
    const [dd, mm, yyyy] = match[1].split(/[/-]/);
    return `${dd}-${mm}-${yyyy}`;
  }
}

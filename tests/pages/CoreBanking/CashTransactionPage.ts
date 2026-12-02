import { Page } from '@playwright/test';
import { AccountPage } from './AccountPage';
import { captureEvidence } from '../../helpers/evidence';

export class CashTransactionPage {
  readonly page: Page;
  readonly accountPage: AccountPage;

  constructor(page: Page) {
    this.page = page;
    this.accountPage = new AccountPage(page);
  }

  private getFinwFrame() {
    const finwFrame = this.page.frame({ name: 'FINW' });
    if (!finwFrame) {
      throw new Error('FINW frame not found');
    }
    return finwFrame;
  }

  // ===== Navigation =====
  async selectCoreServer(): Promise<void> {
    await this.accountPage.selectCoreServer();
  }

  async searchMenu(menuCode: string): Promise<void> {
    await this.accountPage.searchMenu(menuCode);
  }

  async invokeCashMenu(menuCode: string, solId?: string): Promise<void> {
    await this.selectCoreServer();
    await this.ensureSolContext(solId, menuCode);
    await this.page.waitForTimeout(3000);
  }

  async ensureSolContext(expectedSolId: string | undefined, targetMenu: string): Promise<void> {
    await this.accountPage.ensureSolContext(expectedSolId, targetMenu);
  }

  async performHaclinqPreValidation(accounts: string[]): Promise<void> {
    await this.accountPage.performHaclinqPreValidation(accounts);
  }

  async performHaclinqPostValidationForAccount(
    accountId: string,
    amount: string,
    type: 'Debit' | 'Credit',
    transactionId?: string
  ): Promise<void> {
    await this.accountPage.performHaclinqPostValidation(
      [{ accountId, amount, type: type === 'Debit' ? 'D' : 'C' }],
      transactionId
    );
  }

  // ===== Header fields =====
  async selectFunction(code: string): Promise<void> {
    await this.accountPage.selectHtmFunction(code);
    const ok = await this.accountPage.selectOptionByLabel('Function', code);
    if (ok) console.log(`Selected Function = ${code}`);
  }

  async selectTranTypeSubType(value: string): Promise<void> {
    await this.accountPage.selectHtmTranTypeSubType(value);
    const token = String(value).split('-')[0].trim();
    const ok = await this.accountPage.selectOptionByLabel('Transaction Type', token);
    if (ok) console.log(`Selected Transaction Type = ${value}`);
  }

  async clickGo(): Promise<void> {
    await this.accountPage.clickHtmGo();
  }

  // ===== Part transaction entry =====
  async selectCurrency(ccy: string): Promise<void> {
    await this.setSelectByCandidates(['crncyCode', 'currencyCode', 'ccyCode', 'ccy'], ccy, 'Currency');
    const ok = await this.accountPage.selectOptionByLabel('Currency', ccy);
    if (ok) console.log(`Selected Currency = ${ccy}`);
  }

  async selectPartTranType(type: 'C' | 'D'): Promise<void> {
    if (type === 'C') {
      await this.accountPage.selectHtmCredit();
    } else {
      await this.accountPage.selectHtmDebit();
    }
    const token = type === 'C' ? 'Credit' : 'Debit';
    const ok = await this.accountPage.selectOptionByLabel('Part Tran Type', token) ||
               await this.accountPage.selectOptionByLabel('Dr/Cr', token);
    if (ok) console.log(`Selected Part Tran Type = ${token}`);
  }

  async enterAccountId(accountId: string): Promise<void> {
    await this.accountPage.enterHtmAccountId(accountId);
    await this.fillByAnyLabel(
      ['A/c. ID', 'A/c. No.', 'A/c. No', 'Account Number', 'Account No', 'Account Id', 'Account ID'],
      accountId
    );
  }

  async enterAmount(amount: string, pressTab = true): Promise<void> {
    await this.accountPage.enterHtmAmount(amount, pressTab);
    await this.fillByAnyLabel(
      ['Amount', 'Transaction Amount', 'Txn Amount', 'Net Amount', 'A/c. Amount'],
      amount
    );
  }

  private async fillByAnyLabel(labels: string[], value: string): Promise<void> {
    if (!value) return;
    for (const label of labels) {
      const ok = await this.accountPage.fillByLabel(label, value).catch(() => false);
      if (ok) {
        console.log(`Filled ${label} = ${value}`);
        return;
      }
    }
  }

  async selectListAllPartTransaction(options?: string): Promise<void> {
    try {
      // Set Options and click Go, then Back, matching the standard transfer-maintenance flow.
      if (options) {
        await this.accountPage.setHtmPartTranFields({ options });
      }
      await this.page.waitForTimeout(1000);
      await this.accountPage.clickHtmListAllGo();
      await this.page.waitForTimeout(2000);
      await this.accountPage.clickHtmBack();
    } catch (e) {
      console.log(`Could not select "List all part transaction": ${e}`);
    }
    await this.page.waitForTimeout(800);
  }

  // ===== Denomination popup =====
  async clickDenomination(): Promise<void> {
    const finwFrame = this.getFinwFrame();
    const selectors = [
      '#Denomination',
      'input[type="button"][value="Denomination" i]',
      'input[type="button"][value*="Denomination" i]',
      'input[type="submit"][value*="Denomination" i]',
      'button:has-text("Denomination")',
      'a:has-text("Denomination")',
    ].join(', ');
    try {
      const btn = finwFrame.locator(selectors).first();
      if ((await btn.count() > 0) && (await btn.isVisible().catch(() => false))) {
        await btn.scrollIntoViewIfNeeded();
        await btn.click();
        console.log('Clicked Denomination button');
        await this.page.waitForTimeout(3000);
        await captureEvidence(this.page, 'Denomination popup opened', {});
      } else {
        console.log('Denomination button not found on screen');
      }
    } catch (e) {
      console.log(`Could not click Denomination: ${e}`);
    }
  }

  async fillDenomination(
    amount: string,
    denomination?: string | { value?: string; quantity?: string }
  ): Promise<void> {
    const finwFrame = this.getFinwFrame();

    const amountNum = parseFloat(amount);
    if (!amountNum) {
      throw new Error(`Amount ${amount} is not a valid number`);
    }
    let denomValue = '';
    let denomQuantity = '';
    if (typeof denomination === 'string') {
      denomValue = denomination;
    } else if (denomination) {
      denomValue = String(denomination.value ?? '');
      denomQuantity = String(denomination.quantity ?? '');
    }

    if (denomValue) {
      const denomNum = parseFloat(denomValue);
      if (!denomNum || amountNum % denomNum !== 0) {
        throw new Error(`Amount ${amount} is not an exact multiple of denomination ${denomValue}`);
      }
    }

    try {
      const result = await finwFrame.evaluate((args: any) => {
        const { amountNum, targetDenomination, targetQuantity } = args;

        const norm = (s: string) =>
          s
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');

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
          return (
            n.includes('notes') ||
            n.includes('coins') ||
            n.includes('qty') ||
            n.includes('quantity') ||
            n.includes('count') ||
            n.includes('pieces') ||
            n.includes('number') ||
            n.includes('noof')
          );
        };

        const tables = Array.from(document.querySelectorAll('table')) as HTMLTableElement[];
        let targetTable: HTMLTableElement | null = null;
        let headerRow: HTMLTableRowElement | null = null;
        let denomIdx = -1;
        let qtyIdx = -1;

        for (const table of tables) {
          const directRows = Array.from(
            table.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr')
          ) as HTMLTableRowElement[];
          for (const row of directRows) {
            const cells = Array.from(row.children).filter(
              (c) => c.tagName === 'TD' || c.tagName === 'TH'
            ) as HTMLElement[];
            if (cells.length === 0) continue;
            const headers = cells.map((c) => c.innerText || '');
            const dIdx = headers.findIndex((h) => norm(h).includes('denomination'));
            if (dIdx === -1) continue;
            const qIdx = headers.findIndex((h, i) => i !== dIdx && isQtyHeader(h));
            if (qIdx !== -1) {
              targetTable = table;
              headerRow = row;
              denomIdx = dIdx;
              qtyIdx = qIdx;
              break;
            }
          }
          if (targetTable) break;
        }

        if (!targetTable || !headerRow) {
          return { filled: false, reason: 'denomination table not found', matchedDenom: '', qty: '' };
        }

        const directRows = Array.from(
          targetTable.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr')
        ) as HTMLTableRowElement[];

        let targetNum = targetDenomination ? parseFloat(targetDenomination) : 0;
        let qty = targetQuantity ? String(targetQuantity) : '';

        if (!targetDenomination) {
          const candidates: number[] = [];
          for (const row of directRows) {
            if (row === headerRow) continue;
            const cells = Array.from(row.children).filter(
              (c) => c.tagName === 'TD' || c.tagName === 'TH'
            ) as HTMLElement[];
            if (cells.length <= denomIdx) continue;
            const n = getNum(getCellText(cells[denomIdx]));
            if (n && n > 0) {
              const q = amountNum / n;
              if (Math.abs(q - Math.round(q)) < 1e-6) candidates.push(n);
            }
          }
          if (candidates.length === 0) {
            return { filled: false, reason: 'no denomination that divides the amount', matchedDenom: '', qty: '' };
          }
          targetNum = candidates.sort((a, b) => b - a)[0];
          qty = String(Math.round(amountNum / targetNum));
        } else if (!qty) {
          qty = String(Math.round(amountNum / targetNum));
        }

        const targetStr = String(targetNum).toLowerCase();
        const targetIntStr = String(Math.round(targetNum)).toLowerCase();

        let matchedRow: HTMLTableRowElement | null = null;
        let matchedDenomText = '';
        for (const row of directRows) {
          if (row === headerRow) continue;
          const cells = Array.from(row.children).filter(
            (c) => c.tagName === 'TD' || c.tagName === 'TH'
          ) as HTMLElement[];
          if (cells.length <= denomIdx) continue;
          const cellText = getCellText(cells[denomIdx]);
          const cellNum = getNum(cellText);
          const cellLo = cellText.toLowerCase();
          if (
            (cellNum !== null && Math.abs(cellNum - targetNum) < 1e-6) ||
            cellLo === targetStr ||
            cellLo.includes(targetStr) ||
            cellLo.includes(targetIntStr)
          ) {
            matchedRow = row;
            matchedDenomText = cellText.trim();
            break;
          }
        }

        if (!matchedRow) {
          return { filled: false, reason: 'denomination row ' + targetNum + ' not found', matchedDenom: '', qty };
        }

        const cells = Array.from(matchedRow.children).filter(
          (c) => c.tagName === 'TD' || c.tagName === 'TH'
        ) as HTMLElement[];
        let qtyInput: HTMLInputElement | null = null;

        if (cells.length > qtyIdx) {
          const qtyCell = cells[qtyIdx];
          const inputs = Array.from(qtyCell.querySelectorAll('input:not([disabled])')) as HTMLInputElement[];
          qtyInput = inputs.find((el) => el.offsetParent !== null && el.type !== 'hidden') || null;
        }

        if (!qtyInput) {
          const inputs = Array.from(matchedRow.querySelectorAll('input:not([disabled])')) as HTMLInputElement[];
          qtyInput =
            inputs.find(
              (el) =>
                el.offsetParent !== null &&
                el.type !== 'hidden' &&
                !/returned|value/i.test((el.name || '') + (el.id || ''))
            ) ||
            inputs.find((el) => el.offsetParent !== null && el.type !== 'hidden') ||
            null;
        }

        if (!qtyInput) {
          return { filled: false, reason: 'quantity input not found', matchedDenom: matchedDenomText, qty };
        }

        qtyInput.focus();
        (qtyInput as any).select?.();
        qtyInput.value = '';
        qtyInput.dispatchEvent(new Event('focus', { bubbles: true }));

        for (const ch of qty) {
          const digit = parseInt(ch, 10);
          if (isNaN(digit)) continue;

          qtyInput.value = qtyInput.value + ch;
          qtyInput.dispatchEvent(
            new InputEvent('input', { data: ch, inputType: 'insertText', bubbles: true })
          );
          qtyInput.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: ch,
              code: 'Digit' + ch,
              keyCode: 48 + digit,
              which: 48 + digit,
              bubbles: true,
            })
          );
          qtyInput.dispatchEvent(
            new KeyboardEvent('keypress', {
              key: ch,
              code: 'Digit' + ch,
              charCode: ch.charCodeAt(0),
              bubbles: true,
            })
          );
          qtyInput.dispatchEvent(
            new KeyboardEvent('keyup', {
              key: ch,
              code: 'Digit' + ch,
              keyCode: 48 + digit,
              which: 48 + digit,
              bubbles: true,
            })
          );
        }

        qtyInput.dispatchEvent(new Event('change', { bubbles: true }));
        qtyInput.blur();
        qtyInput.dispatchEvent(new Event('blur', { bubbles: true }));

        return {
          filled: true,
          inputName: qtyInput.name,
          inputId: qtyInput.id,
          matchedDenom: matchedDenomText,
          denomination: String(targetNum),
          qty,
        };
      }, { amountNum, targetDenomination: denomValue, targetQuantity: denomQuantity });

      console.log(`Denomination fill result: ${JSON.stringify(result)}`);

      if (!result.filled) {
        throw new Error(`Could not fill denomination for amount ${amount}: ${result.reason || 'unknown'}`);
      }

      await this.page.waitForTimeout(3000);

      const netAmt = await this.getDenominationFieldValue('Net Amt', amount);
      const cashReceived = await this.getDenominationFieldValue('Total Cash Received', amount);

      if (netAmt === null) {
        throw new Error('Net Amt. field not found on denomination screen');
      }
      if (cashReceived === null) {
        throw new Error('Total Cash Received field not found on denomination screen');
      }
      const net = parseFloat(netAmt);
      if (net.toFixed(2) !== amountNum.toFixed(2)) {
        throw new Error(`Net Amt. ${netAmt} does not match entered amount ${amount}`);
      }
      const cash = parseFloat(cashReceived);
      if (cash.toFixed(2) !== amountNum.toFixed(2)) {
        throw new Error(`Total Cash Received ${cashReceived} does not match entered amount ${amount}`);
      }
    } catch (e) {
      console.log(`Could not fill denomination: ${e}`);
      throw e;
    }
    await this.page.waitForTimeout(1000);
  }

  async getDenominationFieldValue(label: string, amount: string): Promise<string | null> {
    const finwFrame = this.getFinwFrame();
    const amountNum = parseFloat(amount);
    const labelRe = new RegExp(
      label.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '\\D*([\d,]+\.?\d*)',
      'i'
    );
    const allRows = await finwFrame.locator('tr').filter({ hasText: new RegExp(label, 'i') }).all();

    for (const row of allRows) {
      const inputs = await row.locator('input').all();
      for (const input of inputs) {
        const value = await input.inputValue();
        const v = parseFloat(value);
        if (!isNaN(v) && v.toFixed(2) === amountNum.toFixed(2)) {
          return value;
        }
      }
      const text = await row.textContent() || '';
      const m = text.match(labelRe);
      if (m) return m[1].replace(/,/g, '');
    }
    return null;
  }

  // ===== Post / OK / Verify actions =====
  async clickOk(): Promise<void> {
    await this.accountPage.clickHtmOk();
  }

  async clickBack(): Promise<void> {
    await this.accountPage.clickHtmBack();
  }

  async clickSave(): Promise<void> {
    const finwFrame = this.getFinwFrame();
    const saveBtn = finwFrame.locator('#Save').first();
    if ((await saveBtn.count() > 0) && (await saveBtn.isVisible().catch(() => false))) {
      await saveBtn.evaluate((el: HTMLElement) => { (el as HTMLInputElement).click?.(); });
      await this.page.waitForTimeout(3000);
      console.log('Clicked Save button (#Save) via element.click()');
      return;
    }
    await this.accountPage.clickHtmSave();
  }

  async clickPost(): Promise<void> {
    const finwFrame = this.getFinwFrame();
    const labels = ['Post', 'Submit', 'OK', 'Ok'];
    for (const label of labels) {
      const selectors = [
        `#${label}`,
        `input[type="button"][value="${label}" i]`,
        `input[type="submit"][value="${label}" i]`,
        `input[type="button"][value*="${label}" i]`,
        `button:has-text("${label}")`,
      ].join(', ');
      const btn = finwFrame.locator(selectors).first();
      try {
        if ((await btn.count() > 0) && (await btn.isVisible().catch(() => false))) {
          await btn.scrollIntoViewIfNeeded();
          await btn.click({ timeout: 15000 });
          await this.page.waitForTimeout(3000);
          console.log(`Clicked cash transaction '${label}' button`);
          return;
        }
      } catch {}
    }
    await this.accountPage.clickHtmPost();
  }

  async clickSubmit(): Promise<void> {
    await this.accountPage.clickHtmSubmit();
  }

  async clickVerifyOkOrSubmit(): Promise<void> {
    const finwFrame = this.getFinwFrame();
    const okBtn = finwFrame
      .locator(
        '#Ok, #ok, input[value="Ok" i], input[value="OK" i], input[value="ok" i], button:has-text("Ok")'
      )
      .first();
    if ((await okBtn.count() > 0) && (await okBtn.isVisible().catch(() => false))) {
      await okBtn.scrollIntoViewIfNeeded();
      await okBtn.click();
      console.log('Clicked verification OK');
    } else {
      await this.clickSubmit();
    }
    await this.page.waitForTimeout(3000);
  }

  async enterTransactionId(transactionId: string): Promise<void> {
    await this.accountPage.enterHtmTransactionId(transactionId);
  }

  async getTransactionDate(): Promise<string | null> {
    return this.accountPage.getHtmTransactionDate();
  }

  async enterTransactionDate(date: string): Promise<void> {
    await this.accountPage.enterHtmTransactionDate(date);
  }

  // ===== Status / error helpers =====
  async getStatusMessage(): Promise<string | null> {
    return this.accountPage.getStatusMessage();
  }

  async checkError(): Promise<boolean> {
    return this.accountPage.checkHtmError();
  }

  async logScreenMessages(): Promise<void> {
    await this.accountPage.logScreenMessages();
  }

  async getExactErrorMessage(): Promise<string | null> {
    const status = await this.getStatusMessage();
    const errorRegex = /\b(error|fail|failed|invalid|not posted|cannot|mandatory|rejected|unauthorised|unauthorized)\b/i;
    if (status && errorRegex.test(status)) {
      return status;
    }

    try {
      const body = await this.getFinwFrame().locator('body').innerText();
      const lines = body
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s.length > 10 && errorRegex.test(s));
      if (lines.length > 0) {
        return lines[0];
      }
    } catch {
      // ignore
    }

    return null;
  }

  async assertNoError(label: string): Promise<string | null> {
    const error = await this.getExactErrorMessage();
    if (error) {
      throw new Error(`Error during ${label}: ${error}`);
    }
    return this.getStatusMessage();
  }

  async getTransactionId(): Promise<string | null> {
    return this.accountPage.getHtmTransactionId();
  }

  // ===== Helpers =====
  private async setSelectByCandidates(
    candidates: string[],
    value: string,
    label: string
  ): Promise<void> {
    const finwFrame = this.getFinwFrame();
    for (const candidate of candidates) {
      const select = finwFrame
        .locator(`#${candidate}, select[name="${candidate}"], select[id*="${candidate}" i]`)
        .first();
      try {
        if (
          (await select.count() > 0) &&
          (await select.isVisible().catch(() => false)) &&
          (await select.isEnabled().catch(() => false))
        ) {
          await select.selectOption(value);
          await this.page.waitForTimeout(800);
          console.log(`Selected ${label} = ${value}`);
          return;
        }
      } catch {}
    }
    console.log(`Could not select ${label} = ${value}`);
  }
}

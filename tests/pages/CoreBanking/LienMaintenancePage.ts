import { Page } from '@playwright/test';
import { AccountPage } from './AccountPage';
import { getApplicationDate } from '../../helpers/common';
import { captureEvidence } from '../../helpers/evidence';

export interface LienData {
  [key: string]: any;
}

export class LienMaintenancePage extends AccountPage {
  constructor(page: Page) {
    super(page);
  }

  public getField(data: LienData, ...keys: string[]): string | undefined {
    if (!data) return undefined;
    for (const key of keys) {
      const v = data[key];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        return String(v).trim();
      }
    }
    return undefined;
  }

  /** Select Core Server and open the HALM screen. */
  async invokeHALM(data: LienData): Promise<void> {
    const menuOption = this.getField(data, 'menuOption', 'menuCode') ?? 'HALM';
    await this.selectCoreServer();
    await this.searchMenu(menuOption);
    await this.page.waitForTimeout(3000);
  }

  /** Select Function (e.g. A - Add or V - Verify). */
  async selectHalMFunction(data: LienData): Promise<void> {
    const functionCode = this.getField(data, 'function', 'Function', 'functionOption', 'addFunction', 'verifyFunction') ?? 'A';
    const ok = await this.selectOptionByLabel('Function', functionCode);
    if (!ok) {
      // Last resort: try to set a likely dropdown by exact option value.
      const finwFrame = this.getFinwFrame();
      const selects = finwFrame.locator('select');
      const count = await selects.count();
      const lowerCode = functionCode.toLowerCase();
      for (let i = 0; i < count; i++) {
        const sel = selects.nth(i);
        if (!(await sel.isVisible().catch(() => false)) || (await sel.isDisabled().catch(() => true))) continue;
        const opts = await sel.locator('option').allTextContents();
        const match = opts.find((o) => o.toLowerCase().startsWith(lowerCode + ' -') || o.toLowerCase() === lowerCode);
        if (match) {
          try { await sel.selectOption(match.split(' - ')[0] || match); } catch { await sel.selectOption({ label: match }); }
          await this.page.waitForTimeout(800);
          console.log(`Selected Function = ${match}`);
          return;
        }
      }
      throw new Error(`Could not select Function = ${functionCode}`);
    }
  }

  /** Enter the account to be operated on. */
  async enterAccount(data: LienData): Promise<void> {
    const accountId = this.getField(data, 'A/c. ID', 'A/c. ID ', 'accountId', 'acctId', 'foracid');
    if (!accountId) throw new Error('A/c. ID is required in test data');
    await this.enterHtmAccountId(accountId);
  }

  /** Select Module Type (e.g. U - User defined). */
  async selectModuleType(data: LienData): Promise<void> {
    const moduleType = this.getField(data, 'Module Type', 'moduleType') ?? 'U';
    const ok = await this.selectOptionByLabel('Module Type', moduleType);
    if (!ok) throw new Error(`Could not select Module Type = ${moduleType}`);
  }

  /** Select List Liens radio option if the control is present. */
  async selectListLiens(data: LienData): Promise<void> {
    const listLiens = this.getField(data, 'List Liens', 'listLiens');
    if (!listLiens) return;
    const setRadio = await this.setRadioByLabel('List Liens', listLiens);
    if (!setRadio) {
      await this.fillByLabel('List Liens', listLiens);
    }
  }

  /** Click the Go button on the HALM form. */
  async clickGo(): Promise<void> {
    await this.clickHtmGo();
  }

  /** Fill the lien detail fields after the form has loaded. */
  async enterLienDetails(data: LienData): Promise<void> {
    const amount = this.getField(data, 'New Lien Amt.', 'New Lien Amt', 'newLienAmount', 'lienAmount', 'newLienAmt');
    if (!amount) throw new Error('New Lien Amt. is required in test data');
    const okAmount = await this.fillByLabel('New Lien Amt.', amount) || await this.setTextByCandidates(['newLienAmt', 'newLienAmount', 'lienAmt', 'lienAmount', 'lienAmt_ui'], amount, 'New Lien Amt.');
    if (!okAmount) throw new Error(`Could not enter New Lien Amt = ${amount}`);

    const fromDateRaw = this.getField(data, 'From Effective Date', 'fromEffectiveDate');
    const fromDate = fromDateRaw?.toLowerCase() === 'today' ? await getApplicationDate(this.page) : fromDateRaw;
    if (fromDate) {
      const okFrom = await this.fillByLabel('From Effective Date', fromDate) || await this.setTextByCandidates(['fromEffDate', 'fromEffectiveDate', 'fromEffDate_ui', 'effectiveDate'], fromDate, 'From Effective Date');
      if (!okFrom) throw new Error(`Could not enter From Effective Date = ${fromDate}`);
    }

    const expiryDate = this.getField(data, 'Expiry Date', 'expiryDate');
    if (expiryDate) {
      const okExpiry = await this.fillByLabel('Expiry Date', expiryDate) || await this.setTextByCandidates(['expiryDate', 'expDate', 'expiryDate_ui', 'expEffDate'], expiryDate, 'Expiry Date');
      if (!okExpiry) throw new Error(`Could not enter Expiry Date = ${expiryDate}`);
    }

    const lienReason = this.getField(data, 'Lien Reason', 'lienReason', 'reasonCode');
    if (lienReason) {
      const okReason = await this.fillByLabel('Lien Reason', lienReason) || await this.setTextByCandidates(['lienReason', 'lienReasonCode', 'reasonCode', 'lienResn'], lienReason, 'Lien Reason');
      if (!okReason) throw new Error(`Could not enter Lien Reason = ${lienReason}`);
    }

    const requestedBy = this.getField(data, 'Requested By', 'requestedBy', 'reqBy');
    if (requestedBy) {
      const okRequestedBy = await this.fillByLabel('Requested By', requestedBy) || await this.setTextByCandidates(['requestedBy', 'reqBy', 'reqByName'], requestedBy, 'Requested By');
      if (!okRequestedBy) throw new Error(`Could not enter Requested By = ${requestedBy}`);
    }

    const contactNo = this.getField(data, 'Contact No.', 'Contact No', 'contactNo', 'contactNumber');
    if (contactNo) {
      const okContact = await this.fillByLabel('Contact No.', contactNo) || await this.setTextByCandidates(['contactNo', 'contactNumber', 'contactNum', 'contNo'], contactNo, 'Contact No.');
      if (!okContact) throw new Error(`Could not enter Contact No. = ${contactNo}`);
    }

    await this.page.waitForTimeout(1000);
  }

  /** Click the Add button that commits a new lien record to the grid. */
  async clickAddRecord(): Promise<void> {
    await this.clickButtonByText('Add');
  }

  /** Click the Submit button. */
  async clickSubmit(): Promise<void> {
    await this.clickHtmSubmit();
  }

  /** Click the OK confirmation button on the success/error popup. */
  async clickOk(): Promise<void> {
    await this.clickHtmOk();
  }

  /** Wait and read the Finacle status/alert message. */
  private async waitForStatusMessage(timeoutMs: number = 5000): Promise<string | null> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const msg = await this.getStatusMessage();
      if (msg) return msg;
      await this.page.waitForTimeout(500);
    }
    return this.getStatusMessage();
  }

  /**
   * Strict assertion for HALM operations. On error it captures evidence and
   * fails the test with the exact on-screen message so the run stops.
   */
  async assertLienSuccess(stage: string, successPattern?: string | RegExp): Promise<string> {
    const statusMsg = await this.waitForStatusMessage();
    const errorPattern = /error|failed|failure|invalid|cannot|unsuccessful|rejected|not\s+posted|not\s+saved/i;
    const isError = !!statusMsg && errorPattern.test(statusMsg);

    if (isError || !statusMsg) {
      await this.logScreenMessages();
      await captureEvidence(this.page, `HALM ${stage} failed`, { statusMsg: statusMsg ?? 'null' });
      throw new Error(`HALM ${stage} failed: ${statusMsg ?? 'no status/validation message'}`);
    }

    if (successPattern) {
      const pattern = typeof successPattern === 'string' ? new RegExp(successPattern, 'i') : successPattern;
      if (!pattern.test(statusMsg)) {
        await this.logScreenMessages();
        await captureEvidence(this.page, `HALM ${stage} success pattern mismatch`, { statusMsg });
        throw new Error(`HALM ${stage} success message did not match '${pattern}'. Got: ${statusMsg}`);
      }
    }

    return statusMsg!;
  }
}

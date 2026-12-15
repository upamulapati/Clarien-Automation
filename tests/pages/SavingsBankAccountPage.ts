import { Frame, Page } from '@playwright/test';
import { AccountPage } from './CoreBanking/AccountPage';
import { captureEvidence } from '../helpers/evidence';

export class SavingsBankAccountPage extends AccountPage {
  constructor(page: Page) {
    super(page);
  }

  async captureSiScreen(step: string): Promise<void> {
    await captureEvidence(this.page, step);
  }

  private getSiFinwFrame(): Frame {
    const finwFrame = this.page.frame({ name: 'FINW' });
    if (!finwFrame) throw new Error('FINW frame not found');
    return finwFrame;
  }

  async selectSiDropdown(option: string): Promise<void> {
    if (!option || String(option).trim() === '' || String(option).trim().toLowerCase() === 'select') {
      console.log('No dropdown option provided, skipping');
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const optionLower = option.toLowerCase();
    const selects = finwFrame.locator('select:visible');
    const count = await selects.count();
    for (let i = 0; i < count; i++) {
      const dd = selects.nth(i);
      if (await dd.isDisabled().catch(() => true)) continue;
      const options = await dd.evaluateAll(els =>
        Array.from(els).flatMap(s => Array.from((s as HTMLSelectElement).options).map(o => ({ text: o.text, value: o.value })))
      );
      const match = options.find(o =>
        o.text.toLowerCase() === optionLower ||
        o.text.toLowerCase().startsWith(optionLower + ' ') ||
        o.text.toLowerCase().includes(optionLower)
      );
      if (match) {
        await dd.selectOption(match.value).catch(() => dd.evaluate((s, text) => {
          const sel = s as HTMLSelectElement;
          const opt = Array.from(sel.options).find(o => o.text.toLowerCase().includes(text.toLowerCase()));
          if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        }, option));
        await this.page.waitForTimeout(1500);
        console.log(`Selected SI dropdown option: ${match.text}`);
        return;
      }
    }
    console.log(`Could not select SI dropdown option: ${option}`);
  }

  async setSiText(candidates: string[], value: any, label: string): Promise<void> {
    if (value === undefined || value === null) {
      console.log(`No value provided for ${label}, skipping`);
      return;
    }
    const text = String(value).trim();
    if (text === '') {
      console.log(`No value provided for ${label}, skipping`);
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    for (const id of candidates) {
      const locators = [
        finwFrame.locator(`#${id}`).first(),
        finwFrame.locator(`[name="${id}"]`).first(),
        finwFrame.locator(`input[id*="${id}" i]`).first(),
        finwFrame.locator(`input[name*="${id}" i]`).first(),
      ];
      for (const loc of locators) {
        try {
          if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
            // Unlock protected fields before filling.
            const realId = await loc.evaluate(el => (el as HTMLElement).id || (el as HTMLElement).getAttribute('name') || '');
            await finwFrame.evaluate((targetId: string) => {
              const el = document.getElementById(targetId) || document.querySelector(`[name="${targetId}"]`) as HTMLInputElement | null;
              if (el) {
                el.removeAttribute('readonly');
                el.removeAttribute('disabled');
                (el as HTMLElement).style.display = '';
                (el as HTMLElement).style.visibility = 'visible';
              }
            }, realId);
            await loc.click({ clickCount: 3 });
            await loc.fill(text);
            await loc.press('Tab').catch(() => {});
            await this.page.waitForTimeout(800);
            console.log(`Set ${label} (${realId}) = ${text}`);
            return;
          }
        } catch {}
      }
    }
    // Last resort: set by label text
    const ok = await this.fillByLabel(label, text).catch(() => false);
    if (!ok) console.log(`Could not set ${label} = ${text}`);
  }

  async selectSiOptionById(id: string, text: string): Promise<void> {
    if (!text || String(text).trim() === '' || String(text).trim().toLowerCase() === 'select') {
      console.log(`No option text provided for ${id}, skipping`);
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const locators = [
      finwFrame.locator(`#${id}`).first(),
      finwFrame.locator(`[name="${id}"]`).first(),
      finwFrame.locator(`select[id*="${id}" i]`).first(),
      finwFrame.locator(`select[name*="${id}" i]`).first(),
    ];
    const textLower = text.toLowerCase();
    for (const loc of locators) {
      try {
        if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
          const options = await loc.evaluateAll(els =>
            Array.from(els).flatMap(s => Array.from((s as HTMLSelectElement).options).map(o => ({ text: o.text, value: o.value })))
          );
          const match = options.find(o =>
            o.text.toLowerCase() === textLower ||
            o.text.toLowerCase().startsWith(textLower + ' ') ||
            o.text.toLowerCase().includes(textLower)
          );
          if (match) {
            await loc.selectOption(match.value).catch(() => loc.evaluate((s, val) => {
              const sel = s as HTMLSelectElement;
              sel.value = val;
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            }, match.value));
            await this.page.waitForTimeout(1000);
            console.log(`Selected ${id} option: ${match.text}`);
            return;
          }
        }
      } catch {}
    }
    console.log(`Could not select ${id} = ${text}`);
  }

  async fillSiDate(candidates: string[], value: string, label: string): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    for (const id of candidates) {
      const locators = [
        finwFrame.locator(`#${id}`).first(),
        finwFrame.locator(`[name="${id}"]`).first(),
        finwFrame.locator(`input[id*="${id}" i]`).first(),
        finwFrame.locator(`input[name*="${id}" i]`).first(),
      ];
      for (const loc of locators) {
        try {
          if (await loc.count() > 0 && await loc.isVisible().catch(() => false) && await loc.isEnabled().catch(() => false)) {
            const inputId = await loc.evaluate(el => (el as HTMLElement).id || (el as HTMLElement).getAttribute('name') || '');
            await loc.click({ clickCount: 3 });
            await loc.fill(value);
            await loc.press('Tab').catch(() => {});
            await this.page.waitForTimeout(800);
            // Update any hidden backend date field.
            await finwFrame.evaluate(({ baseId, val }) => {
              const hidden = document.querySelector(`input[id="${baseId}"], input[name="${baseId}"]`);
              if (hidden) {
                (hidden as HTMLInputElement).value = val;
                hidden.dispatchEvent(new Event('change', { bubbles: true }));
              }
            }, { baseId: inputId.replace('_ui', ''), val: value });
            console.log(`Set ${label} date (${inputId}) = ${value}`);
            return;
          }
        } catch {}
      }
    }
    console.log(`Could not set ${label} date = ${value}`);
  }

  async setSiType(type: 'customer' | 'bank' | string): Promise<void> {
    if (!type || String(type).trim() === '') {
      console.log('No SI type provided, skipping');
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const typeLower = type.toLowerCase();
    const result = await finwFrame.evaluate((val) => {
      const valFirst = val[0] || val;
      const mapped = val === 'customer' ? 'c' : val === 'bank' ? 'b' : val;
      const allRadios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
      // 1. Direct value match on any siType-named radio.
      const siRadios = allRadios.filter(r =>
        (r.name || '').toLowerCase().includes('sitype') ||
        (r.id || '').toLowerCase().includes('sitype')
      );
      let target = siRadios.find(r => {
        const v = r.value.toLowerCase();
        return v === val || v === mapped || v.startsWith(valFirst);
      });
      if (target) {
        target.checked = true;
        target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
        return `Selected siType by value ${target.value}`;
      }
      // 2. Match by an individual label associated with the radio.
      const labels = Array.from(document.querySelectorAll('label')) as HTMLLabelElement[];
      const label = labels.find(l => {
        const t = (l.textContent || '').toLowerCase().trim();
        return t === val || t.startsWith(val) || t.includes(val) || t.includes(mapped);
      });
      if (label) {
        let radio = label.control as HTMLInputElement | null;
        if (!radio && label.htmlFor) radio = document.getElementById(label.htmlFor) as HTMLInputElement | null;
        if (!radio) radio = label.querySelector('input[type="radio"]') as HTMLInputElement | null;
        if (radio) {
          radio.checked = true;
          radio.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          radio.dispatchEvent(new Event('change', { bubbles: true }));
          return `Selected siType by label ${radio.value}`;
        }
      }
      // 3. Fallback: any radio with matching value or title.
      const fallback = allRadios.find(r =>
        r.value.toLowerCase() === val ||
        r.value.toLowerCase() === mapped ||
        (r.getAttribute('title') || '').toLowerCase().includes(val) ||
        (r.nextElementSibling?.textContent || '').toLowerCase().trim() === val ||
        (r.nextElementSibling?.textContent || '').toLowerCase().trim().startsWith(val)
      );
      if (fallback) {
        fallback.checked = true;
        fallback.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        fallback.dispatchEvent(new Event('change', { bubbles: true }));
        return `Selected type fallback ${fallback.value}`;
      }
      return 'SI type radio not found';
    }, typeLower);
    console.log('setSiType:', result);
    await this.page.waitForTimeout(500);
  }

  async setSiFlag(flag: string, value: 'yes' | 'no' | string): Promise<void> {
    if (!value || String(value).trim() === '') {
      console.log(`No flag value provided for ${flag}, skipping`);
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const flagLower = flag.toLowerCase();
    const valueLower = value.toLowerCase();

    const knownFlags: Record<string, string> = {
      'holiday': 'validateCrncyHoliday',
      'validate ccy holiday': 'validateCrncyHoliday',
      'autopost': 'autoPost',
      'auto post': 'autoPost',
      'carry forward': 'carryFrwdIfFailed',
      'carryfrwdiffailed': 'carryFrwdIfFailed',
      'autosuspend': 'AutoSuspFlg',
      'auto suspend': 'AutoSuspFlg',
      'resume after suspension': 'ResAfterSusp',
      'del if not posted': 'delIfNotPosted',
      'collect charges': 'collModChrgInd',
      'collect charges for modification': 'collModChrgInd',
      'collect fees': 'mCollectChrg',
      'create memo pad entry': 'mMemoPadReqd',
      'memo pad': 'mMemoPadReqd',
    };

    const result = await finwFrame.evaluate(({ flagKey, val, known }) => {
      const valLower = val.toLowerCase();
      const mapped = valLower === 'yes' ? 'y' : valLower === 'no' ? 'n' : valLower;

      // 1. Try to match by known radio group name (most reliable).
      const knownName = known[flagKey];
      if (knownName) {
        const group = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
        const candidates = group.filter(r =>
          (r.name || '').toLowerCase() === knownName.toLowerCase() ||
          (r.id || '').toLowerCase() === knownName.toLowerCase() ||
          (r.name || '').toLowerCase().includes(knownName.toLowerCase()) ||
          (r.id || '').toLowerCase().includes(knownName.toLowerCase())
        );
        let target = candidates.find(r =>
          r.value.toLowerCase() === valLower ||
          r.value.toLowerCase() === mapped
        );
        // Match by label text if value doesn't help.
        if (!target) {
          target = candidates.find(r => {
            const label = (r.nextElementSibling?.textContent || '').toLowerCase().trim();
            return label === valLower || label.startsWith(valLower);
          });
        }
        if (target) {
          target.checked = true;
          target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          target.dispatchEvent(new Event('change', { bubbles: true }));
          return `Set ${target.name} (id=${target.id}) to ${target.value}`;
        }
      }

      // 2. Fallback: search label text and use the radios in the same row.
      const labels = Array.from(document.querySelectorAll('td, th, label')) as HTMLElement[];
      const label = labels.find(l => (l.textContent || '').toLowerCase().includes(flagKey));
      if (label) {
        const row = label.closest('tr');
        const radios = Array.from((row || document).querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
        let target = radios.find(r =>
          r.value.toLowerCase() === valLower ||
          r.value.toLowerCase() === mapped ||
          (r.nextElementSibling?.textContent || '').toLowerCase().trim() === valLower ||
          (r.nextElementSibling?.textContent || '').toLowerCase().startsWith(valLower)
        );
        if (target) {
          target.checked = true;
          target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          target.dispatchEvent(new Event('change', { bubbles: true }));
          return `Set ${flagKey} flag to ${val}`;
        }
      }
      return `Flag ${flagKey} not found`;
    }, { flagKey: flagLower, val: valueLower, known: knownFlags });
    console.log('setSiFlag:', result);
    await this.page.waitForTimeout(500);
  }

  async setSiPartTranType(type: 'debit' | 'credit' | 'Dr' | 'Cr' | 'D' | 'C' | string): Promise<void> {
    if (!type || String(type).trim() === '') {
      console.log('No part-tran type provided, skipping');
      return;
    }
    const raw = String(type).trim().toLowerCase().replace(/\./g, '');
    const isDebit = raw === 'debit' || raw === 'd' || raw === 'dr';
    const isCredit = raw === 'credit' || raw === 'c' || raw === 'cr';
    if (!isDebit && !isCredit) {
      console.log(`Part-tran type '${type}' not recognized, skipping`);
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const result = await finwFrame.evaluate((val) => {
      const wanted = val === 'debit' ? 'D' : 'C';
      const normalize = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '');
      const allRadios = Array.from(document.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];

      let target = allRadios.find(r => {
        const name = (r.name || '').toLowerCase();
        const v = r.value.toUpperCase();
        return name.includes('ptrantype') && v === wanted;
      });

      if (!target) {
        target = allRadios.find(r => {
          const name = (r.name || '').toLowerCase();
          if (!name.includes('ptrantype')) return false;
          const parentText = normalize(r.parentElement?.textContent || '');
          const nextText = normalize((r.nextSibling as any)?.textContent || '');
          const startsWith = (text: string) =>
            wanted === 'D' ? text.startsWith('d') : text.startsWith('c');
          return startsWith(parentText) || startsWith(nextText);
        });
      }

      if (target) {
        target.checked = true;
        target.click();
        target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        target.dispatchEvent(new Event('change', { bubbles: true }));
        return `Set part-tran type ${target.value} (name=${target.name}, id=${target.id})`;
      }
      return `Part-tran type ${val} not set`;
    }, isDebit ? 'debit' : 'credit');
    console.log('setSiPartTranType:', result);
    await this.page.waitForTimeout(800);
  }

  async setSiAmount(value: string): Promise<void> {
    return this.setSiText(['mAmount','issim.mAmount','amount','amt','siAmt','partTranAmount','acctBal','balAmt'], value, 'Amt.');
  }

  async setSiCurrency(value: string): Promise<void> {
    return this.setSiText(['mRefCrncy','refCrncy','mAcctCrncy','ccy','crncyCode','currencyCode','acctCrncy'], value, 'CCY');
  }

  async setSiCollectFees(value: 'yes' | 'no' | string): Promise<void> {
    return this.setSiFlag('collect fees', value);
  }

  async visitSiInstructionDetails(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const detailSelector = 'input#mAmount, input[name*="mAmount" i], input#mVarAcctId, input#mAcctID, select#mAmtType, select#mAmtInd, input[name*="mMemoPadReqd"]';
    const isDetailForm = async () => {
      const field = finwFrame.locator(detailSelector).first();
      return (await field.count() > 0) && (await field.isVisible().catch(() => false));
    };

    if (await isDetailForm()) {
      console.log('visitSiInstructionDetails: already on instruction details page');
      return;
    }

    // Try the standard tab anchor(s). HSIM uses "issim" in UAT; older builds may use "isim".
    const tabSelectors = [
      'a#issim',
      'a#isim',
      'a[onclick*="getStatus(\'N\',\'issim\')"]',
      'a[onclick*="getStatus(\'N\',\'isim\')"]',
      'a[onclick*="getStatus"][onclick*="issim"]',
      'a[onclick*="getStatus"][onclick*="isim"]',
    ];
    for (const sel of tabSelectors) {
      const link = finwFrame.locator(sel).first();
      if ((await link.count()) > 0 && (await link.isVisible().catch(() => false))) {
        try {
          const navPromise = finwFrame.waitForURL(
            (url: URL) => /(isim|issim)/i.test(url.href) && !/gssim/i.test(url.href),
            { timeout: 20000 }
          ).catch(() => null);
          await link.click({ timeout: 10000, force: true });
          await navPromise;
          await this.page.waitForTimeout(1500);
        } catch (e) {
          console.log(`visitSiInstructionDetails: click ${sel} threw:`, (e as Error).message);
        }
        if (await isDetailForm()) {
          console.log(`visitSiInstructionDetails: clicked ${sel} and detail form is visible`);
          return;
        }
      }
    }

    // Fallback: search the visible DOM for the tab text and click via JS.
    try {
      const result = await finwFrame.evaluate(() => {
        const all = Array.from(document.querySelectorAll('a, td, li, span, div, label')) as HTMLElement[];
        const el = all.find(e => {
          const t = (e.textContent || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
          return t.includes('subinstruction') || t.includes('instructiondetails');
        });
        if (!el) return 'Instruction Details tab not found';
        const clickable = el.closest('a[onclick], a[href^="javascript"], a') as HTMLElement || el;
        ['mousedown', 'click', 'mouseup'].forEach(type => {
          clickable.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
        });
        clickable.click();
        if (clickable !== el) el.click();
        return `JS fallback clicked Instruction Details via <${clickable.tagName}>`;
      });
      console.log('visitSiInstructionDetails:', result);
      await this.page.waitForTimeout(3000);
    } catch (e) {
      console.log('visitSiInstructionDetails JS fallback failed:', (e as Error).message);
    }
  }

  async visitSiSubInstructionList(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();

    const submitBtn = finwFrame.locator('input[type="submit"][value="Submit" i], input[type="button"][value="Submit" i], #Submit').first();
    if ((await submitBtn.count() > 0) && (await submitBtn.isVisible().catch(() => false))) {
      console.log('visitSiSubInstructionList: already on sub instruction list');
      return;
    }

    const tabSelectors = [
      'a#lsim',
      'a[onclick*="getStatus(\'N\',\'lsim\')"]',
      'a[onclick*="getStatus"][onclick*="lsim"]',
    ];
    for (const sel of tabSelectors) {
      const link = finwFrame.locator(sel).first();
      if ((await link.count() > 0) && (await link.isVisible().catch(() => false))) {
        try {
          const navPromise = finwFrame.waitForURL(
            (url: URL) => /lsim/i.test(url.href) && !/gssim/i.test(url.href) && !/(isim|issim)/i.test(url.href),
            { timeout: 20000 }
          ).catch(() => null);
          await link.click({ timeout: 10000, force: true });
          await navPromise;
          await this.page.waitForTimeout(1500);
        } catch (e) {
          console.log(`visitSiSubInstructionList: click ${sel} threw:`, (e as Error).message);
        }
        if ((await submitBtn.count() > 0) && (await submitBtn.isVisible().catch(() => false))) {
          console.log(`visitSiSubInstructionList: clicked ${sel} and Submit button is visible`);
          return;
        }
      }
    }

    // Fallback: search visible DOM and click via JS.
    try {
      await finwFrame.evaluate(() => {
        const all = Array.from(document.querySelectorAll('a, td, li, span, div, label')) as HTMLElement[];
        const el = all.find(e => (e.textContent || '').toLowerCase().includes('sub instruction list'));
        if (el) {
          const clickable = el.closest('a[onclick], a[href^="javascript"], a') as HTMLElement || el;
          ['mousedown', 'click', 'mouseup'].forEach(type => {
            clickable.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));
          });
          clickable.click();
        }
      });
      await this.page.waitForTimeout(3000);
    } catch (e) {
      console.log('visitSiSubInstructionList JS fallback failed:', (e as Error).message);
    }
  }

  async logSiFreqState(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const state = await finwFrame.locator('select:visible').evaluateAll(els =>
      (els as HTMLSelectElement[]).map(s => ({
        id: s.id,
        name: s.name,
        value: s.value,
        selectedText: s.options[s.selectedIndex]?.text || ''
      }))
    );
    console.log('[SI FREQ STATE]', JSON.stringify(state));
  }

  async logSiPartTranState(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const state = await finwFrame.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr')).map(tr => ({
        text: tr.textContent?.replace(/\s+/g, ' ').trim().slice(0, 120) || '',
        inputs: Array.from(tr.querySelectorAll('input, select')).map((e) => ({
          id: (e as HTMLInputElement).id,
          name: (e as HTMLInputElement).name,
          value: (e as HTMLInputElement).value,
          type: (e as HTMLInputElement).type,
        })),
      }));
      return rows.filter(r => r.text.toLowerCase().includes('debit') || r.text.toLowerCase().includes('credit') || r.text.toLowerCase().includes('amount'));
    });
    console.log('[SI PART-TRAN STATE]', JSON.stringify(state));
  }

  async logSiButtons(): Promise<void> {
    const all: any[] = [];
    for (const frame of this.page.frames()) {
      try {
        const info = await frame.evaluate(() => {
          const re = /(?<![a-z])add(?![a-z])/i;
          const list = Array.from(document.querySelectorAll('input[type="submit"], input[type="button"], input[type="image"], button, a, [onclick], [role="button"], img, span, div, td')) as HTMLElement[];
          return list
            .filter(el => {
              if (el.closest('script, style, noscript')) return false;
              const rect = el.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0) return false;
              const style = window.getComputedStyle(el);
              if (style.display === 'none' || style.visibility === 'hidden') return false;
              const attrs = [
                el.id,
                (el as HTMLInputElement).name,
                (el as HTMLInputElement).value,
                el.getAttribute('value'),
                el.getAttribute('alt'),
                el.getAttribute('title'),
                el.getAttribute('aria-label'),
                el.getAttribute('src'),
                el.getAttribute('onclick'),
                el.className,
                el.textContent
              ].join(' ').toLowerCase();
              return re.test(attrs);
            })
            .map(el => ({
              tag: el.tagName,
              id: el.id,
              name: (el as HTMLInputElement).name,
              value: (el as HTMLInputElement).value,
              type: (el as HTMLInputElement).type,
              alt: el.getAttribute('alt'),
              title: el.getAttribute('title'),
              src: el.getAttribute('src'),
              onclick: el.getAttribute('onclick'),
              className: el.className,
              text: (el.textContent?.replace(/\s+/g, ' ').trim().slice(0, 80) || '')
            }));
        });
        all.push(...info);
      } catch (e) { /* ignore cross-origin / detached frames */ }
    }
    console.log('[SI ADD-BUTTON CANDIDATES]', JSON.stringify(all));
  }

  async clickSiAddPartTran(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();

    // HSIM/HSSIM part transactions are entered by clicking the "Click here" link.
    const clickHere = finwFrame.locator('a:visible').filter({ hasText: /click here/i });
    try {
      if (await clickHere.count() > 0) {
        await clickHere.first().click();
        console.log('clickSiAddPartTran: Clicked "Click here" link');
        await this.page.waitForTimeout(2000);
        return;
      }
    } catch (e) { console.log('clickSiAddPartTran "Click here" failed:', e); }

    const add = finwFrame.locator('#subsim_AddNew, input[name="subsim_AddNew"], input[type="button"][value="Add"], input[type="button"][value="Add New"], input[type="button"][value*="Add" i], input[type="image"][alt*="Add" i], input[type="image"][title*="Add" i], input[type="image"][src*="Add" i], button:has-text("Add")').first();
    try {
      if (await add.count() > 0 && await add.isVisible().catch(() => false)) {
        await add.click({ timeout: 15000 });
        console.log('clickSiAddPartTran: Clicked #subsim_AddNew');
        await this.page.waitForTimeout(2000);
        return;
      }
    } catch (e) { console.log('clickSiAddPartTran direct locator failed:', e); }

    // Fallback: search all frames for any visible Add control.
    for (const frame of this.page.frames()) {
      try {
        const result = await frame.evaluate(() => {
          const re = /(?<![a-z])add(?![a-z])/i;
          const list = Array.from(document.querySelectorAll('input[type="submit"], input[type="button"], input[type="image"], button, a, [onclick], [role="button"], img, span, div, td')) as HTMLElement[];
          const el = list.find(e => {
            if (e.closest('script, style, noscript')) return false;
            const rect = e.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) return false;
            const style = window.getComputedStyle(e);
            if (style.display === 'none' || style.visibility === 'hidden') return false;
            const attrs = [
              e.id,
              (e as HTMLInputElement).name,
              (e as HTMLInputElement).value,
              e.getAttribute('value'),
              e.getAttribute('alt'),
              e.getAttribute('title'),
              e.getAttribute('aria-label'),
              e.getAttribute('src'),
              e.getAttribute('onclick'),
              e.className,
              e.textContent
            ].join(' ').toLowerCase();
            return re.test(attrs);
          });
          if (el) {
            el.click();
            el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            return `Clicked Add part-tran via <${el.tagName}> id=${el.id} class=${el.className} src=${el.getAttribute('src')}`;
          }
          return null;
        });
        if (result) {
          console.log('clickSiAddPartTran:', result);
          await this.page.waitForTimeout(2000);
          return;
        }
      } catch (e) { /* ignore cross-origin / detached frames */ }
    }
    console.log('clickSiAddPartTran: Add part-tran button not found in any frame');
  }

  /**
   * Waits for the SubInstruction Details multi-record table to be rendered and
   * the subsimTable JS object to be available, so grid selection does not race
   * with the Finacle document.write rows.
   */
  async waitForSiSubInstructionReady(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    try {
      await finwFrame.waitForFunction(() => {
        // The SubInstruction Details page renders a detail form and a multi-record grid.
        // Look for either the Add summary form (isim.m*) or the inline modify detail
        // form (issim.m* / isim.m* / pymtdet.*).
        const hasDetailForm = !!document.querySelector(
          'input#mAmount, input[name*="mAmount" i], input#mVarAcctId, input#mAcctID, input#mVarAcctId, select#mAmtType, select#mAmtInd'
        );
        if (!hasDetailForm) return false;

        // Grid rows can start with a D/C marker or with an account number.
        const rows = Array.from(document.querySelectorAll('table tr, tr[class*="searclist"]'));
        const hasData = rows.some((r) => {
          const tds = r.querySelectorAll('td');
          if (tds.length < 2) return false;
          const first = (tds[0].textContent || '').replace(/[\s\u00A0]+/g, '').toUpperCase();
          if (first === 'D' || first === 'C') return true;
          // HSIM modify grid uses A/c. ID as the first column.
          if (/^\d{7,}$/.test(first)) return true;
          const text = (r.textContent || '').replace(/[\s\u00A0]+/g, ' ').trim();
          if (text.length < 5) return false;
          if (/A\/c\.\s*ID|Account\s*ID/i.test(text) && tds.length <= 7) return false;
          return /\b\d{10,}\b/.test(text);
        });

        // If there is no grid (e.g. summary-only form) the detail form is enough.
        return hasData || rows.length === 0 || document.querySelector('input#isimDet_LowLimit, input#issimDet_LowLimit, #subsim_LowLimit') !== null;
      }, null, { timeout: 20000, polling: 200 });
    } catch (e) {
      console.log('waitForSiSubInstructionReady: grid/table not detected:', (e as Error).message);
    }
    await this.page.waitForTimeout(500);
  }

  /**
   * Returns the current Instruction Details record state (currPos, lowLimit and
   * checked part-tran type). Used to verify that a row selection postback completed.
   */
  async getSiPartTranState(): Promise<{ currPos: number | undefined; totalRecords: number | undefined; lowLimit: number | undefined; mPtranType: string | null; accountId: string | null }> {
    const finwFrame = this.getSiFinwFrame();
    return finwFrame.evaluate(() => {
      const table = (window as any).subsimTable || (window as any).subsim;

      // Infer the current part-tran type from the visible label text first, then radio.
      let mPtranType: string | null = null;
      const bodyText = document.body ? (document.body.innerText || '') : '';
      const labelMatch = bodyText.match(/Part\s*Transaction\s*Type\s*[:\-]?\s*(DEBIT|CREDIT|Dr\.?|Cr\.?)/i);
      if (labelMatch) {
        const t = labelMatch[1].toUpperCase();
        if (t.startsWith('D') || t === 'DR') mPtranType = 'D';
        else if (t.startsWith('C') || t === 'CR') mPtranType = 'C';
      }

      if (!mPtranType) {
        const checked = document.querySelector('input[type="radio"][name*="mPtranType"]:checked') as HTMLInputElement | null;
        const raw = checked?.value || '';
        if (raw) {
          const n = String(raw).trim().toUpperCase();
          if (n.startsWith('D')) mPtranType = 'D';
          else if (n.startsWith('C')) mPtranType = 'C';
        }
      }
      if (!mPtranType) {
        const any = Array.from(document.querySelectorAll('input[type="radio"]')).find((r) => {
          const name = (r as HTMLInputElement).name || '';
          return /ptrantype/i.test(name) && (r as HTMLInputElement).checked;
        }) as HTMLInputElement | undefined;
        if (any) {
          const n = (any.value || '').trim().toUpperCase();
          if (n.startsWith('D')) mPtranType = 'D';
          else if (n.startsWith('C')) mPtranType = 'C';
        }
      }

      // Current record account number, from the detail form fields.
      let accountId: string | null = null;
      const acctInput = document.querySelector('input#mAcctID, input#mVarAcctId, input[name*="mAcctID" i], input[name*="mVarAcctId" i]') as HTMLInputElement | null;
      accountId = acctInput?.value?.trim() || null;

      let currPos = table?.currPos;
      let totalRecords = table?.totalRecords;
      let lowLimit = table?.lowLimit;
      if (currPos == null) {
        const serial = (document.querySelector('input[name*="mSerialNum"], #mSerialNum') as HTMLInputElement)?.value;
        if (serial) {
          const llInput = document.querySelector('input[name*="Det_LowLimit"], input[name*="_LowLimit"], #isimDet_LowLimit, #issimDet_LowLimit, #subsim_LowLimit') as HTMLInputElement | null;
          const ll = parseInt(llInput?.value || '1', 10) || 1;
          currPos = parseInt(serial, 10) - ll;
          lowLimit = lowLimit ?? ll;
        }
      }

      // If the table object is missing, derive totalRecords from the visible grid rows.
      if (totalRecords == null) {
        const rows = Array.from(document.querySelectorAll('table tr, tr[class*="searclist"]'));
        let count = 0;
        for (const r of rows) {
          const tds = r.querySelectorAll('td');
          if (tds.length < 2) continue;
          const first = (tds[0].textContent || '').replace(/[\s\u00A0]+/g, '').toUpperCase();
          if (first === 'D' || first === 'C' || /^\d{7,}$/.test(first)) count++;
        }
        if (count > 0) totalRecords = count;
      }

      return { currPos, totalRecords, lowLimit, mPtranType, accountId };
    });
  }

  /**
   * Returns the visible Instruction Details data rows. Each data row has a first
   * cell that starts with D (debit) or C (credit). Used to locate the target
   * row before invoking the Finacle row-selection handler.
   */
  private async getSiGridDataRows(): Promise<{ idx: number; firstCell: string; rowText: string; accountId: string | null }[]> {
    const finwFrame = this.getSiFinwFrame();
    return finwFrame.evaluate(() => {
      const seen = new Set<string>();
      const dataRows: { idx: number; firstCell: string; rowText: string; accountId: string | null }[] = [];
      const allRows = Array.from(document.querySelectorAll('table tr, tr[class*="searclist"]')) as HTMLTableRowElement[];
      let idx = 0;
      for (const r of allRows) {
        // Ignore wrapper rows whose text comes from a nested multirecord table.
        // Counting both the wrapper and its child rows produces invalid indexes.
        if (r.querySelector('tr')) continue;
        const tds = r.querySelectorAll('td');
        if (tds.length < 2) continue;
        const first = (tds[0].textContent || '').replace(/[\s\u00A0]+/g, '').toUpperCase();
        const rowText = (r.textContent || '').replace(/[\s\u00A0]+/g, ' ').trim();
        if (rowText.length < 3) continue;

        // Skip header rows.
        if (/A\/c\.\s*ID|Account\s*ID|Part\s*Tran|Fee|Del\.|Edit|Select/i.test(rowText) && tds.length <= 7) continue;

        let accountId: string | null = null;
        let typeFlag: string | null = null;

        if (first === 'D' || first === 'C') {
          typeFlag = first;
          for (let i = 1; i < tds.length; i++) {
            const cellText = (tds[i].textContent || '').replace(/[\s\u00A0]+/g, '').trim();
            if (/^\d{7,}$/.test(cellText)) {
              accountId = cellText;
              break;
            }
          }
        } else if (/^\d{7,}$/.test(first)) {
          accountId = first;
          // In HSIM modify the type is not in the grid; callers infer it from the form.
          typeFlag = first;
        } else {
          // Some grids put the D/C marker in a later column and the account in the first.
          const cells = Array.from(tds);
          const accountCell = cells.find((c) => /^\d{7,}$/.test((c.textContent || '').replace(/[\s\u00A0]+/g, '').trim()));
          if (accountCell) {
            accountId = (accountCell.textContent || '').replace(/[\s\u00A0]+/g, '').trim();
            const typeCell = cells.find((c) => {
              const t = (c.textContent || '').replace(/[\s\u00A0]+/g, '').toUpperCase().trim();
              return t === 'D' || t === 'C' || t === 'DR' || t === 'CR' || t === 'DEBIT' || t === 'CREDIT';
            });
            if (typeCell) {
              const t = (typeCell.textContent || '').replace(/[\s\u00A0]+/g, '').toUpperCase().trim();
              typeFlag = t.startsWith('D') ? 'D' : 'C';
            }
          }
        }

        if (!accountId && !typeFlag) continue;
        const key = typeFlag || accountId
          ? `${typeFlag || ''}|${accountId || ''}`
          : rowText;
        if (seen.has(key)) continue;
        seen.add(key);
        dataRows.push({ idx: idx++, firstCell: typeFlag || accountId || first, rowText, accountId });
      }
      return dataRows;
    });
  }

  /**
   * Selects an existing part-transaction row in the HSSIM/HSIM Instruction
   * Details grid by matching its account number text. Used during Modify so
   * existing debit/credit records can be updated instead of duplicated.
   */
  async selectSiPartTranRowByAccount(accountNumber: string): Promise<boolean> {
    if (!accountNumber) return false;
    await this.waitForSiSubInstructionReady();

    // Fast path: the detail form already has this account loaded.
    let state = await this.getSiPartTranState();
    if (state.accountId === accountNumber) {
      console.log(`selectSiPartTranRowByAccount: already on account ${accountNumber}`);
      return true;
    }

    // Try to find and select the row directly from the grid.
    const rows = await this.getSiGridDataRows();
    const match = rows.find((r) => r.rowText.includes(accountNumber) || r.accountId === accountNumber);
    if (match) {
      const idx = rows.indexOf(match);
      const ok = await this.selectSiPartTranRowByIndex(idx, `account ${accountNumber}`);
      if (ok) return true;
    }

    // Fallback: walk through records using the next-record control until the account appears.
    const maxWalks = (state.totalRecords || rows.length || 5) + 1;
    for (let i = 0; i < maxWalks; i++) {
      state = await this.getSiPartTranState();
      if (state.accountId === accountNumber) {
        console.log(`selectSiPartTranRowByAccount: found ${accountNumber} after walking ${i} record(s)`);
        return true;
      }
      const advanced = await this.goToNextSiPartTran();
      if (!advanced) break;
    }

    console.log('selectSiPartTranRowByAccount: row not found for', accountNumber, 'grid rows:', rows, 'final state:', await this.getSiPartTranState());
    return false;
  }

  /**
   * Selects an existing part-transaction row in the HSSIM/HSIM Instruction
   * Details grid by its debit/credit type. Used during Modify when the account
   * number is not supplied in the test data.
   */
  async selectSiPartTranRowByType(type: 'debit' | 'credit'): Promise<boolean> {
    await this.waitForSiSubInstructionReady();
    const wanted = type === 'debit' ? 'D' : 'C';

    let state = await this.getSiPartTranState();
    console.log(`selectSiPartTranRowByType (${type}) initial state:`, state);
    if (state.mPtranType === wanted) {
      console.log(`Already on ${type} part-tran row`);
      return true;
    }

    // HSSIM stores its two legs in debit-then-credit order. Prefer the
    // multirecord position over DOM row discovery, which can include wrapper
    // rows from nested Finacle tables.
    if (state.totalRecords === 2) {
      const targetIndex = type === 'debit' ? 0 : 1;
      const ok = await this.selectSiPartTranRowByIndex(targetIndex, `type ${type} (record position)`);
      state = await this.getSiPartTranState();
      if (ok && state.mPtranType === wanted) return true;
    }

    // Try a direct grid selection first when a D/C marker is visible.
    const rows = await this.getSiGridDataRows();
    const match = rows.find((r) => r.firstCell === wanted);
    if (match) {
      const idx = rows.indexOf(match);
      const ok = await this.selectSiPartTranRowByIndex(idx, `type ${type}`);
      state = await this.getSiPartTranState();
      if (ok && state.mPtranType === wanted) return true;
    }

    // Fallback: walk through records using the next-record control.
    const maxWalks = (state.totalRecords || rows.length || 5) + 1;
    for (let i = 0; i < maxWalks; i++) {
      state = await this.getSiPartTranState();
      if (state.mPtranType === wanted) {
        console.log(`selectSiPartTranRowByType (${type}): found after walking ${i} record(s)`);
        return true;
      }
      const advanced = await this.goToNextSiPartTran();
      if (!advanced) break;
    }

    console.log(`selectSiPartTranRowByType (${type}): target row not found in grid. final state:`, await this.getSiPartTranState());
    return false;
  }

  /**
   * Common helper: selects the Instruction Details grid row at the given index by
   * invoking the same Finacle handler the row click does, and waits for the
   * postback to load the selected record. Falls back to a direct cell click.
   */
  private async selectSiPartTranRowByIndex(idx: number, reason: string): Promise<boolean> {
    const finwFrame = this.getSiFinwFrame();

    let state = await this.getSiPartTranState();
    const lowLimit = state.lowLimit ?? 1;
    const targetMrhPos = (lowLimit - 1) + idx;
    if (state.currPos === targetMrhPos) {
      console.log(`selectSiPartTranRowByIndex: already on mrhPos ${targetMrhPos}`);
      return true;
    }

    console.log(`selectSiPartTranRowByIndex: selecting data row ${idx} -> mrhPos ${targetMrhPos} (${reason})`);

    const tryApi = async (): Promise<boolean> => {
      const navPromise = finwFrame.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).catch((e) => {
        console.log(`selectSiPartTranRowByIndex row ${idx} waitForNavigation:`, (e as Error).message);
        return null;
      });
      const result = await finwFrame.evaluate((mrhPos) => {
        const table = (window as any).subsimTable || (window as any).subsim;
        if (!table) return { error: 'subsimTable not found' };
        if (typeof table.onRowSelectionChanged !== 'function') return { error: 'onRowSelectionChanged not a function' };
        table.onRowSelectionChanged(mrhPos);
        return { ok: true, mrhPos };
      }, targetMrhPos);
      await navPromise;
      await this.page.waitForTimeout(1500);
      state = await this.getSiPartTranState();
      console.log(`selectSiPartTranRowByIndex row ${idx} API result:`, state, result);
      return state.currPos === targetMrhPos;
    };

    const tryCellClick = async (): Promise<boolean> => {
      console.log(`selectSiPartTranRowByIndex: falling back to direct row cell click for idx ${idx}`);
      const clicked = await finwFrame.evaluate((dataIdx) => {
        const allRows = Array.from(document.querySelectorAll('table tr, tr[class*="searclist"]'));
        const dataRows = allRows.filter((r) => {
          const tds = r.querySelectorAll('td');
          if (tds.length < 2) return false;
          const first = (tds[0].textContent || '').replace(/[\s\u00A0]+/g, '').toUpperCase();
          if (first === 'D' || first === 'C') return true;
          if (/^\d{7,}$/.test(first)) return true;
          const text = (r.textContent || '').replace(/[\s\u00A0]+/g, ' ').trim();
          if (/A\/c\.\s*ID|Account\s*ID|Part\s*Tran|Fee|Del\.|Edit|Select/i.test(text) && tds.length <= 7) return false;
          return /\b\d{10,}\b/.test(text);
        });
        const target = dataRows[dataIdx] as HTMLTableRowElement | undefined;
        if (!target) return false;
        const cell = target.cells[0] as HTMLElement | undefined;
        if (!cell) return false;
        cell.click();
        cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return true;
      }, idx);
      if (!clicked) return false;
      await this.page.waitForTimeout(2500);
      state = await this.getSiPartTranState();
      console.log(`selectSiPartTranRowByIndex row ${idx} after cell click:`, state);
      return state.currPos === targetMrhPos;
    };

    if (await tryApi()) return true;
    if (await tryCellClick()) return true;

    console.log(`selectSiPartTranRowByIndex: failed to select row ${idx}`);
    return false;
  }

  /**
   * Clicks the first visible Update / Validate / Save / Confirm button in the
   * part-transaction form area after an existing row has been edited.
   */
  async clickSiUpdatePartTran(): Promise<string | null> {
    const finwFrame = this.getSiFinwFrame();
    const navPromise = finwFrame.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => null);
    const result = await finwFrame.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, input[type="image"], a')) as HTMLElement[];
      // Prefer Accept/Submit for modify, then Validate/Update/Save/Confirm.
      const ordered = ['accept', 'submit', 'validate', 'update', 'save', 'confirm'];
      for (const want of ordered) {
        const target = buttons.find(b => {
          const text = ((b as HTMLInputElement).value || b.textContent || b.getAttribute('title') || b.getAttribute('alt') || '').toLowerCase();
          return text.includes(want);
        });
        if (target && target.offsetParent !== null) {
          target.scrollIntoView({ block: 'center', inline: 'center' });
          target.click();
          target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          return (target as HTMLInputElement).value || target.textContent || want;
        }
      }
      return null;
    });
    const resp = await navPromise;
    await this.page.waitForTimeout(resp ? 2500 : 1500);
    console.log('clickSiUpdatePartTran:', result, resp ? '(navigation detected)' : '');
    return result;
  }

  async goToNextSiPartTran(): Promise<boolean> {
    const finwFrame = this.getSiFinwFrame();
    const before = await this.getSiPartTranState();
    const navPromise = finwFrame.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => null);
    const result = await finwFrame.evaluate(() => {
      const table = (window as any).subsimTable || (window as any).subsim;
      const nextImg = document.querySelector('img#subsim_NextRec, img[name="subsim_NextRec"], img[alt*="next record" i], img[alt*="next" i]') as HTMLElement | null;
      if (nextImg) {
        nextImg.click();
        nextImg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return 'nextImg click';
      }
      if (table && typeof table.onNextRec === 'function') {
        // Finacle's handler expects `this.multiRecTable`; calling it directly
        // on the table makes `multiRecTable` undefined.
        table.onNextRec.call({ multiRecTable: table });
        return 'subsimTable.onNextRec with handler context';
      }
      const nextBtn = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, a')).find((b) => {
        const text = ((b as HTMLInputElement).value || b.textContent || b.getAttribute('title') || b.getAttribute('alt') || '').toLowerCase();
        return text.includes('next') && !text.includes('finacle');
      }) as HTMLElement | undefined;
      if (nextBtn) {
        nextBtn.click();
        return 'next button click';
      }
      return null;
    });
    await navPromise;
    await this.page.waitForTimeout(result ? 2000 : 1500);

    const after = await this.getSiPartTranState();
    const advanced = before.currPos !== after.currPos || before.mPtranType !== after.mPtranType || before.accountId !== after.accountId;
    console.log('goToNextSiPartTran:', result, 'before:', before, 'after:', after, advanced ? '(advanced)' : '(no change)');
    return advanced;
  }

  async goToPreviousSiPartTran(): Promise<boolean> {
    const finwFrame = this.getSiFinwFrame();
    const before = await this.getSiPartTranState();
    const navPromise = finwFrame.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => null);
    const result = await finwFrame.evaluate(() => {
      const table = (window as any).subsimTable || (window as any).subsim;
      const prevImg = document.querySelector('img#subsim_PrevRec, img[name="subsim_PrevRec"], img[alt*="previous record" i], img[alt*="prev" i]') as HTMLElement | null;
      if (prevImg) {
        prevImg.click();
        prevImg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return 'prevImg click';
      }
      if (table && typeof table.onPrevRec === 'function') {
        table.onPrevRec.call({ multiRecTable: table });
        return 'subsimTable.onPrevRec with handler context';
      }
      const prevBtn = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button, a')).find((b) => {
        const text = ((b as HTMLInputElement).value || b.textContent || b.getAttribute('title') || b.getAttribute('alt') || '').toLowerCase();
        return text.includes('prev') && !text.includes('finacle');
      }) as HTMLElement | undefined;
      if (prevBtn) {
        prevBtn.click();
        return 'prev button click';
      }
      return null;
    });
    await navPromise;
    await this.page.waitForTimeout(result ? 2000 : 1500);
    const after = await this.getSiPartTranState();
    const advanced = before.currPos !== after.currPos || before.mPtranType !== after.mPtranType || before.accountId !== after.accountId;
    console.log('goToPreviousSiPartTran:', result, 'before:', before, 'after:', after, advanced ? '(advanced)' : '(no change)');
    return advanced;
  }

  async clickSiViewAudit(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const auditBtn = finwFrame.locator('#Audit, input[type="button"][value*="View Audit" i], input[type="button"][onclick*="showaudit" i]').first();
    try {
      if (await auditBtn.count() > 0 && await auditBtn.isVisible().catch(() => false)) {
        await auditBtn.click({ timeout: 15000 });
        console.log('clickSiViewAudit: clicked View Audit button');
        await this.page.waitForTimeout(2000);
        return;
      }
    } catch (e) { console.log('clickSiViewAudit direct locator failed:', e); }

    const result = await finwFrame.evaluate(() => {
      const el = document.getElementById('Audit') as HTMLInputElement | null;
      if (el) {
        el.click();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return 'clicked View Audit via JS';
      }
      return null;
    });
    console.log('clickSiViewAudit:', result);
    await this.page.waitForTimeout(2000);
  }

  async clickSiBackButton(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const backBtn = finwFrame.locator('#Back, input[type="button"][value*="Back" i], button:has-text("Back"), input[type="button"][onclick*="back" i]').first();
    try {
      if (await backBtn.count() > 0 && await backBtn.isVisible().catch(() => false)) {
        await backBtn.click({ timeout: 15000 });
        console.log('clickSiBackButton: clicked Back button');
        await this.page.waitForTimeout(2000);
        return;
      }
    } catch (e) { console.log('clickSiBackButton direct locator failed:', e); }

    const result = await finwFrame.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll<HTMLElement>('input[type="button"], input[type="submit"], button'));
      const visibleBacks = buttons.filter((b) => {
        const text = ((b as HTMLInputElement).value || b.textContent || '').trim().toLowerCase();
        return text === 'back' && (b as HTMLElement).offsetParent !== null;
      });
      if (visibleBacks.length > 0) {
        const back = visibleBacks[visibleBacks.length - 1];
        back.scrollIntoView({ block: 'center', inline: 'center' });
        (back as HTMLElement).click();
        (back as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return 'clicked Back via JS';
      }
      return null;
    });
    console.log('clickSiBackButton:', result);
    await this.page.waitForTimeout(2000);
  }

  async removeSiRequiredValidation(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const result = await finwFrame.evaluate(() => {
      let count = 0;

      // Strip HTML5/ARIA required flags from every visible form field.
      const inputs = Array.from(document.querySelectorAll('input, select, textarea')) as HTMLElement[];
      inputs.forEach(el => {
        const input = el as HTMLInputElement;
        if (input.hasAttribute('required')) { input.removeAttribute('required'); count++; }
        if (el.getAttribute('aria-required') === 'true') { el.removeAttribute('aria-required'); count++; }
      });

      // Remove the blank part-transaction entry row (it contains mAmtType etc.).
      // Only remove it when the row has no account/amount data, so a filled current
      // record that has not yet been added is not accidentally discarded.
      const amtType = document.querySelector('select[name*="mAmtType" i], #mAmtType, select[name="issim.mAmtType"]') as HTMLSelectElement | null;
      let rowRemoved = 0;
      if (amtType) {
        const row = amtType.closest('tr');
        if (row) {
          const acctId = row.querySelector('input[name*="mAcctID" i], #mAcctID, input[name="issim.mAcctID"]') as HTMLInputElement | null;
          const amount = row.querySelector('input[name*="mAmount" i], #mAmount, input[name="issim.mAmount"]') as HTMLInputElement | null;
          const isEmpty = (!acctId || !acctId.value.trim()) && (!amount || !amount.value.trim());
          if (isEmpty) { row.remove(); rowRemoved = 1; }
        }
      }

      return `Removed required from ${count} element(s); removed ${rowRemoved} empty part-tran row`;
    });
    console.log('removeSiRequiredValidation:', result);
    await this.page.waitForTimeout(500);
  }

  async enterSiSerialNumber(value: string): Promise<void> {
    if (!value) {
      console.log('No Standing Instructions Srl. No. provided, skipping');
      return;
    }
    const candidates = [
      'mSrlNo',
      'issim.mSrlNo',
      'mSiSrlNo',
      'standingInstructionSrlNo',
      'standingInstructionSerialNo',
      'siSrlNo',
      'mSiSerialNo',
      'srlNo',
      'siSerialNumber',
    ];
    return this.setSiText(candidates, value, 'Standing Instructions Srl. No.');
  }

  async getGeneratedSiNumber(): Promise<string | null> {
    // First try the status/alert text, which usually contains the success phrase.
    const status = await this.getStatusMessage();
    const statusMatch = status?.match(/\b(NU\d{3,})\b/);
    if (statusMatch) return statusMatch[1].trim();

    // Fall back to scanning page text, but only accept an SI number that
    // appears near an "added"/"successfully" message to avoid matching existing
    // inquiry rows.
    for (const p of this.page.context().pages()) {
      if (p.isClosed()) continue;
      for (const frame of p.frames()) {
        const body = await frame.locator('body').innerText().catch(() => '');
        const text = body.replace(/\s+/g, ' ');
        const addedContext = /(?:added|created|generated|successfully)/i.test(text);
        if (!addedContext) continue;
        const match = text.match(/Standing\s+Instruction#?\s*([A-Z]{2,}\d{3,})/i) ||
                      text.match(/SI\s*(?:Serial|Number|No|#)?\s*[:=]?\s*([A-Z]{2,}\d{3,})/i) ||
                      text.match(/\b(NU\d{3,})\b/);
        if (match) return match[1].trim();
      }
    }
    return null;
  }

  async setSiSolId(value: string): Promise<void> {
    return this.setSiText(['solID', 'solId', 'soleId'], value, 'Sol Id');
  }

  async setSiCifId(value: string): Promise<void> {
    return this.setSiText(['cifID', 'cifId', 'debitCifId', 'drCifId', 'cifIdDr'], value, 'Debit CIF id');
  }

  async setSiNextExecutionDate(value: string): Promise<void> {
    return this.fillSiDate(['nextExecDate_ui', 'nextExecnDate_ui', 'nextExecutionDate_ui', 'startDate_ui'], value, 'Next execution date');
  }

  async setSiAcceptanceEvent(value: string): Promise<void> {
    return this.setSiText(['acceptanceEvt', 'acceptanceEvent', 'accptEvent', 'feeAcceptEvent'], value, 'Acceptance event');
  }

  async setSiHeaderDebitAccountId(value: string): Promise<void> {
    // The visible label cell is "Debit A/c. ID"; use the exact text so fillByLabel can find it.
    return this.setSiText(['drAcctID', 'drAcctId', 'debitAcctId', 'feeDrAcctId'], value, 'Debit A/c. ID');
  }

  async setSiPartAccountId(value: string): Promise<void> {
    if (!value || String(value).trim() === '') {
      console.log('No part-tran A/c. ID provided, skipping');
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const candidates = ['mAcctID', 'issim.mAcctID', 'isim.mAcctID', 'mVarAcctNum', 'issim.mVarAcctNum', 'mVarAcctId', 'isim.mVarAcctId', 'varAcctId', 'mAcctId', 'acctID', 'accountId', 'partTranAccountId', 'acctId', 'pymtdet.acctId', 'pymtdet.accountId'];
    for (const id of candidates) {
      const locators = [
        finwFrame.locator(`#${id}`).first(),
        finwFrame.locator(`[name="${id}"]`).first(),
        finwFrame.locator(`input[name*="${id}" i]`).first(),
        finwFrame.locator(`input[id*="${id}" i]`).first(),
      ];
      for (const loc of locators) {
        try {
          if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
            // Some part-tran account inputs are protected; enable them before filling.
            const realId = await loc.evaluate(el => (el as HTMLElement).id || (el as HTMLElement).getAttribute('name') || '');
            await finwFrame.evaluate((targetId: string) => {
              const el = document.getElementById(targetId) || document.querySelector(`[name="${targetId}"]`) as HTMLInputElement | null;
              if (el) {
                el.removeAttribute('readonly');
                el.removeAttribute('disabled');
                (el as HTMLElement).style.display = '';
                (el as HTMLElement).style.visibility = 'visible';
              }
            }, realId);
            await loc.click({ clickCount: 3 });
            await loc.fill(value);
            await loc.press('Tab').catch(() => {});
            await this.page.waitForTimeout(1000);
            console.log(`Set part-tran A/c. ID (${realId}) = ${value}`);
            return;
          }
        } catch (e) { /* try next candidate */ }
      }
    }
    console.log(`Could not set part-tran A/c. ID = ${value}`);
  }

  // ===== Generic SI field fillers for data-driven Header / Instruction Details fields =====

  async setSiRadioByLabel(label: string, value: string): Promise<void> {
    if (!value || String(value).trim().toLowerCase() === 'none') {
      console.log(`No value provided for radio ${label}, skipping`);
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const result = await finwFrame.evaluate(({ labelText, val }) => {
      const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const labelNorm = normalize(labelText);
      const valNorm = normalize(val);
      const cells = Array.from(document.querySelectorAll('td, th, label')) as HTMLElement[];
      const labelCell = cells.find(el => {
        const t = normalize(el.textContent?.trim() || '');
        return t.length > 0 && (t === labelNorm || t.startsWith(labelNorm));
      });
      if (!labelCell) return `Radio label not found: ${labelText}`;
      const row = labelCell.closest('tr') || labelCell.parentElement;
      const radios = Array.from((row || document).querySelectorAll('input[type="radio"]')) as HTMLInputElement[];

      const matchesText = (text: string) => {
        const t = normalize(text);
        if (t.length === 0) return false;
        return t === valNorm || t.startsWith(valNorm) || valNorm.startsWith(t);
      };

      const target = radios.find(r => {
        const v = normalize(r.value || '');
        const title = normalize(r.getAttribute('title') || '');
        const parentText = normalize(r.parentElement?.textContent || '');
        const nextText = normalize((r.nextSibling as any)?.textContent || '') || normalize(r.nextElementSibling?.textContent || '');
        const assocLabel = r.id ? document.querySelector(`label[for="${r.id}"]`) : null;
        const assocText = normalize(assocLabel?.textContent || '');
        return matchesText(v) || matchesText(title) || matchesText(nextText) || matchesText(assocText) || matchesText(parentText);
      });
      if (!target) return `Radio value not found: ${val} for label ${labelText}`;
      target.checked = true;
      target.click();
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
      return `Selected radio ${target.name || target.id} = ${target.value}`;
    }, { labelText: label, val: value });
    console.log('setSiRadioByLabel:', result);
    await this.page.waitForTimeout(500);
  }

  async setSiCheckbox(label: string, value: string): Promise<void> {
    if (!value) {
      console.log(`No value provided for checkbox ${label}, skipping`);
      return;
    }
    const finwFrame = this.getSiFinwFrame();
    const result = await finwFrame.evaluate(({ labelText, val }) => {
      const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const labelNorm = normalize(labelText);
      const wantChecked = /^(y|yes|true|checked|1)$/i.test(String(val).trim());
      const cells = Array.from(document.querySelectorAll('td, th, label')) as HTMLElement[];
      const labelCell = cells.find(el => {
        const t = normalize(el.textContent?.trim() || '');
        return t.length > 0 && (t === labelNorm || t.startsWith(labelNorm));
      });
      if (!labelCell) return `Checkbox label not found: ${labelText}`;
      let checkbox: HTMLInputElement | null = null;
      const labelEl = labelCell as HTMLLabelElement;
      if (labelEl.htmlFor) checkbox = document.getElementById(labelEl.htmlFor) as HTMLInputElement | null;
      if (!checkbox) checkbox = labelCell.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      if (!checkbox) {
        const row = labelCell.closest('tr') || labelCell.parentElement;
        checkbox = (row || document).querySelector('input[type="checkbox"]') as HTMLInputElement | null;
      }
      if (!checkbox) return `Checkbox input not found for: ${labelText}`;
      checkbox.checked = wantChecked;
      checkbox.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
      return `Set checkbox ${checkbox.name || checkbox.id} = ${wantChecked}`;
    }, { labelText: label, val: value });
    console.log('setSiCheckbox:', result);
    await this.page.waitForTimeout(500);
  }

  async fillSiDateByLabel(label: string, value: string): Promise<void> {
    if (!value) return;
    const ok = await this.fillByLabel(label, value).catch(() => false);
    if (ok) {
      console.log(`Set date by label ${label} = ${value}`);
      await this.page.waitForTimeout(500);
      return;
    }
    const base = label.toLowerCase().replace(/[^a-z0-9]/g, '');
    await this.fillSiDate([`${base}_ui`, `${base}Date_ui`, base, `${base}Date`], value, label);
  }

  async setSiDropdownByLabel(label: string, value: string): Promise<void> {
    if (!value || value.toLowerCase() === 'select') {
      console.log(`No value provided for dropdown ${label}, skipping`);
      return;
    }
    await this.selectOptionByLabel(label, value);
    await this.page.waitForTimeout(500);
  }

  // ------------------------------------------------------------------
  // HSIM standing-instruction helpers
  // ------------------------------------------------------------------

  async openSiPartTranDetails(): Promise<void> {
    const finwFrame = this.getSiFinwFrame();
    const link = finwFrame.locator('a#sLnk8, a[href*="fnLnkTranDtls"], a[href*="fnLnkTranDtls()"], a:has-text("Click here")').first();
    if ((await link.count()) === 0) {
      console.log('Part Transaction Details "Click here" link not found');
      return;
    }
    const navPromise = finwFrame.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => null);
    try {
      await link.click({ timeout: 10000, force: true });
    } catch (e) {
      console.log('openSiPartTranDetails: click failed:', e);
      return;
    }
    const resp = await navPromise;
    await this.page.waitForTimeout(resp ? 1500 : 3000);
    console.log('Clicked Part Transaction Details "Click here" link');
  }

  async fillSiPartTranDetail(data: {
    accountId: string;
    amountType: string;
    amount: string | number;
    intent: string | number;
    particulars: string;
    collectFee: string;
    advancePayment: string;
  }): Promise<void> {
    await this.setSiPartAccountId(data.accountId);
    await this.setSiDropdownByLabel('Amt. Type', data.amountType);
    // Fill the amount field. For HSIM Modify this is the same field as the Add flow's Amt.
    await this.setSiText(
      ['mAmount', 'issim.mAmount', 'isim.mAmount', 'amount', 'amt', 'pymtdet.amount', 'pymtdet.amt', 'pymtdet.percentage', 'tranAmt', 'percentage', 'mVarAmtMultiples'],
      String(data.amount),
      'Amt.'
    );
    await this.setSiText(
      ['mIntent', 'issim.mIntent', 'isim.mIntent', 'intent', 'intentCode', 'pymtdet.intentCode', 'intentRefNo'],
      String(data.intent),
      'Intent'
    );
    await this.setSiText(
      ['mPrcls', 'issim.mPrcls', 'isim.mPrcls', 'particulars', 'particularsCode', 'tranParticulars', 'pymtdet.tranParticulars'],
      data.particulars,
      'Particulars'
    );
    await this.setSiRadioByLabel('Collect Fee', data.collectFee);
    await this.setSiRadioByLabel('Advance Payment', data.advancePayment);
  }

  async fillSiSubInstructionRow(data: {
    amountIndicator: string;
    partTranType?: 'Dr' | 'Cr' | 'Debit' | 'Credit' | 'debit' | 'credit' | 'D' | 'C' | string;
    partTransactionType?: string;
    currency: string;
    fixedAmount: string | number;
  }): Promise<void> {
    await this.setSiDropdownByLabel('Amt. Indicator', data.amountIndicator);

    const rawType = String(data.partTransactionType || data.partTranType || '').trim();
    const isDebit = /^d(r\.?|ebit)?$/i.test(rawType) || rawType.toUpperCase() === 'D';
    const isCredit = /^c(r\.?|redit)?$/i.test(rawType) || rawType.toUpperCase() === 'C';
    if (isDebit || isCredit) {
      await this.setSiPartTranType(isDebit ? 'debit' : 'credit');
    } else {
      console.log(`Part transaction type '${rawType}' not recognized; skipping`);
    }

    await this.setSiText([], data.currency, 'CCY');
    await this.setSiText([], String(data.fixedAmount), 'Fixed Amt');
  }

  async clickSiAdd(): Promise<void> {
    await this.clickButtonByText('Add');
    await this.page.waitForTimeout(2000);
  }

  async isOnSiInstructionDetails(): Promise<boolean> {
    const finwFrame = this.getSiFinwFrame();
    const url = finwFrame.url() || '';
    if (/(isim|issim)/i.test(url) && !/gssim/i.test(url) && !/lsim/i.test(url)) return true;
    const hasForm = await finwFrame.evaluate(
      () => !!document.querySelector('input#mAmount, input[name*="mAmount" i], input#mVarAcctId, input#mAcctID, select#mAmtType, select#mAmtInd')
    );
    return hasForm;
  }

  async isOnSiSubInstructionList(): Promise<boolean> {
    const finwFrame = this.getSiFinwFrame();
    const url = finwFrame.url() || '';
    if (/lsim/i.test(url) && !/gssim/i.test(url) && !/(isim|issim)/i.test(url)) return true;
    const hasSubmit = await finwFrame.evaluate(
      () => !!document.querySelector('input[type="submit"][value="Submit" i], input[type="button"][value="Submit" i], #Submit')
    );
    return hasSubmit;
  }

  async clickHsimAccept(): Promise<void> {
    await this.clickButtonByText('Accept');
    await this.page.waitForTimeout(3000);
  }
}

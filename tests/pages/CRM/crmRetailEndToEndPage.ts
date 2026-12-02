import { Page, Dialog, Locator, Frame } from '@playwright/test';
import { AppConfig, CRM_TEST_DATA } from '../../config/crmTestData';
import { CrmEndToEndPage } from './crmEndToEndPage';

export class CrmRetailEndToEndPage extends CrmEndToEndPage {
  private TD = CRM_TEST_DATA.retail.endToEnd;

  // Track whether the official #submitBut (which invokes selectProcess()) has already been
  // triggered by submitForm(), so handleProcessSelection() does not invoke it again.
  private _submitButTriggered = false;

  // Dynamic field info discovered at runtime
  private nationalityCode = '';
  private nationalityDisplay = '';
  private nationalityLovBtn = '';
  private maritalStatusField = '';
  private empTypeField = '';
  private grossIncomeField = '';
  private demoCurrencyField = '';
  private monthlyExpenseField = '';
  private incomeTypeField = '';

  // Workbook values for some LOV fields are display text but the CRM UI/server
  // needs the internal code. Setting code + display directly without firing the
  // LOV validation prevents Finacle from appending a * postfix.
  private retailLovValueMap: Record<string, Record<string, { code: string; display: string }>> = {
    // Customer Type and City of Birth are driven by the CRM sheet values directly;
    // no internal LOV codes are hardcoded here.
    chargeLevelCode: { CLARIEN: { code: 'CLARIEN', display: 'CLARIEN' } },
    title: {
      MR: { code: 'MR', display: 'MR' },
      MRS: { code: 'MRS', display: 'MRS' },
      MS: { code: 'MS', display: 'MS' },
      DR: { code: 'DR', display: 'DR' }
    }
  };

  constructor(page: Page, config: AppConfig, lastDialogMessages: string[]) {
    super(page, config, lastDialogMessages);
  }

  // ==================== RETAIL-SPECIFIC FRAME HELPERS ====================
  private getDemoFrame(): any {
    const page = this.workingPage;
    if (this.accountFrame) {
      try { if (!this.accountFrame.isDetached?.() && /DemographicMod_det|MainDemographicDetForm/i.test(this.accountFrame.url())) return this.accountFrame; } catch (_) {}
    }
    for (const f of page.frames()) {
      try { if (f.name() === 'formDispFrame' && /DemographicMod_det|MainDemographicDetForm/i.test(f.url())) return f; } catch (_) {}
    }
    const fdf = page.frame({ name: 'formDispFrame' });
    if (fdf) return fdf;
    return this.accountFrame;
  }

  /**
   * Find all visible CRM content frames (IFrmtab*, formDispFrame, module frames).
   * These are the frames that can host the tab bar and are candidates for tab clicks.
   */
  private async findVisibleContentFrames(page: Page): Promise<any[]> {
    const isContentFrame = (f: any): boolean => {
      try {
        if (f.isDetached()) return false;
        const u = String(f.url?.() || '').toLowerCase();
        const n = String(f.name?.() || '').toLowerCase();
        if (u.includes('lookup') || u.includes('lookupforcategory') || u.includes('processselection') ||
            u.includes('relationshipmaintenance') || u.includes('rmmaint') || u.includes('concessionselection') ||
            u.includes('corprelbankdet') || u.includes('blank') || u.includes('sso')) return false;
        if (n.startsWith('ifrmtab') || n === 'formdispframe' || n === 'dataareafrm') return true;
        if (u.includes('buttonfrm') || u.includes('functionmain') || u.includes('coreserver') || u.includes('leftmenu')) return false;
        const fragments = ['accountmod_det', 'account_det', 'mainaccountdetform', 'demographicmod_det',
          'maindemographicdetform', 'psychographicmod_det', 'mainpsychographicdetform', 'retailtf_det',
          'maintfdetform', 'cifmod_det', 'relbanksmodlist', 'mod_det', 'detform', 'wizard', 'cif'];
        return fragments.some(s => u.includes(s));
      } catch (_) { return false; }
    };

    const isVisibleContentFrame = async (f: any): Promise<boolean> => {
      try {
        return await f.evaluate(() => {
          const isVisibleFrame = (w: Window): boolean => {
            if (w === w.top) return true;
            const fe = w.frameElement as HTMLElement;
            if (!fe) return true;
            const style = window.getComputedStyle(fe);
            const r = fe.getBoundingClientRect();
            if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0' || r.width === 0 || r.height === 0) return false;
            return isVisibleFrame(w.parent);
          };
          if (!isVisibleFrame(window)) return false;
          const body = document.body;
          return !!(body && body.getBoundingClientRect().width > 0 && body.getBoundingClientRect().height > 0);
        });
      } catch (_) { return false; }
    };

    const frames: any[] = [];
    for (const f of page.frames()) {
      if (isContentFrame(f) && await isVisibleContentFrame(f)) frames.push(f);
    }
    return frames;
  }

  private async findActiveFormDispFrame(page: Page, urlPattern: RegExp, fieldSelector?: string): Promise<any | null> {
    for (let attempt = 0; attempt < 30; attempt++) {
      // CRM uses both 'formDispFrame' and tab-specific names like IFrmtab0..4.
      // Prefer the server-bound formDispFrame over wrapper IFrmtab* frames.
      const frames = page.frames().filter(f => {
        try {
          const n = String(f.name?.() || '');
          const u = String(f.url?.() || '');
          return !f.isDetached() && urlPattern.test(u) && !u.toLowerCase().includes('lookup');
        } catch (_) { return false; }
      });
      frames.sort((a, b) => {
        const an = String(a.name?.() || '').toLowerCase();
        const bn = String(b.name?.() || '').toLowerCase();
        if (an === 'formdispframe' && bn !== 'formdispframe') return -1;
        if (bn === 'formdispframe' && an !== 'formdispframe') return 1;
        return 0;
      });
      for (const f of frames) {
        try {
          const ok = await f.evaluate((sel: string) => {
            const isVisibleFrame = (w: Window): boolean => {
              if (w === w.top) return true;
              const fe = w.frameElement as HTMLElement;
              if (!fe) return true;
              const style = window.getComputedStyle(fe);
              const r = fe.getBoundingClientRect();
              if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0' || r.width === 0 || r.height === 0) return false;
              return isVisibleFrame(w.parent);
            };
            if (!isVisibleFrame(window)) return false;
            const body = document.body;
            if (!body || body.getBoundingClientRect().width === 0 || body.getBoundingClientRect().height === 0) return false;
            if (!sel) return true;
            const el = document.querySelector(sel) as HTMLElement;
            return !!(el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
          }, fieldSelector || '');
          if (ok) return f;
        } catch (_) {}
      }
      await page.waitForTimeout(300);
    }
    return null;
  }

  /**
   * Activate a top-level CRM wizard tab (e.g. tpageCont0, tpageCont1, tpageCont6).
   * The tab bar can live inside any visible CRM content frame (formDispFrame, IFrmtab*,
   * module frames). We try all visible content frames, attempt showTabFortabDemoForm,
   * common tab IDs and text fallbacks, then wait for the matching active form to become
   * visible and contain the expected fields.
   */
  private async activateWizardTab(tabId: string, urlPattern: RegExp, fieldSelector?: string): Promise<any | null> {
    const page = this.workingPage;

    const clickTabInFrame = async (f: any): Promise<string> => {
      try {
        return await f.evaluate((id: string) => {
          const fn = (window as any).showTabFortabDemoForm;
          if (typeof fn === 'function') { try { fn(id); return 'function'; } catch (_) {} }

          const m = id.match(/^tpageCont(\d+)$/i);
          const num = m ? m[1] : '';
          const candidates: string[] = [];
          const prefixes = ['td_', 'tab_', '', 'td_lbl', 'tab_lbl'];
          for (const p of prefixes) candidates.push(p + id);
          if (num) {
            candidates.push(`tab${num}`, `td_tab${num}`, `tab_${num}`, `td_${num}`, `tpageCont${num}`);
          }

          for (const cid of candidates) {
            const el = document.getElementById(cid);
            if (!el) continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            (el as HTMLElement).click();
            return cid;
          }

          // Fallback: click by text for known tabs.
          const all = Array.from(document.querySelectorAll('a, td, span, div, li, button, input[type="button"]')) as HTMLElement[];
          const target = id.toLowerCase();
          for (const el of all) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const t = (el.innerText || el.getAttribute('value') || el.textContent || '').trim().toLowerCase();
            if (!t || t.length > 40 || /function|var |if\s*\(/.test(t)) continue;
            if (t === target) { el.click(); return 'text:' + t; }
            if (target === 'tpagecont0' && (t === 'general' || t.startsWith('basic'))) { el.click(); return 'text:' + t; }
            if (target === 'tpagecont1' && t.includes('demographic')) { el.click(); return 'text:' + t; }
            if (target === 'tpagecont6' && t.includes('currency')) { el.click(); return 'text:' + t; }
          }
          return '';
        }, tabId);
      } catch (_) { return ''; }
    };

    for (let attempt = 0; attempt < 5; attempt++) {
      const hosts = await this.findVisibleContentFrames(page);
      // Ensure the legacy DataAreaFrm tab host is included if present.
      for (const f of page.frames()) {
        try {
          if (f.name?.() === 'DataAreaFrm' && !hosts.includes(f)) hosts.push(f);
        } catch (_) {}
      }
      for (const host of hosts) {
        const clicked = await clickTabInFrame(host);
        if (clicked) {
          try {
            const name = String(host.name?.() || '');
            const url = String(host.url?.() || '');
            console.log(`  \u2139 activateWizardTab(${tabId}) clicked ${clicked} in ${name} (${url.substring(url.lastIndexOf('/') + 1).substring(0, 60)})`);
          } catch (_) {}
          await page.waitForTimeout(this.timeouts.short3);
          const frame = await this.findActiveFormDispFrame(page, urlPattern, fieldSelector);
          if (frame) return frame;
        }
      }
      await page.waitForTimeout(this.timeouts.short);
    }
    return null;
  }

  private async clickTabByText(page: Page, text: string, exact = false): Promise<boolean> {
    for (const f of page.frames()) {
      try {
        const tab = f.getByText(text, { exact }).first();
        if (await tab.isVisible({ timeout: 1500 }).catch(() => false)) { await tab.click().catch(() => {}); return true; }
      } catch (_) {}
    }
    return false;
  }

  private async clickTabById(page: Page, id: string): Promise<boolean> {
    for (const f of page.frames()) {
      try {
        const clicked = await f.evaluate((tabId: string) => { const el = document.getElementById(tabId); if (el) { el.click(); return true; } return false; }, id).catch(() => false);
        if (clicked) return true;
      } catch (_) {}
    }
    return false;
  }

  // ==================== WORKBOOK-DRIVEN LOV HELPERS ====================

  private async getRetailAccountFrame(context: string): Promise<any> {
    // Prefer the Basic Info (General Details) form. When this is visible it means we
    // are on the General tab and can safely set Title, Segment, Sub-segment etc.
    const page = this.workingPage;
    const active = await this.findActiveFormDispFrame(
      page,
      /AccountMod_det|MainAccountDetForm|CIFMod_det/i,
      'input[name*="Cust_First_Name"], input[name*="Salutation_code"], select[name*="Gender"], select[name*="Basel"]'
    );
    if (active) {
      this.accountFrame = active;
      this.mainAccountFrame = active;
      return active;
    }
    // If the Basic Info form is not visible, fall back to whatever formDispFrame is active.
    const fallback = await this.findActiveFormDispFrame(
      page,
      /AccountMod_det|MainAccountDetForm|CIFMod_det|RetailTF_det|MainTFDetForm|DemographicMod_det|MainDemographicDetForm|PsychographicMod_det|MainPsychographicDetForm|RelBanksModList/i
    );
    if (fallback) {
      this.accountFrame = fallback;
      this.mainAccountFrame = fallback;
      return fallback;
    }
    // Fallback to the shared reacquirer if no visible formDispFrame is found.
    try { if (this.accountFrame && this.accountFrame.isDetached?.()) this.accountFrame = null; } catch (_) {}
    try { if (this.mainAccountFrame && this.mainAccountFrame.isDetached?.()) this.mainAccountFrame = null; } catch (_) {}
    await this.reacquireAccountFrame(context);
    if (!this.accountFrame) {
      for (const f of page.frames()) {
        try {
          if (f.name?.() === 'formDispFrame' && !f.isDetached?.()) {
            this.accountFrame = f;
            this.mainAccountFrame = f;
            console.log(`  ↻ Using named formDispFrame fallback (${context})`);
            return f;
          }
        } catch (_) {}
      }
    }
    return this.accountFrame;
  }

  /**
   * Ensure the General Details (Basic Info) form is the active formDispFrame before
   * any final submission or pre-submit fix. Other tabs (Employment, Income/Expense,
   * Demographic) can reload formDispFrame with a different URL, leaving the
   * mandatory Basic Info selects undetected.
   */
  private async focusGeneralTab(): Promise<void> {
    const page = this.workingPage;
    this.accountFrame = null;
    this.mainAccountFrame = null;

    // First try to find an already-visible Basic Info form.
    const generalFrame = await this.findActiveFormDispFrame(page, /AccountMod_det|MainAccountDetForm|CIFMod_det/i, 'input[name*="Cust_First_Name"], select[name*="Basel"], select[name*="BASEL"]');
    if (generalFrame) {
      this.accountFrame = generalFrame;
      this.mainAccountFrame = generalFrame;
      return;
    }

    const activatedGeneralFrame = await this.activateWizardTab(
      'tpageCont0',
      /AccountMod_det|MainAccountDetForm|CIFMod_det/i,
      'input[name*="Cust_First_Name"], select[name*="Basel"], select[name*="BASEL"]'
    );
    if (activatedGeneralFrame) {
      this.accountFrame = activatedGeneralFrame;
      this.mainAccountFrame = activatedGeneralFrame;
      return;
    }
    console.log('  ⚠ Could not activate General/Basic Info tab');
  }

  /**
   * Switch the formDispFrame to the Demographic outer tab and ensure the
   * General Details sub-tab is active.
   */
  private async focusDemographicGeneralDetailsTab(): Promise<void> {
    const page = this.workingPage;
    this.accountFrame = null;
    this.mainAccountFrame = null;

    const demoFrame = await this.activateWizardTab(
      'tpageCont1',
      /DemographicMod_det|MainDemographicDetForm/i,
      'select[name*="Marital_Status"], input[name*="Nationality"], select[name*="Basel"]'
    );
    if (!demoFrame) {
      console.log('  ⚠ Could not activate Demographic General Details tab');
      return;
    }

    // Ensure the General Details sub-tab is active inside Demographics.
    for (let attempt = 0; attempt < 3; attempt++) {
      const clicked = await demoFrame.evaluate(() => {
        for (const el of Array.from(document.querySelectorAll('a, td, span, div, li'))) {
          const t = (el.textContent || '').trim().toLowerCase();
          if (t.includes('general details')) { (el as HTMLElement).click(); return true; }
        }
        return false;
      }).catch(() => false);
      if (!clicked) await this.clickTabByText(page, 'General Details', true);
      await page.waitForTimeout(this.timeouts.short3);

      const activatedDemoFrame = await this.findActiveFormDispFrame(page, /DemographicMod_det|MainDemographicDetForm/i, 'select[name*="Marital_Status"], input[name*="Nationality"], select[name*="Basel"]');
      if (activatedDemoFrame) {
        this.accountFrame = activatedDemoFrame;
        this.mainAccountFrame = activatedDemoFrame;
        return;
      }
    }
    console.log('  ⚠ Could not activate Demographic General Details tab');
  }

  /**
   * Resolve the code/display pair for a workbook LOV field, prioritise direct code
   * entry (type the code and let CRM auto-populate the display), fall back to a popup
   * LOV lookup, and persist the resolved pair back into the workbook-driven data.
   */
  private async resolveRetailLovPair(
    frame: any,
    sectionName: string,
    baseKey: string,
    options?: { label?: string; skipPopup?: boolean; reapplyOnly?: boolean; popupOnly?: boolean }
  ): Promise<void> {
    const section = (this.TD as any)[sectionName];
    if (!section) return;

    const { codeKey, displayKey, code, display } = this.getRetailLovCodeAndDisplay(section, baseKey);
    if (!code) return;

    const label = options?.label || this.getRetailLovLabel(sectionName, baseKey);

    // The account frame can be reloaded by LOV popups or tab navigation, so always
    // work with the freshest main form reference.
    const target = await this.getRetailAccountFrame('resolveRetailLovPair') || frame;
    if (!target) return;

    // Special case: Tax Deducted at Source Table and Region are two-textbox LOVs where the
    // application auto-populates the display from the code. Type only the code
    // into the visible code textbox and let Finacle resolve the description.
    if ((baseKey === 'tdsTable' || baseKey === 'region') && !options?.popupOnly && !options?.reapplyOnly) {
      const codeSet = await this.setTwoTextboxLovByLabel(target, label, code, '').catch(() => false);
      if (codeSet) {
        await this.syncRetailLovHiddenFields(target, baseKey, label, code, '');
        await target.waitForTimeout(1000).catch(() => {});
        const resolvedDisplay = await this.readLovDisplayByLabel(target, label).catch(() => '');
        await this.syncRetailLovHiddenFields(target, baseKey, label, code, resolvedDisplay).catch(() => {});
        if (await this.isRetailLovValueSet(target, baseKey, label, code, '')) {
          this.persistRetailLovValues(section, codeKey, baseKey, displayKey, code, resolvedDisplay || code);
          console.log(`\u2713 ${label}: ${code}${resolvedDisplay ? ' / ' + resolvedDisplay : ''}`);
          return;
        }
      }
    }

    // 0a. For fields whose workbook value is display text and whose CRM code is known,
    // set the visible and hidden controls directly without firing LOV validation events.
    // This stops Finacle from appending the * postfix to the value.
    const mapped = this.resolveRetailLovDisplayToCode(baseKey, code) || this.resolveRetailLovDisplayToCode(baseKey, display);
    if (!options?.reapplyOnly && mapped) {
      const directOk = await this.setRetailLovFieldDirectly(target, sectionName, baseKey, mapped.code, mapped.display);
      if (directOk) {
        this.persistRetailLovValues(section, codeKey, baseKey, displayKey, mapped.code, mapped.display);
        console.log(`  \u2713 ${label} direct: ${mapped.code}${mapped.display ? ' / ' + mapped.display : ''}`);
        return;
      }
    }

    // 0. Skip when the correct code/display pair is already present.
    if (!options?.popupOnly && !options?.reapplyOnly && await this.isRetailLovValueSet(target, baseKey, label, code, display)) {
      this.persistRetailLovValues(section, codeKey, baseKey, displayKey, code, display);
      console.log(`  \u2713 ${label} already set: ${code}${display ? ' / ' + display : ''}`);
      return;
    }

    // Helper: type the workbook code into the Code textbox and let the CRM auto-populate
    // the Category/Display value, then back-fill the hidden Finacle variants and verify.
    const setAndVerify = async (c: string, d: string): Promise<boolean> => {
      if (!c) return false;

      // 1. Direct code entry into the first visible textbox after the label and let
      // CRM auto-populate the second (display) textbox. This avoids putting the code
      // into the Category/Display control.
      let directSet = await this.setTwoTextboxLovByLabel(target, label, c, d).catch(() => false);
      if (directSet) {
        await this.syncRetailLovHiddenFields(target, baseKey, label, c, d);
        await target.waitForTimeout(600).catch(() => {});
        if (await this.isRetailLovValueSet(target, baseKey, label, c, d)) return true;
      }

      // 2. Retail-specific base-name fallback for hidden/pi fields when the position
      // setter could not locate a matching visible control.
      const baseNames = this.getRetailLovBaseNames(baseKey, label);
      const baseSet = await this.setRetailLovByBaseNames(target, baseNames, label, c, d);
      if (baseSet) {
        await this.syncRetailLovHiddenFields(target, baseKey, label, c, d);
        await target.waitForTimeout(600).catch(() => {});
        if (await this.isRetailLovValueSet(target, baseKey, label, c, d)) return true;
      }

      // 3. Shared label setter fallback (does not open a popup).
      if (await this.setLovByLabel(target, label, c, d).catch(() => false)) {
        await this.syncRetailLovHiddenFields(target, baseKey, label, c, d);
        await target.waitForTimeout(300).catch(() => {});
        if (await this.isRetailLovValueSet(target, baseKey, label, c, d)) return true;
      }

      // 4. If no display was required, accept as long as the code itself is present.
      if (!d) {
        const current = await this.readRetailLovByBaseNames(target, baseNames);
        if (current.code.toUpperCase() === c.toUpperCase()) return true;
      }
      return false;
    };

    // 1. Try direct code entry first (no popup).
    if (!options?.popupOnly && !options?.reapplyOnly) {
      if (await setAndVerify(code, display)) {
        this.persistRetailLovValues(section, codeKey, baseKey, displayKey, code, display);
        console.log(`\u2713 ${label}: ${code}${display ? ' / ' + display : ''}`);
        return;
      }
    }

    // 2. Fallback to LOV popup to resolve the real code/display pair.
    const baseNames = this.getRetailLovBaseNames(baseKey, label);
    if (!options?.skipPopup && !options?.reapplyOnly) {
      const popupTarget = await this.getRetailAccountFrame('resolveRetailLovPair before popup') || frame;
      let buttons = await this.findLovButtonNamesByLabel(popupTarget, label).catch(() => [] as string[]);
      // Derive LOV button names from known Finacle name hints when no visible button is found.
      if (!buttons.length) {
        const nameHints = this.getRetailLovNameHints(baseKey, label);
        if (nameHints?.code?.length) {
          buttons = nameHints.code.flatMap(n => [`btnone_${n}`, `btntwo_${n}`]);
        }
      }
      if (buttons.length) {
        // When popupOnly is requested the workbook value is display text, so search the popup by display.
        const searchValue = (options?.popupOnly ? (display || code) : code).replace(/\*/g, '').trim();
        const fallback = { code: '', display: display || code, resolved: false as any };
        for (const btn of buttons) {
          const directFieldName = btn.replace(/^btnone_|^btntwo_/i, '');
          const ok = await this.selectLovValue({
            parentPage: this.workingPage,
            target: popupTarget,
            buttonName: btn,
            searchValue,
            label,
            config: this.config,
            directFieldName,
            fallback
          }).catch(() => false);
          if (ok) break;
        }
        // Reacquire the account frame after the popup closes; the CRM often reloads it.
        const afterTarget = await this.getRetailAccountFrame('resolveRetailLovPair after popup') || popupTarget;
        const current = await this.readRetailLovByBaseNames(afterTarget, baseNames);
        const originalDisplay = display || code;
        let resolvedCode = current.code || fallback.code || code;
        let resolvedDisplay = current.display || fallback.display || display || originalDisplay;
        if (!resolvedDisplay || (resolvedDisplay.toUpperCase() === resolvedCode.toUpperCase() && originalDisplay && originalDisplay.toUpperCase() !== resolvedCode.toUpperCase())) {
          resolvedDisplay = originalDisplay;
        }
        if (resolvedCode) {
          await this.setRetailLovFieldDirectly(afterTarget, sectionName, baseKey, resolvedCode, resolvedDisplay).catch(() => {});
        }
        if (await this.isRetailLovValueSet(afterTarget, baseKey, label, resolvedCode, resolvedDisplay || '')) {
          this.persistRetailLovValues(section, codeKey, baseKey, displayKey, resolvedCode, resolvedDisplay);
          console.log(`\u2713 ${label}: ${resolvedCode}${resolvedDisplay ? ' / ' + resolvedDisplay : ''}`);
          return;
        }
      }
    }

    // 3. Last-resort direct write using known Finacle name patterns and label setter.
    const finalDisplay = display || code;
    await this.setRetailLovByBaseNames(target, baseNames, label, code, finalDisplay).catch(() => {});
    await this.setLovByLabel(target, label, code, finalDisplay).catch(() => {});
    if (await this.isRetailLovValueSet(target, baseKey, label, code, display || '')) {
      this.persistRetailLovValues(section, codeKey, baseKey, displayKey, code, finalDisplay);
      console.log(`\u2713 ${label}: ${code}${display ? ' / ' + display : ''}`);
    } else {
      console.log(`\u26a0 ${label}: could not set ${code}${display ? ' / ' + display : ''}`);
    }
  }

  private async getRetailLovFieldNames(
    frame: any,
    baseKey: string,
    label: string
  ): Promise<{ code: string[]; display: string[] } | null> {
    const buttons = await this.findLovButtonNamesByLabel(frame, label).catch(() => [] as string[]);
    if (buttons.length) {
      const base = buttons[0].replace(/^btnone_|^btntwo_/i, '');
      return { code: this.expandLovCodeNames(base), display: this.expandLovCatNames(base) };
    }
    const hints = this.getRetailLovNameHints(baseKey, label);
    if (hints) return { code: hints.code, display: hints.cat };
    // Dynamic fallback: inspect the DOM near the label and derive names from the
    // actual code and display inputs present in the row. Iterate all candidate
    // labels so a section header is not chosen over the real field label.
    return frame.evaluate((args: { label: string }) => {
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
      const labelNorm = normalize(args.label);
      const labelEls = Array.from(document.querySelectorAll('label, td, th, div, span, p'))
        .filter(el => {
          const t = normalize((el as HTMLElement).innerText || el.textContent);
          return t === labelNorm || (t.includes(labelNorm) && t.length < labelNorm.length + 15);
        }) as HTMLElement[];
      const expand = (base: string) => {
        const out = new Set<string>();
        out.add(base);
        out.add(`3_${base}`);
        out.add(`h_${base}`);
        out.add(`H_${base}`);
        return [...out];
      };
      const allCode: string[] = [];
      const allDisplay: string[] = [];
      for (const labelEl of labelEls) {
        const row = labelEl.closest('tr, td, div, li, fieldset, form') || labelEl.parentElement;
        if (!row) continue;
        const codeNames: string[] = [];
        const displayNames: string[] = [];
        for (const inp of Array.from(row.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
          const n = (inp.name || '').toLowerCase();
          if (!n || n.startsWith('btn') || n.startsWith('btntwo_') || n.startsWith('pi_') || n.includes('wizard') || n.includes('hash')) continue;
          if (n.startsWith('cat_') || n.startsWith('cat')) displayNames.push(inp.name);
          else codeNames.push(inp.name);
        }
        if (codeNames.length || displayNames.length) {
          allCode.push(...codeNames.flatMap(n => expand(n)));
          allDisplay.push(...displayNames.flatMap(n => expand(n)));
        }
      }
      if (!allCode.length && !allDisplay.length) return null;
      return { code: [...new Set(allCode)], display: [...new Set(allDisplay)] };
    }, { label }).catch(() => null);
  }

  private async readRetailLovCodeAndDisplay(
    frame: any,
    baseKey: string,
    label: string,
    expectedCode?: string,
    expectedDisplay?: string
  ): Promise<{ code: string; display: string }> {
    const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
    const clean = (v: any) => String(v || '').replace(/\*/g, '').trim();
    const names = await this.getRetailLovFieldNames(frame, baseKey, label);
    if (names && (names.code.length || names.display.length)) {
      return frame.evaluate((args: { codeNames: string[]; displayNames: string[]; expectedCode: string; expectedDisplay: string }) => {
        const cleanVal = (v: any) => String(v || '').replace(/\*/g, '').trim();
        const matchesExpected = (val: string, exp: string) => {
          if (!exp) return true;
          const u = val.toUpperCase();
          const e = exp.toUpperCase();
          return u === e || u.includes(e) || e.includes(u);
        };
        const hiddenFirst = (a: string, b: string) => {
          const ah = /^(h_|H_|3_)/i.test(a) ? 0 : 1;
          const bh = /^(h_|H_|3_)/i.test(b) ? 0 : 1;
          if (ah !== bh) return ah - bh;
          const ac = /^Cat_/i.test(a) ? 1 : 0;
          const bc = /^Cat_/i.test(b) ? 1 : 0;
          if (ac !== bc) return ac - bc;
          return a.localeCompare(b);
        };
        const codeNames = [...args.codeNames].sort(hiddenFirst);
        const displayNames = [...args.displayNames].sort((a, b) => {
          const ac = /^Cat_/i.test(a) ? 0 : 1;
          const bc = /^Cat_/i.test(b) ? 0 : 1;
          if (ac !== bc) return ac - bc;
          return a.localeCompare(b);
        });
        const out = { code: '', display: '' };
        for (const n of codeNames) {
          for (const el of Array.from(document.querySelectorAll(`input[name="${n}"], select[name="${n}"]`)) as (HTMLInputElement | HTMLSelectElement)[]) {
            const v = cleanVal(el.tagName === 'SELECT' ? (el as HTMLSelectElement).value : (el as HTMLInputElement).value);
            if (v) {
              if (!args.expectedCode || matchesExpected(v, args.expectedCode)) { out.code = v; break; }
              if (!out.code) out.code = v; // keep first non-empty even if not expected
            }
          }
          if (out.code && (!args.expectedCode || matchesExpected(out.code, args.expectedCode))) break;
        }
        for (const n of displayNames) {
          for (const el of Array.from(document.querySelectorAll(`input[name="${n}"], select[name="${n}"]`)) as (HTMLInputElement | HTMLSelectElement)[]) {
            const v = cleanVal(el.tagName === 'SELECT' ? (el as HTMLSelectElement).options[(el as HTMLSelectElement).selectedIndex]?.text?.trim() || '' : (el as HTMLInputElement).value);
            if (v) {
              if (!args.expectedDisplay || matchesExpected(v, args.expectedDisplay)) { out.display = v; break; }
              if (!out.display) out.display = v;
            }
          }
          if (out.display && (!args.expectedDisplay || matchesExpected(out.display, args.expectedDisplay))) break;
        }
        return out;
      }, { ...names, expectedCode: expectedCode || '', expectedDisplay: expectedDisplay || '' }).catch(() => ({ code: '', display: '' }));
    }
    // Fallback: search near the label text and, if needed, search the whole document by
    // the expected values to handle <label for="..."> and hidden frame variants.
    return frame.evaluate((args: { label: string; expectedCode: string; expectedDisplay: string }) => {
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
      const clean = (v: any) => String(v || '').replace(/\*/g, '').trim();
      const matchesExpected = (val: string, exp: string) => {
        if (!exp) return true;
        const u = val.toUpperCase();
        const e = exp.toUpperCase();
        return u === e || u.includes(e) || e.includes(u);
      };
      const getInputValue = (inp: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) => {
        if (inp.tagName === 'SELECT') {
          const sel = inp as HTMLSelectElement;
          return { code: clean(sel.value), display: clean(sel.options[sel.selectedIndex]?.text?.trim() || '') };
        }
        return { code: clean(inp.value), display: clean(inp.value) };
      };
      const isRelevant = (n: string) => {
        const l = n.toLowerCase();
        return l && !l.startsWith('btn') && !l.startsWith('btntwo_') && !l.startsWith('pi_') && !l.includes('wizard') && !l.includes('hash');
      };
      const labelNorm = normalize(args.label);
      const candidates = Array.from(document.querySelectorAll('label, td, th, div, span, p'))
        .filter(el => {
          const t = normalize((el as HTMLElement).innerText || el.textContent);
          return t === labelNorm || (t.includes(labelNorm) && t.length < labelNorm.length + 15);
        }) as HTMLElement[];
      let out = { code: '', display: '' };
      for (const labelEl of candidates) {
        const row = labelEl.closest('tr, td, div, li, fieldset, form') || labelEl.parentElement;
        if (!row) continue;
        for (const inp of Array.from(row.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
          const n = (inp.name || '').toLowerCase();
          if (!isRelevant(n)) continue;
          const { code, display } = getInputValue(inp);
          const isCat = n.startsWith('cat_') || n.startsWith('cat');
          if (!isCat && code) {
            if (!out.code || matchesExpected(code, args.expectedCode)) out.code = code;
          }
          if ((isCat || inp.tagName === 'SELECT') && display) {
            if (!out.display || matchesExpected(display, args.expectedDisplay)) out.display = display;
          }
        }
        if (out.code) break; // stop at first matching label that yields a code
      }
      // Whole-document fallback when no code/display found near a label.
      if (!out.code && args.expectedCode) {
        for (const inp of Array.from(document.querySelectorAll('input, select')) as (HTMLInputElement | HTMLSelectElement)[]) {
          const n = (inp.name || '').toLowerCase();
          if (!isRelevant(n)) continue;
          const { code, display } = getInputValue(inp);
          if (matchesExpected(code, args.expectedCode)) {
            out.code = code;
            if (!out.display && matchesExpected(display, args.expectedDisplay || args.expectedCode)) out.display = display;
            break;
          }
          if (!out.display && matchesExpected(display, args.expectedCode)) out.display = display;
        }
      }
      if (!out.display && args.expectedDisplay) {
        for (const inp of Array.from(document.querySelectorAll('input, select')) as (HTMLInputElement | HTMLSelectElement)[]) {
          const n = (inp.name || '').toLowerCase();
          if (!isRelevant(n) || !n.startsWith('cat_') && inp.tagName !== 'SELECT') continue;
          const { display } = getInputValue(inp);
          if (matchesExpected(display, args.expectedDisplay)) { out.display = display; break; }
        }
      }
      return out;
    }, { label, expectedCode: expectedCode || '', expectedDisplay: expectedDisplay || '' }).catch(() => ({ code: '', display: '' }));
  }

  /**
   * For native-<select> LOV fields, find the option whose text matches the workbook
   * display value, derive the internal CRM code from option.value, then write the
   * code/display pair (and hidden companions) without firing the events that would
   * append a trailing * to the visible display.
   */
  private async setRetailSelectLovByDisplay(
    frame: any,
    baseKey: string,
    label: string,
    displayVal: string
  ): Promise<boolean> {
    if (!frame || !displayVal) return false;
    const target = await this.getRetailAccountFrame(`setRetailSelectLovByDisplay ${label}`) || frame;
    const search = String(displayVal).replace(/\*/g, '').trim().toUpperCase();
    if (!search) return false;

    const resolved = await target.evaluate((args: { label: string; search: string; baseName: string }) => {
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
      const labelNorm = normalize(args.label);
      const isVisible = (el: HTMLElement) => {
        if (((el as HTMLInputElement).type || '').toLowerCase() === 'hidden') return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const matchesSearch = (text: string, value: string) => {
        const t = String(text).replace(/\*/g, '').trim().toUpperCase();
        const v = String(value).replace(/\*/g, '').trim().toUpperCase();
        return t === args.search || v === args.search || t.includes(args.search) || v.includes(args.search);
      };
      const candidates = Array.from(document.querySelectorAll('label, td, th, div, span, p, legend')).filter((e: any) => {
        const txt = normalize((e as HTMLElement).innerText || e.textContent || '');
        return txt === labelNorm || (txt.includes(labelNorm) && txt.length < labelNorm.length + 15);
      }) as HTMLElement[];
      for (const labelEl of candidates) {
        const row = labelEl.closest('tr, td, div, li, fieldset, form') || labelEl.parentElement;
        if (!row) continue;
        const sels = Array.from(row.querySelectorAll('select')) as HTMLSelectElement[];
        for (const sel of sels) {
          if (!isVisible(sel)) continue;
          for (const o of Array.from(sel.options)) {
            if (matchesSearch(o.text, o.value)) return { name: sel.name, code: o.value, display: o.text };
          }
        }
      }
      // Whole-document fallback by base name and generic label keywords.
      for (const sel of Array.from(document.querySelectorAll('select')) as HTMLSelectElement[]) {
        if (!isVisible(sel)) continue;
        const name = (sel.name || '').toLowerCase();
        if (!name.includes(args.baseName.toLowerCase())) {
          const combined = (name + ' ' + normalize(sel.getAttribute('aria-label') || ''));
          if (!combined.includes('type') && !combined.includes('cust')) continue;
        }
        for (const o of Array.from(sel.options)) {
          if (matchesSearch(o.text, o.value)) return { name: sel.name, code: o.value, display: o.text };
        }
      }
      return null;
    }, { label, search, baseName: (this.getRetailLovBaseNames(baseKey, label)[0] || baseKey) }).catch(() => null);

    if (!resolved || !resolved.code || !resolved.display) return false;
    const code = String(resolved.code).replace(/\*+$/g, '').trim();
    const display = String(resolved.display).replace(/\*+$/g, '').trim();
    if (!code || !display) return false;

    await this.setRetailLovFieldDirectly(target, 'customerData', baseKey, code, display);
    console.log(`\u2713 ${label} native-select LOV: ${code} / ${display}`);
    return true;
  }

  private async isRetailLovValueSet(
    frame: any,
    baseKey: string,
    label: string,
    expectedCode: string,
    expectedDisplay: string
  ): Promise<boolean> {
    let current = await this.readRetailLovCodeAndDisplay(frame, baseKey, label, expectedCode, expectedDisplay);
    if (!current.code && !current.display) {
      current = await this.readRetailLovByBaseNames(frame, this.getRetailLovBaseNames(baseKey, label));
    }
    const eCode = String(expectedCode || '').trim().toUpperCase();
    const eDisplay = String(expectedDisplay || '').trim().toUpperCase();
    const cCode = current.code.toUpperCase();
    const cDisplay = current.display.toUpperCase();
    const codeOk = !eCode || cCode === eCode;
    const displayOk = !eDisplay || cDisplay === eDisplay || cDisplay.includes(eDisplay) || (!cDisplay && codeOk);
    return codeOk && displayOk;
  }

  private persistRetailLovValues(
    section: any,
    codeKey: string,
    baseKey: string,
    displayKey: string,
    code: string,
    display: string
  ): void {
    if (!section || !code) return;
    if (section[codeKey] !== undefined) section[codeKey] = code;
    if (section[baseKey] !== undefined && baseKey === codeKey) section[baseKey] = code;
    if (display && section[displayKey] !== undefined) section[displayKey] = display;
  }

  private getRetailLovCodeAndDisplay(section: any, baseKey: string): { codeKey: string; displayKey: string; code: string; display: string } {
    const clean = (v: any) => String(v || '').replace(/\*/g, '').trim();
    const rawBase = clean(section[baseKey]);

    // Explicit Code/Display suffixes already identify the key roles.
    if (baseKey.length > 4 && baseKey.endsWith('Code')) {
      const codeKey = baseKey;
      const displayKey = baseKey.slice(0, -4) + 'Display';
      const code = clean(section[codeKey]) || rawBase;
      let display = clean(section[displayKey]);
      if (display.toUpperCase() === code.toUpperCase()) display = '';
      return { codeKey, displayKey, code, display };
    }

    if (baseKey.length > 7 && baseKey.endsWith('Display')) {
      const displayKey = baseKey;
      const codeKey = baseKey.slice(0, -7) + 'Code';
      const code = clean(section[codeKey]) || rawBase;
      const display = clean(section[displayKey]);
      return { codeKey, displayKey, code, display };
    }

    // Unsuffixed base key. Inspect companion keys to decide which one is the code
    // and which one is the display text.
    const companionCode = clean(section[baseKey + 'Code']);
    const companionDisplay = clean(section[baseKey + 'Display']);

    if (companionCode && companionDisplay) {
      const codeKey = baseKey + 'Code';
      const displayKey = baseKey + 'Display';
      let display = companionDisplay;
      if (display.toUpperCase() === companionCode.toUpperCase()) display = '';
      return { codeKey, displayKey, code: companionCode, display };
    }

    if (companionCode && rawBase && rawBase.toUpperCase() !== companionCode.toUpperCase()) {
      // Base holds the display (e.g. subSector = "BANK"), companion holds the code ("400").
      return { codeKey: baseKey + 'Code', displayKey: baseKey, code: companionCode, display: rawBase };
    }

    if (companionDisplay && rawBase && rawBase.toUpperCase() !== companionDisplay.toUpperCase()) {
      // Base holds the code, companion holds the display (e.g. segment = "RET", segmentDisplay = "RETAIL").
      return { codeKey: baseKey, displayKey: baseKey + 'Display', code: rawBase, display: companionDisplay };
    }

    // Default: base is the code, look for an optional display companion.
    const code = companionCode || rawBase;
    let display = companionDisplay;
    if (!display && rawBase && (companionCode || '').toUpperCase() !== rawBase.toUpperCase()) display = rawBase;
    return { codeKey: baseKey, displayKey: baseKey + 'Display', code, display };
  }

  private resolveRetailLovDisplayToCode(baseKey: string, rawValue: string): { code: string; display: string } | null {
    if (!rawValue) return null;
    const clean = String(rawValue).replace(/\*/g, '').trim();
    if (!clean) return null;
    const map = this.retailLovValueMap[baseKey];
    if (!map) return null;
    const uc = clean.toUpperCase();
    // Try exact, then the value with a trailing + stripped, then a case-insensitive lookup.
    const tryKeys = [clean];
    if (clean.endsWith('+')) tryKeys.push(clean.slice(0, -1));
    for (const k of tryKeys) {
      const uck = k.toUpperCase();
      for (const [key, entry] of Object.entries(map)) {
        if (key.toUpperCase() === uck) return entry;
      }
    }
    return null;
  }

  /**
   * Directly set a code/display LOV field without opening the LOV popup and without
   * firing the input/change/blur/Tab events that trigger Finacle's categoryLookup.
   * Useful for fields whose workbook value is display text and whose internal CRM
   * code is known, so Finacle does not append a * postfix to the visible value.
   */
  private async setRetailLovFieldDirectly(
    frame: any,
    sectionName: string,
    baseKey: string,
    code: string,
    display: string
  ): Promise<boolean> {
    if (!frame || !code) return false;
    const label = this.getRetailLovLabel(sectionName, baseKey);
    const names = await this.getRetailLovFieldNames(frame, baseKey, label).catch(() => null);
    if (!names || (!names.code.length && !names.display.length)) return false;

    const c = String(code).replace(/\*/g, '').trim();
    const d = String(display || '').replace(/\*/g, '').trim();

    const done = await frame.evaluate((args: { codeNames: string[]; displayNames: string[]; code: string; display: string; label: string }) => {
      const isVisible = (el: HTMLElement) => {
        if (((el as HTMLInputElement).type || '').toLowerCase() === 'hidden') return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const isPiFlag = (n: string) => /^pi_/i.test(String(n || ''));
      const isButton = (el: Element) => {
        if ((el as HTMLElement).tagName === 'BUTTON') return true;
        const t = String(((el as HTMLInputElement).type || '')).toLowerCase();
        return t === 'button' || t === 'submit' || t === 'image' || el.getAttribute('role') === 'button';
      };
      const stripPrefix = (n: string) => String(n || '').replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '').trim();

      // Map each supplied name to its list of visible/hidden elements by name.
      const byName: Record<string, (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]> = {};
      const register = (names: string[]) => {
        for (const n of names) {
          if (!n) continue;
          const els = Array.from(document.querySelectorAll(`input[name="${n}"], select[name="${n}"], textarea[name="${n}"]`)) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
          if (els.length) byName[n] = els.filter(el => !isButton(el));
        }
      };
      register(args.codeNames);
      register(args.displayNames);

      // Locate the label and its nearest visible code/display inputs as a fallback.
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
      const labelNorm = normalize(args.label);
      let labelEl: HTMLElement | null = null;
      for (const el of Array.from(document.querySelectorAll('label, td, th, div, span, p, legend'))) {
        const t = normalize((el as HTMLElement).innerText || el.textContent || '');
        if (t === labelNorm || (t.includes(labelNorm) && t.length < labelNorm.length + 25)) { labelEl = el as HTMLElement; break; }
      }

      const candidates: (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] = [];
      if (labelEl) {
        const row = labelEl.closest('tr, td, div, li, fieldset, form') || labelEl.parentElement;
        if (row) candidates.push(...Array.from(row.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]);
      }
      // Also include every element we found by name.
      for (const list of Object.values(byName)) candidates.push(...list);

      // Distinguish code and display inputs. Code names do not start with Cat_/cat_/CAT_.
      const isDisplayName = (n: string) => /^cat_/i.test(n);
      let codeInputs: (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] = [];
      let displayInputs: (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[] = [];
      for (const el of candidates) {
        if (isButton(el)) continue;
        const n = el.name || '';
        if (isPiFlag(n)) continue;
        // By supplied name lists
        if (args.codeNames.includes(n) && !isDisplayName(n)) { codeInputs.push(el); continue; }
        if (args.displayNames.includes(n) || isDisplayName(n)) { displayInputs.push(el); continue; }
        // Fallback: visible, after label, not a button, not Cat_
        if (!isVisible(el as HTMLElement)) continue;
        if (isDisplayName(n)) displayInputs.push(el);
        else codeInputs.push(el);
      }

      // If no display input was found, set display on the same code input (single-field LOV).
      // Mark this so we do not fire categoryLookup validation events on that visible
      // field, which would cause Finacle to append a trailing * to the display value.
      let displayInputsAreCodeInputs = false;
      if (!displayInputs.length && codeInputs.length) {
        displayInputs = codeInputs.slice(0, 1);
        displayInputsAreCodeInputs = true;
      }

      const setInput = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, val: string) => {
        (el as any).disabled = false;
        el.removeAttribute('readonly');
        if (el.tagName === 'SELECT') {
          const sel = el as HTMLSelectElement;
          const v = String(val || '').toUpperCase().replace(/\*/g, '').trim();
          if (!v) return;
          const normalize = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const options = Array.from(sel.options);
          let best: HTMLOptionElement | null = null;

          // Exact value match
          for (const o of options) if (o.value.toUpperCase() === v) { best = o; break; }
          // Exact text match
          if (!best) for (const o of options) if (o.text.trim().toUpperCase() === v) { best = o; break; }
          // Normalized value or text match
          if (!best) for (const o of options) if (normalize(o.value) === normalize(v) || normalize(o.text) === normalize(v)) { best = o; break; }
          // Starts-with text then value
          if (!best) for (const o of options) if (normalize(o.text).startsWith(normalize(v)) || normalize(o.value).startsWith(normalize(v))) { best = o; break; }
          // Contains text then value
          if (!best) for (const o of options) if (o.text.trim().toUpperCase().includes(v) || o.value.toUpperCase().includes(v)) { best = o; break; }

          if (best) {
            const starTrim = (s: string) => String(s || '').replace(/\*+$/g, '').trim();
            const cleanValue = starTrim(best.value);
            const cleanText = starTrim(best.text);
            if (best.value !== cleanValue) best.value = cleanValue;
            if (best.text !== cleanText) best.text = cleanText;
            if (sel.value !== cleanValue) {
              sel.value = cleanValue;
              sel.dispatchEvent(new Event('change', { bubbles: true }));
              sel.dispatchEvent(new Event('blur', { bubbles: true }));
            }
          }
        } else {
          (el as HTMLInputElement).value = val;
        }
      };

      let changed = false;
      for (const el of codeInputs) {
        setInput(el, args.code); changed = true;
      }
      for (const el of displayInputs) {
        if (displayInputsAreCodeInputs && !args.display) continue;
        setInput(el, args.display); changed = true;
      }
      if (!changed && !codeInputs.length && !displayInputs.length) return false;

      // Synchronise hidden code/display variants and pi_ presence flags.
      const allBaseNames = new Set<string>();
      for (const n of [...args.codeNames, ...args.displayNames]) allBaseNames.add(stripPrefix(n));
      for (const base of allBaseNames) {
        if (!base) continue;
        const hiddenPrefixes = ['3_', 'h_', 'H_'];
        for (const prefix of hiddenPrefixes) {
          const codeHidden = document.querySelector(`input[name="${prefix}${base}"]`) as HTMLInputElement;
          if (codeHidden) { codeHidden.value = args.code; codeHidden.removeAttribute('readonly'); }
          const dispHidden = document.querySelector(`input[name="${prefix}Cat_${base}"], input[name="Cat_${prefix}${base}"]`) as HTMLInputElement;
          if (dispHidden) { dispHidden.value = args.display; dispHidden.removeAttribute('readonly'); }
        }
        const catHidden = document.querySelector(`input[name="Cat_${base}"]`) as HTMLInputElement;
        if (catHidden) { catHidden.value = args.display; catHidden.removeAttribute('readonly'); }
        const piHidden = document.querySelector(`input[name="pi_${base}"]`) as HTMLInputElement;
        if (piHidden) { piHidden.value = '1'; piHidden.removeAttribute('readonly'); }
      }

      // Set pi_ flags for the original full field names (e.g. pi_AccountModBO.Segmentation_Class).
      for (const n of [...args.codeNames, ...args.displayNames]) {
        if (!n) continue;
        const piHidden = document.querySelector(`input[name="pi_${n}"]`) as HTMLInputElement;
        if (piHidden) { piHidden.value = '1'; piHidden.removeAttribute('readonly'); }
      }

      // Fire validation events on the visible code input so CRM enables dependent controls,
      // but only when the visible code input is not also the display input. For
      // single-field LOVs, firing validation on a value that is display text can
      // cause Finacle to append a trailing * because the field expects a code.
      const visibleCodeInput = codeInputs.find(el => isVisible(el as HTMLElement)) as HTMLInputElement | undefined;
      if (visibleCodeInput && !displayInputsAreCodeInputs) {
        visibleCodeInput.dispatchEvent(new Event('input', { bubbles: true }));
        visibleCodeInput.dispatchEvent(new Event('change', { bubbles: true }));
        visibleCodeInput.dispatchEvent(new Event('blur', { bubbles: true }));
      }

      return true;
    }, { codeNames: names.code, displayNames: names.display, code: c, display: d, label }).catch(() => false);

    if (done) {
      console.log(`\u2713 ${label} direct set: ${c} / ${d}`);
    } else {
      console.log(`\u26a0 ${label} direct set failed`);
    }
    return !!done;
  }

  private getRetailLovBaseNames(baseKey: string, label: string): string[] {
    const hints = this.getRetailLovNameHints(baseKey, label);
    if (hints && hints.code && hints.code.length) {
      const out = new Set<string>();
      const strip = (n: string) => n.replace(/^(3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+/gi, '').trim();
      for (const c of hints.code) { const s = strip(c); if (s) out.add(s); }
      return [...out];
    }
    return [baseKey];
  }

  private async setRetailLovByBaseNames(
    frame: any,
    baseNames: string[],
    label: string,
    code: string,
    display?: string
  ): Promise<boolean> {
    if (!frame || !code || !baseNames.length) return false;
    const c = String(code).replace(/\*/g, '').trim();
    const d = String(display || '').replace(/\*/g, '').trim();
    const patterns = [...baseNames];
    const set = await frame.evaluate((args: { patterns: string[]; label: string; code: string; display: string }) => {
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
      const labelNorm = normalize(args.label);
      const lowerPatterns = args.patterns.map(p => p.toLowerCase());
      const stripForMatch = (n: string) => String(n || '').replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '').trim();
      const stripNonCat = (n: string) => String(n || '').replace(/^(3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.)/gi, '');
      const isDisplayName = (n: string) => /^cat_/i.test(stripNonCat(n));
      const isButton = (el: Element) => {
        if ((el as HTMLElement).tagName === 'BUTTON') return true;
        const t = String(((el as HTMLInputElement).type || '')).toLowerCase();
        return t === 'button' || t === 'submit' || t === 'image' || el.getAttribute('role') === 'button';
      };
      const isPiFlag = (n: string) => /^pi_/i.test(String(n || ''));
      const isVisible = (el: HTMLElement) => {
        if (((el as HTMLInputElement).type || '').toLowerCase() === 'hidden') return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const fire = (el: HTMLElement, evs = ['input', 'change', 'blur']) => {
        for (const ev of evs) el.dispatchEvent(new Event(ev, { bubbles: true }));
      };
      const selectOption = (sel: HTMLSelectElement, search: string) => {
        const s = String(search || '').replace(/\*+$/g, '').trim().toUpperCase();
        if (!s) return false;
        const normalize = (v: string) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const options = Array.from(sel.options);
        let best: HTMLOptionElement | null = null;

        for (const o of options) {
          const ov = o.value.replace(/\*+$/g, '').trim().toUpperCase();
          const ot = o.text.replace(/\*+$/g, '').trim().toUpperCase();
          if (ov === s || ot === s) { best = o; break; }
        }
        if (!best) for (const o of options) {
          const ov = o.value.replace(/\*+$/g, '').trim().toUpperCase();
          const ot = o.text.replace(/\*+$/g, '').trim().toUpperCase();
          if (normalize(ov) === normalize(s) || normalize(ot) === normalize(s)) { best = o; break; }
        }
        if (!best) for (const o of options) {
          const ov = normalize(o.value.replace(/\*+$/g, '').trim());
          const ot = normalize(o.text.replace(/\*+$/g, '').trim());
          if (ot.startsWith(normalize(s)) || ov.startsWith(normalize(s))) { best = o; break; }
        }
        if (!best) for (const o of options) {
          const ov = o.value.replace(/\*+$/g, '').trim().toUpperCase();
          const ot = o.text.replace(/\*+$/g, '').trim().toUpperCase();
          if (ot.includes(s) || ov.includes(s) || ot.includes(normalize(s)) || ov.includes(normalize(s))) { best = o; break; }
        }

        if (best) {
          const starTrim = (s: string) => String(s || '').replace(/\*+$/g, '').trim();
          const cleanValue = starTrim(best.value);
          const cleanText = starTrim(best.text);
          if (best.value !== cleanValue) best.value = cleanValue;
          if (best.text !== cleanText) best.text = cleanText;
          if (sel.value !== cleanValue) {
            sel.value = cleanValue;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            sel.dispatchEvent(new Event('blur', { bubbles: true }));
            return true;
          }
          return true;
        }
        return !!best;
      };

      let codeInput: HTMLInputElement | HTMLTextAreaElement | null = null;
      for (const el of Array.from(document.querySelectorAll('label, td, th, div, span, p, legend'))) {
        const t = normalize((el as HTMLElement).innerText || el.textContent || '');
        if (t === labelNorm || (t.includes(labelNorm) && t.length < labelNorm.length + 25)) {
          const row = (el as HTMLElement).closest('tr, td, div, li, fieldset, form') || (el as HTMLElement).parentElement;
          if (row) {
            for (const inp of Array.from(row.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
              if (isButton(inp)) continue;
              const n = inp.name || '';
              if (isPiFlag(n)) continue;
              if (!lowerPatterns.some(p => stripForMatch(n).toLowerCase() === p)) continue;
              if (isDisplayName(n)) continue;
              if ((inp as HTMLInputElement).type === 'hidden') continue;
              if (!isVisible(inp as HTMLElement)) continue;
              codeInput = inp as HTMLInputElement | HTMLTextAreaElement;
              break;
            }
          }
          break;
        }
      }

      let any = false;
      for (const el of Array.from(document.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
        if (isButton(el)) continue;
        const n = el.name || '';
        if (isPiFlag(n)) continue;
        if (!lowerPatterns.some(p => stripForMatch(n).toLowerCase() === p)) continue;
        any = true;
        const disp = isDisplayName(n);
        (el as any).disabled = false;
        el.removeAttribute('readonly');
        if (el.tagName === 'SELECT') {
          const sel = el as HTMLSelectElement;
          const search = disp ? (args.display || '') : args.code;
          if (search) selectOption(sel, search);
          if (sel.value) fire(sel, ['change', 'blur']);
        } else {
          const inp = el as HTMLInputElement | HTMLTextAreaElement;
          // For the Category/Display field, only overwrite when the workbook provides a display
          // value. Otherwise let CRM auto-populate it from the code we typed.
          if (disp && !args.display) continue;
          const desired = disp ? args.display : args.code;
          if (desired !== undefined && inp.value !== desired) {
            inp.value = desired;
            fire(inp, ['input', 'change', 'blur']);
          }
          if (!disp && (inp === codeInput || (!codeInput && isVisible(inp)))) {
            inp.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
            inp.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Tab' }));
          }
        }
      }

      // Set any pi_ presence-flag inputs for the same base to '1' so the server
      // recognises the value we just typed.
      for (const el of Array.from(document.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
        const n = el.name || '';
        if (!isPiFlag(n)) continue;
        if (!lowerPatterns.some(p => stripForMatch(n).toLowerCase() === p)) continue;
        const inp = el as HTMLInputElement;
        (inp as any).disabled = false;
        inp.removeAttribute('readonly');
        if (inp.value !== '1') { inp.value = '1'; fire(inp, ['input', 'change', 'blur']); }
      }

      return any;
    }, { patterns, label, code: c, display: d }).catch(() => false);

    if (set && d) {
      await frame.waitForTimeout(500).catch(() => {});
      await frame.evaluate((args: { patterns: string[]; display: string; code: string }) => {
        const lowerPatterns = args.patterns.map(p => p.toLowerCase());
        const stripForMatch = (n: string) => String(n || '').replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '').trim();
        const stripNonCat = (n: string) => String(n || '').replace(/^(3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.)/gi, '');
        const isDisplayName = (n: string) => /^cat_/i.test(stripNonCat(n));
        const isPiFlag = (n: string) => /^pi_/i.test(String(n || ''));
        const fire = (el: HTMLElement) => { for (const ev of ['input', 'change', 'blur']) el.dispatchEvent(new Event(ev, { bubbles: true })); };
        for (const el of Array.from(document.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
          const n = el.name || '';
          if (isPiFlag(n)) continue;
          if (!lowerPatterns.some(p => stripForMatch(n).toLowerCase() === p)) continue;
          if (!isDisplayName(n)) continue;
          const inp = el as HTMLInputElement;
          const desired = args.display || args.code;
          const cur = (inp.value || '').replace(/\*+$/g, '').trim();
          if (!cur || cur === '' || cur.toUpperCase() === args.code.toUpperCase()) {
            inp.disabled = false; inp.removeAttribute('readonly'); inp.value = desired; fire(inp);
          }
        }
      }, { patterns, display: d, code: c }).catch(() => {});
    }
    return !!set;
  }

  private async syncRetailLovHiddenFields(
    frame: any,
    baseKey: string,
    label: string,
    code: string,
    display?: string
  ): Promise<void> {
    if (!frame || !code) return;
    const names = await this.getRetailLovFieldNames(frame, baseKey, label).catch(() => null);
    if (!names || (!names.code.length && !names.display.length)) return;

    const c = String(code).replace(/\*/g, '').trim();
    const d = String(display || '').replace(/\*/g, '').trim();

    await frame.evaluate((args: { codeNames: string[]; displayNames: string[]; code: string; display: string }) => {
      const fire = (el: HTMLElement) => { for (const ev of ['input', 'change', 'blur']) el.dispatchEvent(new Event(ev, { bubbles: true })); };
      const isVisible = (el: HTMLElement) => {
        if ((el as HTMLInputElement).type === 'hidden') return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const setHidden = (name: string, val: string) => {
        for (const el of Array.from(document.querySelectorAll(`input[name="${name}"], select[name="${name}"], textarea[name="${name}"]`)) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
          if ((el as any).type === 'button' || (el as HTMLElement).tagName === 'BUTTON') continue;
          if (isVisible(el as HTMLElement)) continue;
          (el as any).disabled = false;
          el.removeAttribute('readonly');
          if ((el as HTMLInputElement).value !== val) { (el as HTMLInputElement).value = val; fire(el as HTMLElement); }
        }
      };
      const setPi = (name: string) => {
        for (const el of Array.from(document.querySelectorAll(`input[name="${name}"]`)) as HTMLInputElement[]) {
          if (el.type === 'button' || el.tagName === 'BUTTON') continue;
          (el as any).disabled = false;
          el.removeAttribute('readonly');
          if (el.value !== '1') { el.value = '1'; fire(el); }
        }
      };
      for (const n of args.codeNames) {
        setHidden(n, args.code);
        // Presence flag for the underlying base name.
        const base = n.replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '');
        if (base) setPi('pi_' + base);
        if (base !== n) setPi('pi_' + n);
      }
      for (const n of args.displayNames) {
        if (args.display) setHidden(n, args.display);
      }
    }, { codeNames: names.code, displayNames: names.display, code: c, display: d }).catch(() => {});
  }

  private async readRetailLovByBaseNames(
    frame: any,
    baseNames: string[]
  ): Promise<{ code: string; display: string }> {
    if (!frame || !baseNames.length) return { code: '', display: '' };
    return frame.evaluate((args: { patterns: string[] }) => {
      const lowerPatterns = args.patterns.map(p => p.toLowerCase());
      const stripForMatch = (n: string) => String(n || '').replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '').trim();
      const stripNonCat = (n: string) => String(n || '').replace(/^(3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.)/gi, '');
      const isDisplayName = (n: string) => /^cat_/i.test(stripNonCat(n));
      const isButton = (el: Element) => {
        if ((el as HTMLElement).tagName === 'BUTTON') return true;
        const t = String(((el as HTMLInputElement).type || '')).toLowerCase();
        return t === 'button' || t === 'submit' || t === 'image' || el.getAttribute('role') === 'button';
      };
      const isPiFlag = (n: string) => /^pi_/i.test(String(n || ''));
      const isVisible = (el: HTMLElement) => {
        if (((el as HTMLInputElement).type || '').toLowerCase() === 'hidden') return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const clean = (v: any) => String(v || '').replace(/\*+$/g, '').trim();

      const readValue = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string => {
        if (el.tagName === 'SELECT') {
          const sel = el as HTMLSelectElement;
          return clean(sel.value) || clean(sel.options[sel.selectedIndex]?.text?.trim() || '');
        }
        return clean((el as HTMLInputElement).value);
      };

      let code = '';
      let display = '';
      const candidates = Array.from(document.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
      // Prefer visible inputs; hidden Finacle variants are used only as a fallback.
      for (const preferVisible of [true, false]) {
        for (const el of candidates) {
          if (isButton(el)) continue;
          const n = el.name || '';
          if (isPiFlag(n)) continue;
          if (!lowerPatterns.some(p => stripForMatch(n).toLowerCase() === p)) continue;
          if (preferVisible && !isVisible(el as HTMLElement)) continue;
          const disp = isDisplayName(n);
          const v = readValue(el);
          if (!v) continue;
          if (disp) { if (!display) display = v; }
          else { if (!code) code = v; }
          if (code && display) return { code, display };
        }
      }
      return { code, display };
    }, { patterns: baseNames }).catch(() => ({ code: '', display: '' }));
  }

  private retailLovLabelOverrides: Record<string, string> = {
    tdsTable: 'Tax Deducted at Source Table',
    region: 'Region'
  };

  private getRetailLovLabel(sectionName: string, baseKey: string): string {
    if (this.retailLovLabelOverrides[baseKey]) return this.retailLovLabelOverrides[baseKey];
    const meta = (this.TD as any)._meta?.fields?.[sectionName]?.[baseKey];
    if (meta?.label) return meta.label;
    // Convert camelCase to spaced words for a reasonable fallback label.
    return baseKey.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase()).trim();
  }

  private async readLovDisplayByLabel(frame: any, label: string): Promise<string> {
    const fromDom = await frame.evaluate((lbl: string) => {
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/g, '').toLowerCase();
      const labelNorm = normalize(lbl);
      let labelEl: HTMLElement | null = null;
      for (const el of Array.from(document.querySelectorAll('label, td, th, div, span, p, legend'))) {
        const t = normalize((el as HTMLElement).innerText || el.textContent || '');
        if (t === labelNorm || (t.includes(labelNorm) && t.length < labelNorm.length + 25)) {
          labelEl = el as HTMLElement;
          break;
        }
      }
      if (!labelEl) return '';
      const row = labelEl.closest('tr, td, div, li, fieldset, form') || labelEl.parentElement;
      if (!row) return '';
      const isVisible = (c: Element) => {
        const style = window.getComputedStyle(c);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
        const r = (c as HTMLElement).getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const inputs = Array.from(row.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
      for (const inp of inputs) {
        const n = (inp.name || '').toLowerCase();
        if (n.startsWith('cat_') || n.startsWith('cat') || n.includes('category') || n.includes('display')) {
          if (!isVisible(inp)) continue;
          if (inp.tagName === 'SELECT') return (inp as HTMLSelectElement).options[(inp as HTMLSelectElement).selectedIndex]?.text?.trim() || '';
          return (inp as HTMLInputElement).value?.trim() || '';
        }
      }
      const afterLabel = inputs.filter(c => labelEl!.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING || labelEl!.contains(c));
      if (afterLabel.length >= 2) return (afterLabel[1] as HTMLInputElement).value?.trim() || '';
      return '';
    }, label).catch(() => '');
    if (fromDom) return fromDom;

    const buttons = await this.findLovButtonNamesByLabel(frame, label).catch(() => [] as string[]);
    for (const btn of buttons) {
      const base = btn.replace(/^btnone_|^btntwo_/i, '');
      if (!base) continue;
      const altBase = base.replace(/^AccountBO\./, 'AccountModBO.').replace(/^AccountModBO\./, 'AccountBO.');
      const suffix = base.includes('.') ? base.split('.').pop()! : base;
      const catNames = new Set<string>([`Cat_${base}`, `Cat_${altBase}`, `Cat_${suffix}`]);
      for (const cn of catNames) {
        const v = await this.readInputValue(frame, cn).catch(() => '');
        if (v) return v;
      }
    }
    return '';
  }

  private async setRetailLovByNames(frame: any, label: string, code: string, display: string): Promise<boolean> {
    const buttons = await this.findLovButtonNamesByLabel(frame, label).catch(() => [] as string[]);
    if (buttons.length === 0) {
      if (display) return this.setLovByLabel(frame, label, code, display).catch(() => false) || false;
      return false;
    }
    const base = buttons[0].replace(/^btnone_|^btntwo_/i, '');
    if (!base) return this.setLovByLabel(frame, label, code, display).catch(() => false) || false;
    const codeNames = this.expandLovCodeNames(base);
    const catNames = this.expandLovCatNames(base);
    return this.setLov(frame, codeNames, catNames, code, display, label).catch(() => false) || false;
  }

  private async setRetailCodeByNames(frame: any, label: string, code: string): Promise<boolean> {
    const buttons = await this.findLovButtonNamesByLabel(frame, label).catch(() => [] as string[]);
    if (buttons.length === 0) return false;
    const base = buttons[0].replace(/^btnone_|^btntwo_/i, '');
    if (!base) return false;
    const codeNames = this.expandLovCodeNames(base);
    return this.setLov(frame, codeNames, [], code, '', label).catch(() => false) || false;
  }

  private expandLovCodeNames(base: string): string[] {
    const out = new Set<string>();
    const add = (b: string) => { out.add(b); out.add(`3_${b}`); out.add(`h_${b}`); out.add(`H_${b}`); };
    add(base);
    if (base.startsWith('AccountModBO.')) add(base.replace('AccountModBO.', 'AccountBO.'));
    else if (base.startsWith('AccountBO.')) add(base.replace('AccountBO.', 'AccountModBO.'));
    const suffix = base.includes('.') ? base.split('.').pop()! : base;
    if (suffix && suffix !== base) add(suffix);
    return [...out];
  }

  private expandLovCatNames(base: string): string[] {
    const out = new Set<string>();
    const suffix = base.includes('.') ? base.split('.').pop()! : base;
    const prefixes = [base];
    if (base.startsWith('AccountModBO.')) prefixes.push(base.replace('AccountModBO.', 'AccountBO.'));
    else if (base.startsWith('AccountBO.')) prefixes.push(base.replace('AccountBO.', 'AccountModBO.'));
    for (const p of prefixes) {
      out.add(`Cat_${p}`);
      out.add(`CAT_${p}`);
      out.add(`3_Cat_${p}`);
      out.add(`Cat3_${p}`);
      out.add(`h_Cat_${p}`);
      out.add(`H_Cat_${p}`);
    }
    out.add(`Cat_AccountModBO.${suffix}`);
    out.add(`Cat_AccountBO.${suffix}`);
    out.add(`3_Cat_AccountModBO.${suffix}`);
    out.add(`3_Cat_AccountBO.${suffix}`);
    out.add(`h_Cat_AccountModBO.${suffix}`);
    out.add(`h_Cat_AccountBO.${suffix}`);
    return [...out];
  }

  /**
   * For a few LOV fields the display value is the same as the code and the exact Finacle
   * field name cannot be derived from the label (e.g. Title -> Salutation_code).
   * This helper returns known name patterns only for those cases.
   */
  private getRetailLovNameHints(baseKey: string, label: string): { code: string[]; cat: string[] } | null {
    const cleanLabel = (label || baseKey).replace(/[\s_-]+/g, '').toLowerCase();
    const cleanKey = baseKey.toLowerCase();
    const matches = (...needles: string[]) => needles.some(n => cleanKey === n || cleanLabel.includes(n));
    const build = (bases: string[]) => ({ code: bases.flatMap(b => this.expandLovCodeNames(b)), cat: bases.flatMap(b => this.expandLovCatNames(b)) });

    if (matches('title', 'salutation')) return build(['AccountModBO.Salutation_code', 'AccountBO.Salutation_code', 'Salutation_code']);
    if (matches('segment') && !matches('sub')) return build(['AccountModBO.Segmentation_Class', 'AccountBO.Segmentation_Class', 'Segmentation_Class']);
    if (matches('sector') && !matches('sub')) return build(['AccountModBO.Sector', 'AccountBO.Sector', 'Sector']);
    if (matches('subsector', 'subsector')) return build(['AccountModBO.Subsector', 'AccountBO.Subsector', 'Subsector']);
    if (matches('region')) return build(['AccountModBO.region', 'AccountModBO.Region', 'AccountModBO.REGION', 'AccountBO.region', 'AccountBO.Region', 'AccountBO.REGION', 'Region', 'REGION']);
    if (matches('tdstable', 'tdstbl', 'taxdeductedatsourcetable')) return build(['AccountModBO.Tds_tbl', 'AccountModBO.TDS_TBL', 'AccountBO.Tds_tbl', 'AccountBO.TDS_TBL', 'Tds_tbl', 'TDS_TBL']);
    if (matches('tdsid', 'taxdeductedatsourceid')) return build(['AccountModBO.TDSId', 'AccountBO.TDSId', 'TDSId']);
    if (matches('chargelevel', 'chargelevelcode')) return build(['AccountBO.ChargeLevelCode', 'AccountModBO.ChargeLevelCode', 'ChargeLevelCode']);
    if (matches('customertype', 'custtype')) return build(['AccountBO.Cust_type_code', 'AccountModBO.Cust_type_code', 'Cust_type_code']);
    if (matches('cityofbirth', 'placeofbirth', 'birth')) return build(['AccountBO.PlaceOfBirth', 'AccountModBO.PlaceOfBirth', 'PlaceOfBirth']);
    return null;
  }

  private getRetailLovBaseKeys(sectionName: string): string[] {
    const meta = (this.TD as any)._meta?.fields?.[sectionName];
    if (!meta || typeof meta !== 'object') return [];
    const keys = Object.keys(meta);

    // Field keys that are not LOV lookups even though their names/labels may match keywords.
    const nonLovKeys = new Set([
      'subSegment', 'nativeLanguage', 'preferredLanguage', 'preferredLocale',
      'primaryRelationshipManagerId', 'solId', 'relationshipStartDate', 'createdBy',
      'firstName', 'lastName', 'preferredName', 'shortName', 'dateOfBirth', 'nonResidentDate',
      'futureDateForError', 'fullName', 'minorIndicator', 'seniorCitizenApplicableDate',
      'nonResidentIndicator', 'staffIndicator', 'customerStatus', 'healthCode', 'priority',
      'customerSwiftCode', 'bankSwiftCodeIndicator', 'customerRating', 'availedTradeServices',
      'riskRating', 'submitForKyc', 'assetClassification', 'fcptExemption', 'preferredCalendar',
      'baseCcy', 'preferredCommunicationChannel', 'purgeAllowed', 'enableCrmAlerts',
      'enableEBanking', 'secondaryRelationshipManagerId', 'defaultChannelForAlerts',
      'baselProfilingRequired', 'gender'
    ]);

    // Skip a Code/Display companion only when the plain prefix also exists in metadata.
    const skipKeys = new Set<string>();
    for (const key of keys) {
      if (key.endsWith('Code')) {
        const prefix = key.slice(0, -4);
        if (prefix && keys.includes(prefix)) skipKeys.add(key);
      } else if (key.endsWith('Display')) {
        const prefix = key.slice(0, -7);
        if (prefix && keys.includes(prefix)) skipKeys.add(key);
      }
    }

    const keywordList = [
      'customer type', 'sector', 'region', 'tds', 'tax deducted', 'city of birth', 'charge level',
      'nationality', 'country of birth', 'country', 'foreign tax', 'title', 'segment',
      'marital', 'income type', 'employment type', 'nature of income', 'ccy', 'currency',
      'foreign tax reporting country', 'preferred locale', 'preferred language', 'native language'
    ];
    const isLovKeyword = (s: string) => keywordList.some(k => s.toLowerCase().includes(k));

    const out: string[] = [];
    for (const key of keys) {
      if (skipKeys.has(key) || nonLovKeys.has(key)) continue;
      const info = meta[key];
      const label = String(info?.label || '');
      const type = String(info?.type || 'text').toLowerCase();
      // Include explicitly typed LOV/select fields and any field whose name/label
      // matches a lookup keyword (e.g. "title" and "segment" are typed as text in the metadata).
      if (type === 'lov' || type === 'select' || isLovKeyword(label) || isLovKeyword(key)) {
        out.push(key);
      }
    }
    return [...new Set(out)];
  }

  // ==================== NAVIGATE TO NEW ENTITY ====================
  async navigateToNewEntity(): Promise<Page> {
    const page = this.workingPage;
    console.log('\n=== Navigating to New Entity (Retail) ===');

    // Click CIF Retail in Functionmain frame
    const functionMainFrame = page.frame({ name: 'Functionmain' });
    if (functionMainFrame) {
      await functionMainFrame.evaluate(() => {
        const el = document.getElementById('screen1');
        if (el) el.click();
      });
      console.log('\u2713 Clicked CIF Retail');
      await page.waitForTimeout(this.timeouts.medium);
    }

    // Use frame "1504" for CIF Retail menu (confirmed by diagnostics: view4="New Entity", subview41="Customer")
    // Finacle CRM menu items work even when hidden (CSS hidden but DOM-clickable)
    const menuFrame = page.frame({ name: '1504' });
    if (!menuFrame) {
      console.log('\u26a0 Menu frame "1504" not found');
    }

    if (menuFrame) {
      // Click "New Entity" (view4) to expand submenu
      await menuFrame.evaluate(() => {
        const el = document.getElementById('view4');
        if (el) el.click();
      });
      console.log('\u2713 Clicked New Entity (view4)');
      await page.waitForTimeout(this.timeouts.short);

      // Listen for popup BEFORE clicking Customer
      const customerPopupPromise = page.context().waitForEvent('page', { timeout: 30000 }).catch(() => null);

      // Click the "Customer" item by its visible text to avoid selecting Operations
      await this.clickMenuItem(menuFrame, page, 'Customer');
      console.log('\u2713 Clicked Customer');

      // Wait for popup or same-page load
      const customerPopup = await customerPopupPromise;
      if (customerPopup) {
        console.log(`\u2713 Customer form opened in new window: ${customerPopup.url()}`);
        this.workingPage = customerPopup as Page;
        customerPopup.on('dialog', async (d: Dialog) => {
          this.lastDialogMessages.push(d.message());
          console.log(`\ud83d\udce2 CustomerPage dialog: "${d.message().substring(0, 150)}"`);
          await d.accept().catch(() => {});
        });
        await customerPopup.waitForLoadState('domcontentloaded').catch(() => {});
      } else {
        console.log('Customer form loaded in same page');
      }
    } else {
      console.log('\u26a0 No menu frame found');
    }

    // Handle the EntityModFilter if it appears (Finacle CRM shows a filter page before the actual form)
    await page.waitForTimeout(this.timeouts.medium);
    await this.handleEntityModFilter(this.workingPage);

    return this.workingPage;
  }

  // ==================== HANDLE ENTITY MOD FILTER ====================
  private async handleEntityModFilter(page: Page): Promise<void> {
    // Find the EntityModFilter frame (userArea with EntityModFilter URL)
    const filterFrame = page.frames().find(f => {
      const url = f.url();
      return url.includes('EntityModFilter') && !url.includes('FilterUserArea');
    });
    if (!filterFrame) {
      console.log('  No EntityModFilter frame found — form may have loaded directly');
      return;
    }

    const fieldCount = await filterFrame.evaluate(() =>
      Array.from(document.querySelectorAll('input, select')).filter(el => {
        const r = (el as HTMLElement).getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length
    ).catch(() => 0);

    if (fieldCount === 0) {
      console.log('  EntityModFilter has no visible fields — likely already submitted');
      return;
    }

    console.log(`  EntityModFilter found with ${fieldCount} fields — inspecting options...`);

    // Log available options for TypeFilter and EntityTypeFilter
    const filterInfo = await filterFrame.evaluate(() => {
      const getOpts = (name: string) => {
        const sel = document.querySelector(`select[name="${name}"]`) as HTMLSelectElement;
        if (!sel) return { value: '', options: [] as string[] };
        return { value: sel.value, options: Array.from(sel.options).map(o => `${o.value}="${o.text.trim()}"`) };
      };
      return {
        type: getOpts('TypeFilter'),
        entityType: getOpts('EntityTypeFilter'),
        saveSubmit: getOpts('SaveSubmitFilter'),
        cifId: (document.querySelector('input[name="cifID"]') as HTMLInputElement)?.value || ''
      };
    }).catch(() => null);

    if (filterInfo) {
      console.log(`  TypeFilter: value="${filterInfo.type.value}", options=[${filterInfo.type.options.join(', ')}]`);
      console.log(`  EntityTypeFilter: value="${filterInfo.entityType.value}", options=[${filterInfo.entityType.options.join(', ')}]`);
      console.log(`  SaveSubmitFilter: value="${filterInfo.saveSubmit.value}", options=[${filterInfo.saveSubmit.options.join(', ')}]`);
      console.log(`  cifID: "${filterInfo.cifId}"`);

      // Set filter values for New Customer creation
      // TypeFilter should be "New" or similar for creating a new entity
      await filterFrame.evaluate(() => {
        const fire = (el: HTMLElement) => {  if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; }el.dispatchEvent(new Event('change', { bubbles: true })); };
        const typeFilter = document.querySelector('select[name="TypeFilter"]') as HTMLSelectElement;
        const entityTypeFilter = document.querySelector('select[name="EntityTypeFilter"]') as HTMLSelectElement;
        const saveSubmitFilter = document.querySelector('select[name="SaveSubmitFilter"]') as HTMLSelectElement;

        // Select "New" if available, otherwise keep current
        if (typeFilter) {
          for (const o of Array.from(typeFilter.options)) {
            if (o.text.trim().toLowerCase().includes('new') || o.value.toLowerCase().includes('new')) {
              typeFilter.value = o.value; fire(typeFilter); break;
            }
          }
        }
        // Select "Customer" if available
        if (entityTypeFilter) {
          for (const o of Array.from(entityTypeFilter.options)) {
            if (o.text.trim().toLowerCase().includes('customer') || o.value.toLowerCase().includes('customer')) {
              entityTypeFilter.value = o.value; fire(entityTypeFilter); break;
            }
          }
        }
        // Select "Submit" if available
        if (saveSubmitFilter) {
          for (const o of Array.from(saveSubmitFilter.options)) {
            if (o.text.trim().toLowerCase().includes('submit') || o.value.toLowerCase().includes('submit')) {
              saveSubmitFilter.value = o.value; fire(saveSubmitFilter); break;
            }
          }
        }
      }).catch(() => {});

      // Look for and click Submit button
      const submitBtn = filterFrame.locator('input[type="submit"], input[value="Submit"], input[value="Go"], input[name*="submit" i], button').first();
      if (await submitBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await submitBtn.click();
        console.log('  ✓ Submitted EntityModFilter');
      } else {
        // Try submitting the form directly
        await filterFrame.evaluate(() => {
          const forms = document.querySelectorAll('form');
          if (forms.length > 0) (forms[0] as HTMLFormElement).submit();
        }).catch(() => {});
        console.log('  ✓ Submitted EntityModFilter form directly');
      }
      await page.waitForTimeout(this.timeouts.long);
    }
  }

  // ==================== WAIT FOR CUSTOMER FORM ====================
  async waitForCustomerForm(): Promise<void> {
    const page = this.workingPage;
    console.log('\n=== Waiting for Customer Form ===');
    const deadline = Date.now() + 90000;
    let loggedOnce = false;
    const skipFrames = new Set(['', 'loginFrame', 'Fininfra', 'Functionmain', 'OutlookSyncHiddenFrame', 'DeleteSessionHiddenFrame', 'DeleteUserHiddenFrame', 'servletFrm', 'pollFrame', 'hiddenFrame', 'FilterArea', 'FilterForm']);
    const urlPatterns = ['AccountMod_det', 'Account_det', 'Mod_det', 'EntityMod'];

    while (Date.now() < deadline) {
      await page.waitForTimeout(this.timeouts.medium);

      // Log available frames periodically for debugging
      if (!loggedOnce) {
        loggedOnce = true;
        const frameInfo = page.frames().map(f => {
          const url = f.url();
          const name = f.name();
          const short = url.substring(url.lastIndexOf('/') + 1).substring(0, 80);
          return `  ${name || '(unnamed)'}: ${short}`;
        });
        console.log(`Available frames (${page.frames().length}):\n${frameInfo.join('\n')}`);
      }

      // Strategy 1: Look for frames matching known URL patterns (broadened to include EntityMod)
      for (const f of page.frames()) {
        try {
          const url = f.url();
          if (urlPatterns.some(p => url.includes(p)) && !url.includes('SSOblank') && !url.includes('FilterUserArea')) {
            const count = await f.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
            // Log field count for EntityMod frames on first pass
            if (!loggedOnce || count > 0) {
              const urlShort = url.substring(url.lastIndexOf('/') + 1).substring(0, 60);
              console.log(`  Frame "${f.name()}" (${urlShort}): ${count} visible fields`);
              // Also log what fields exist
              if (count > 0 && count <= 5) {
                const fieldInfo = await f.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map(el => `${el.tagName}[name=${(el as HTMLInputElement).name}]`).join(', ')).catch(() => '');
                console.log(`    Fields: ${fieldInfo}`);
              }
            }
            if (count > 5) { this.accountFrame = f; console.log(`\u2713 Customer form loaded with ${count} fields (URL matched: "${f.name()}")`); return; }
          }
        } catch (_) {}
      }

      // Strategy 2: Any content frame with many form fields
      let bestFrame: any = null;
      let bestCount = 0;
      for (const f of page.frames()) {
        if (skipFrames.has(f.name())) continue;
        const url = f.url();
        if (url.includes('SSOblank') || url.includes('blank.html') || url.includes('GenericFilter') || url.includes('SearchWorkArea') || url.includes('CorporateBO') || url.includes('SRMViewsToc') || url.includes('SRMFunction') || url.includes('SRMScreenTitle') || url.includes('SRMCacheMgr') || url.includes('SRMGlobalTools')) continue;
        try {
          const count = await f.evaluate(() => Array.from(document.querySelectorAll('input, select, textarea')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
          if (count > bestCount) { bestCount = count; bestFrame = f; }
        } catch (_) {}
      }
      if (bestFrame && bestCount > 10) {
        this.accountFrame = bestFrame;
        console.log(`\u2713 Customer form found via field count: ${bestCount} fields in frame "${bestFrame.name()}" (${bestFrame.url().substring(bestFrame.url().lastIndexOf('/') + 1).substring(0, 60)})`);
        return;
      }
      if (bestFrame && bestCount > 0 && !loggedOnce) {
        console.log(`  Best frame so far: "${bestFrame.name()}" with ${bestCount} fields`);
      }

      // Strategy 3: Check formDispFrame
      const fdf = page.frame({ name: 'formDispFrame' });
      if (fdf) {
        const fdfCount = await fdf.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
        if (fdfCount > 5) { this.accountFrame = fdf; console.log(`\u2713 Customer form found in formDispFrame: ${fdfCount} fields`); return; }
      }
    }
    // Last-resort fallback
    const fdf = page.frame({ name: 'formDispFrame' });
    if (fdf) this.accountFrame = fdf;
    console.log(this.accountFrame ? '\u2713 Customer form ready (fallback via formDispFrame)' : '\u26a0 Customer form NOT found - accountFrame is null');
  }

  // ==================== FILL BASIC INFO ====================
  async fillBasicInfo(): Promise<void> {
    console.log('\n========== BASIC INFO (General Tab) ==========');
    await this.captureEvidence('Retail Basic Info - before');
    const page = this.workingPage;
    const TD = this.TD;

    // Hide CoreServer menu
    for (const f of page.frames()) {
      await f.evaluate(() => {
        document.querySelectorAll('div, iframe, table, tr, td').forEach(el => {
          const text = (el as HTMLElement).innerText?.trim() || '';
          if (text === 'CoreServer' || text === 'Retail Banking') {
            const p = (el as HTMLElement).closest('table, div');
            if (p) (p as HTMLElement).style.display = 'none';
          }
        });
      }).catch(() => {});
    }

    await this.getRetailAccountFrame('fillBasicInfo start');
    if (!this.accountFrame) {
      // Last-resort: search all frames for the one with form fields
      console.log('⚠ accountFrame still null after reacquire — scanning all frames');
      for (const f of page.frames()) {
        try {
          const count = await f.evaluate(() => Array.from(document.querySelectorAll('input[name*="AccountModBO"], input[name*="AccountBO"]')).length).catch(() => 0);
          if (count > 0) { this.accountFrame = f; console.log(`  ✓ Found accountFrame with ${count} Account fields in "${f.name()}"`); break; }
        } catch (_) {}
      }
    }
    if (!this.accountFrame) {
      throw new Error('accountFrame is null — customer form not found. Cannot proceed with fillBasicInfo.');
    }

    // Title is handled later with the workbook-driven LOV helper so it uses the
    // CRM sheet value and does not force a popup lookup.

    // Fill Name, DOB, Gender, NRI details
    const fillResult = await this.accountFrame.evaluate((args: any) => {
      const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
      const setInp = (name: string, val: string) => { const inp = document.querySelector(`input[name="${name}"]`) as HTMLInputElement; if (inp) { inp.removeAttribute('readonly'); inp.value = val; fire(inp); } };
      const setSel = (name: string, val: string) => {
        const sel = document.querySelector(`select[name="${name}"]`) as HTMLSelectElement;
        if (sel) {
          // Exact match first, then includes match
          let matched = false;
          for (const o of Array.from(sel.options)) {
            if (o.text.trim().toUpperCase() === val.toUpperCase() || o.value.toUpperCase() === val.toUpperCase()) {
              sel.value = o.value; fire(sel); matched = true; break;
            }
          }
          if (!matched) {
            for (const o of Array.from(sel.options)) {
              if (o.text.trim().toUpperCase().includes(val.toUpperCase()) || o.value.toUpperCase().includes(val.toUpperCase())) {
                sel.value = o.value; fire(sel); break;
              }
            }
          }
        }
      };
      // Try multiple field name patterns for each name field
      const trySetMultiple = (names: string[], val: string) => {
        for (const name of names) {
          const inp = document.querySelector(`input[name="${name}"]`) as HTMLInputElement;
          if (inp) { inp.removeAttribute('readonly'); inp.value = val; fire(inp); return name; }
        }
        return '';
      };
      // Set ALL name fields — use correct Finacle field names discovered from form scan
      const fn = trySetMultiple(['AccountBO.Cust_First_Name', 'AccountModBO.firstName', 'ContactBO.firstName'], args.firstName);
      const ln = trySetMultiple(['AccountBO.Cust_Last_Name', 'AccountModBO.lastName', 'ContactBO.lastName'], args.lastName);
      const pn = trySetMultiple(['AccountBO.PreferredName', 'AccountModBO.PreferredName'], args.preferredName);
      const sn = trySetMultiple(['AccountBO.short_name', 'AccountModBO.shortName'], args.shortName);
      // Also set ContactBO name fields if they exist (separate from main account fields)
      trySetMultiple(['ContactBO.firstName'], args.firstName);
      trySetMultiple(['ContactBO.lastName'], args.lastName);
      // Scan ALL visible inputs and selects for diagnostics
      const nameFields = Array.from(document.querySelectorAll('input')).filter(i => {
        const r = i.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && i.type !== 'hidden';
      }).map(i => ({ n: i.name, v: i.value?.substring(0, 20) || '' })).slice(0, 30);
      // Also scan visible selects
      const selectFields = Array.from(document.querySelectorAll('select')).filter(s => {
        const r = s.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).map(s => ({ n: s.name, v: s.value, idx: s.selectedIndex })).slice(0, 20);
      // Set date fields by writing to every known code/display/hidden variant.
      // Finacle may use AccountBO.* or AccountModBO.*, and either the 3_ field or
      // the base field may be the visible display. We update all matches.
      const setDateField = (baseNames: string[], val: string) => {
        if (!val) return { setNames: [] as string[], firstName: '', firstValue: '' };
        const names = new Set<string>();
        for (const bn of baseNames) {
          names.add(bn);
          names.add(`3_${bn}`);
          names.add(`h_${bn}`);
          names.add(`H_${bn}`);
          names.add(`pi_${bn}`);
        }
        const setNames: string[] = [];
        let firstName = '';
        let firstValue = '';
        for (const n of names) {
          for (const inp of Array.from(document.querySelectorAll(`input[name="${n}"]`)) as HTMLInputElement[]) {
            if (inp.type === 'button') continue;
            inp.removeAttribute('readonly');
            inp.value = val;
            fire(inp);
            if (!firstName) { firstName = inp.name; firstValue = inp.value; }
            setNames.push(inp.name);
          }
        }
        return { setNames, firstName, firstValue };
      };
      const dobBases = ['AccountBO.Cust_DOB', 'AccountModBO.Cust_DOB', 'AccountBO.DateOfBirth', 'AccountModBO.DateOfBirth'];
      const nreBases = ['AccountBO.DateOfBecomingNRE', 'AccountModBO.DateOfBecomingNRE', 'AccountModBO.NRE_Date', 'AccountBO.NRE_Date'];
      const dobResult = setDateField(dobBases, args.dob);
      const nreResult = setDateField(nreBases, args.nreDate);
      setSel('AccountModBO.Gender', 'MALE');
      setSel('AccountModBO.CustomerNREFlg', 'Y');
      // Return what was actually set for logging
      const genderSel = document.querySelector('select[name="AccountModBO.Gender"]') as HTMLSelectElement;
      return {
        gender: genderSel?.options[genderSel?.selectedIndex]?.text || 'N/A',
        genderVal: genderSel?.value || 'N/A',
        dobDisplay: dobResult.firstValue, dobHidden: dobResult.setNames.join(', '),
        dobDisplayName: dobResult.firstName, dobHiddenName: dobResult.setNames.length ? 'set' : 'NONE',
        nreDisplayName: nreResult.firstName, nreHiddenName: nreResult.setNames.length ? 'set' : 'NONE',
        fieldNames: { fn, ln, pn, sn },
        nameFields: nameFields,
        selectFields: selectFields
      };
    }, {
      firstName: TD.customerData.firstName.toUpperCase(),
      lastName: TD.customerData.lastName.toUpperCase(),
      preferredName: TD.customerData.preferredName,
      shortName: TD.customerData.shortName,
      dob: TD.customerData.dateOfBirth,
      nreDate: TD.customerData.nonResidentDate
    }).catch(() => ({ gender: 'error', genderVal: 'error', dob: 'error' }));
    console.log(`\u2713 Name: ${TD.customerData.firstName} ${TD.customerData.lastName}, DOB: ${TD.customerData.dateOfBirth}`);
    if (typeof fillResult === 'object' && 'dobDisplayName' in fillResult) {
      console.log(`  Gender: "${fillResult.gender}" (val="${fillResult.genderVal}"), DOB display: "${fillResult.dobDisplay}" (${fillResult.dobDisplayName}), DOB hidden: "${fillResult.dobHidden}" (${fillResult.dobHiddenName})`);
      console.log(`  NRE display: ${fillResult.nreDisplayName}, NRE hidden: ${fillResult.nreHiddenName}`);
      console.log(`  Field names: fn=${fillResult.fieldNames?.fn}, ln=${fillResult.fieldNames?.ln}, pn=${fillResult.fieldNames?.pn}, sn=${fillResult.fieldNames?.sn}`);
      if (fillResult.nameFields) console.log(`  All name fields: ${JSON.stringify(fillResult.nameFields).substring(0, 500)}`);
      if (fillResult.selectFields) console.log(`  All selects: ${JSON.stringify(fillResult.selectFields).substring(0, 500)}`);
    }

    // Wait briefly for frame to stabilize after DOB/NRI events, then resolve Segment.
    await page.waitForTimeout(this.timeouts.short);
    await this.getRetailAccountFrame('Segment');

    // Segment — workbook-driven LOV resolved once. Allow popup fallback if direct entry fails.
    await this.resolveRetailLovPair(this.accountFrame, 'customerData', 'segment', { skipPopup: false }).catch((e) => {
      console.log(`  ⚠ Segment fill failed: ${(e as any).message?.substring(0, 80)}`);
    });

    // SubSegment is a native dropdown that is disabled until Segment is selected.
    // Wait for it to be enabled and contain the workbook value before selecting.
    const subSegmentValue = String(TD.customerData.subSegmentDisplay || TD.customerData.subSegment || '').trim();
    if (subSegmentValue) {
      const subSegNames = ['AccountModBO.SubSegment', 'AccountModBO.Sub_Segment', 'AccountBO.SubSegment', 'AccountBO.Sub_Segment'];
      const subSegmentSet = await this.waitForSelectEnabled(this.accountFrame, subSegNames, subSegmentValue, 'Sub Segment');
      for (let retry = 0; retry < 3; retry++) {
        try {
          const ok = await this.setSelect(this.accountFrame, subSegNames, subSegmentValue, 'Sub Segment');
          if (ok) {
            await page.waitForTimeout(this.timeouts.short);
            await this.syncSelectHiddenFields(this.accountFrame);
            console.log(`\u2713 SubSegment: ${subSegmentValue}`);
            break;
          }
          if (retry < 2) {
            console.log(`  \u26a0 SubSegment not available yet, retrying...`);
            await this.refreshAccountFrame('SubSegment retry');
            await this.waitForSelectEnabled(this.accountFrame, subSegNames, subSegmentValue, 'Sub Segment');
          }
        } catch (e) {
          console.log(`  \u26a0 SubSegment fill attempt ${retry + 1} failed: ${(e as any).message?.substring(0, 80) || e}`);
          await this.refreshAccountFrame('SubSegment retry');
          await this.waitForSelectEnabled(this.accountFrame, subSegNames, subSegmentValue, 'Sub Segment');
        }
      }
      if (!subSegmentSet) {
        console.log(`  \u26a0 SubSegment select did not become enabled with "${subSegmentValue}"`);
      }
    }

    await this.refreshAccountFrame('before SOL ID');

    // SOL ID
    try {
      const solIdLoc = this.accountFrame.locator('input[name="AccountBO.Primary_sol_id"]').first();
      if (await solIdLoc.isVisible({ timeout: 5000 }).catch(() => false)) {
        await solIdLoc.fill(TD.customerData.solId).catch(async () => {
          await this.reacquireAccountFrame('SOL ID fallback');
          await this.accountFrame?.evaluate((s: string) => { const el = document.querySelector('input[name="AccountBO.Primary_sol_id"]') as HTMLInputElement; if (el) { el.value = s; el.dispatchEvent(new Event('change', { bubbles: true })); } }, TD.customerData.solId).catch(() => {});
        });
      }
      console.log(`\u2713 SOL ID: ${TD.customerData.solId}`);
    } catch (e) {
      console.log(`  \u26a0 SOL ID could not be filled: ${(e as Error).message?.substring(0, 80)}`);
    }

    // CRM Alerts
    await this.accountFrame.locator('select[name="AccountModBO.Enable_Alerts"]').selectOption('Y').catch(() => {});
    console.log('\u2713 CRM Alerts: Y');

    // Preferred Locale (lookup/LOV driven)
    const preferredLocaleValue = String(TD.customerData.preferredLocale || '').trim();
    if (preferredLocaleValue) {
      let preferredLocaleSet = false;
      const candidates = [this.accountFrame, ...page.frames()].filter(f => f && typeof f.evaluate === 'function');
      for (const f of candidates) {
        const hasField = await f.evaluate((name: string) => !!document.querySelector(`input[name="${name}"], select[name="${name}"]`), 'Cat_PsychographicBO.Preferred_Locale').catch(() => false);
        if (hasField) {
          preferredLocaleSet = await this.setLovByFieldName(f, 'Cat_PsychographicBO.Preferred_Locale', preferredLocaleValue, 'Preferred Locale').catch(() => false);
          if (preferredLocaleSet) break;
        }
      }
      if (!preferredLocaleSet) {
        for (const f of candidates) {
          try {
            await f.evaluate((locale: string) => {
              const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
              const catInput = document.querySelector('input[name="Cat_PsychographicBO.Preferred_Locale"]') as HTMLInputElement;
              if (catInput) { catInput.removeAttribute('readonly'); catInput.value = locale; fire(catInput); }
              const codeInput = document.querySelector('input[name="PsychographicBO.Preferred_Locale"]') as HTMLInputElement;
              if (codeInput) { codeInput.value = locale; fire(codeInput); }
            }, preferredLocaleValue);
          } catch (_) {}
        }
      }
      console.log(`\u2713 Preferred Locale: ${preferredLocaleValue}`);
    }
    const genericCustomerData = { ...this.TD.customerData };
    // Delete keys handled by the workbook-driven LOV helper and other explicit setters
    // so the generic metadata filler does not duplicate or overwrite them.
    for (const k of [
      'title', 'subSegment', 'subSegmentDisplay', 'segment', 'segmentDisplay',
      'sector', 'sectorCode', 'sectorDisplay',
      'subSector', 'subSectorCode', 'subSectorDisplay',
      'region', 'regionDisplay',
      'tdsTable', 'tdsTableDisplay',
      'tdsId', 'tdsIdDisplay',
      'customerType', 'customerTypeDisplay',
      'cityOfBirth', 'cityOfBirthCode', 'cityOfBirthDisplay',
      'chargeLevel', 'chargeLevelCode', 'chargeLevelDisplay',
      'preferredLocale', 'primaryRelationshipManagerId', 'solId'
    ]) {
      delete (genericCustomerData as any)[k];
    }
    await this.fillSectionByMeta(this.accountFrame, 'customerData', genericCustomerData, this.TD._meta).catch(() => {});

    // Resolve workbook-driven LOV code/display pairs via direct code entry + CRM auto-resolution.
    // Use metadata when available; otherwise fall back to the known Basic Info LOV keys.
    let basicLovBaseKeys = this.getRetailLovBaseKeys('customerData');
    if (basicLovBaseKeys.length === 0) {
      // Legacy static fallback: these keys match the CRM sheet columns, not values.
      basicLovBaseKeys = ['title', 'segment', 'sector', 'region', 'tdsTable', 'chargeLevelCode'];
    } else {
      // Exclude fields handled explicitly above or by setTitleAndSubSegment, and native selects without a display companion.
      const excluded = new Set(['preferredLocale', 'primaryRelationshipManagerId', 'solId', 'segment', 'title', 'customerType', 'cityOfBirth']);
      basicLovBaseKeys = basicLovBaseKeys.filter(k => !excluded.has(k));
    }
    for (const baseKey of basicLovBaseKeys) {
      await this.resolveRetailLovPair(this.accountFrame, 'customerData', baseKey, { skipPopup: false }).catch(() => {});
    }

    // Resolve Customer Type and City of Birth code/display pairs from the workbook.
    // If the new *_Code columns are present, write the code and display directly
    // without opening the LOV popup. When only display text is available, use the
    // existing LOV popup fallback to resolve the real code/display pair instead of
    // typing the display value into the code field, which causes Finacle to append a *.
    const setLovFromSheet = async (baseKey: string, fallbackLabel: string) => {
      const section = TD.customerData as any;
      const resolved = this.getRetailLovCodeAndDisplay(section, baseKey);
      if (!resolved.code) return false;
      const label = this.getRetailLovLabel('customerData', baseKey);
      const target = await this.getRetailAccountFrame(`setLovFromSheet ${label}`) || this.accountFrame;

      // When the workbook only provides display text (no *_Code column), the value
      // cannot be used as the LOV code. Use the dynamic LOV popup fallback to resolve
      // the actual code/display pair without hardcoding values.
      const hasCodeColumn = !!String(section[baseKey + 'Code'] || '').trim();
      if (!hasCodeColumn) {
        await this.resolveRetailLovPair(target, 'customerData', baseKey, { label: fallbackLabel, popupOnly: true }).catch(() => {});
      } else {
        const display = resolved.display || resolved.code;
        const ok = await this.setRetailLovFieldDirectly(target, 'customerData', baseKey, resolved.code, display);
        if (ok) {
          await this.syncRetailLovHiddenFields(target, baseKey, label, resolved.code, display).catch(() => {});
          this.persistRetailLovValues(section, resolved.codeKey, baseKey, resolved.displayKey, resolved.code, display);
          console.log(`\u2713 ${label}: ${resolved.code}${resolved.display ? ' / ' + resolved.display : ''}`);
        } else {
          return false;
        }
      }

      const finalResolved = this.getRetailLovCodeAndDisplay(section, baseKey);
      return this.isRetailLovValueSet(target, baseKey, label, finalResolved.code, finalResolved.display || '').catch(() => false);
    };

    const customerTypeVal = String(TD.customerData.customerType || '').trim();
    if (customerTypeVal) {
      if (!(await setLovFromSheet('customerType', 'Customer Type'))) {
        await this.resolveRetailLovPair(this.accountFrame, 'customerData', 'customerType', { label: 'Customer Type' }).catch(() => {});
      }
    }
    const cityOfBirthVal = String(TD.customerData.cityOfBirth || '').trim();
    if (cityOfBirthVal) {
      if (!(await setLovFromSheet('cityOfBirth', 'City of Birth'))) {
        await this.resolveRetailLovPair(this.accountFrame, 'customerData', 'cityOfBirth', { label: 'City of Birth' }).catch(() => {});
      }
    }

    // Re-apply Title and Sub-segment last so later generic fills cannot wipe them.
    await this.setTitleAndSubSegment();

    // Finish remaining Basic Info fields (native language, defaults, tax certification)
    // then sync hidden fields and capture evidence for the General tab.
    await this.completeBasicInfoCommonFields();
  }

  /**
   * Re-apply Title and Sub-segment code/display values and their hidden fields.
   * These two fields are LOV/code-display pairs and are frequently cleared by generic fills.
   */
  private async setTitleAndSubSegment(): Promise<void> {
    await this.getRetailAccountFrame('setTitleAndSubSegment');
    if (!this.accountFrame) this.accountFrame = this.getDemoFrame();
    const TD = this.TD;
    const subSegmentValue = String(TD.customerData.subSegmentDisplay || TD.customerData.subSegment || '').trim();

    // Title: resolve workbook-driven code/display pair via direct code entry.
    await this.resolveRetailLovPair(this.accountFrame, 'customerData', 'title', { skipPopup: true }).catch(() => {});

    // Sub-segment: set the visible select and then sync all hidden/display inputs
    if (subSegmentValue) {
      await this.waitForSelectEnabled(this.accountFrame, ['AccountModBO.SubSegment', 'AccountModBO.Sub_Segment', 'AccountBO.SubSegment', 'AccountBO.Sub_Segment'], subSegmentValue, 'Sub Segment');
      await this.setSelect(
        this.accountFrame,
        ['AccountModBO.SubSegment', 'AccountModBO.Sub_Segment', 'AccountBO.SubSegment', 'AccountBO.Sub_Segment'],
        subSegmentValue,
        'Sub Segment'
      ).catch(() => {});
      // Make sure the selected value is propagated to hidden code and display inputs
      await this.syncSelectHiddenFields(this.accountFrame);
    }
  }

  /**
   * Poll a native <select> until it is enabled and contains a workbook-matching option.
   * Dependent dropdowns (e.g. Sub-segment) are disabled until their parent field is set.
   */
  private async waitForSelectEnabled(frame: any, names: string[], match: string, label: string, timeoutMs = 8000): Promise<boolean> {
    if (!frame) return false;
    const page = this.workingPage;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const ok = await frame.evaluate((args: { names: string[]; match: string }) => {
        const normalize = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const v = String(args.match || '').toUpperCase().replace(/\*/g, '').trim();
        for (const n of args.names) {
          const sel = document.querySelector(`select[name="${n}"]`) as HTMLSelectElement;
          if (!sel || sel.disabled) continue;
          if (sel.options.length <= 1 && v) continue;
          if (!v) return true;
          for (const o of sel.options) {
            const ot = o.text.trim().toUpperCase().replace(/\*+$/g, '');
            const ov = o.value.toUpperCase().replace(/\*+$/g, '');
            if (ot === v || ov === v || normalize(ot) === normalize(v) || normalize(ov) === normalize(v) ||
                normalize(ot).startsWith(normalize(v)) || normalize(ov).startsWith(normalize(v)) ||
                ot.includes(v) || ov.includes(v) || o.text.trim().toLowerCase().includes(v.toLowerCase())) {
              return true;
            }
          }
        }
        return false;
      }, { names, match }).catch(() => false);
      if (ok) { console.log(`\u2713 ${label} select ready`); return true; }
      await page.waitForTimeout(300).catch(() => {});
    }
    console.log(`\u26a0 Timeout waiting for ${label} select to be enabled${match ? ' with "' + match + '"' : ''}`);
    return false;
  }

  /**
   * Safety-net re-application of Basic Info values across the active account frame
   * and any Basic-Info-related iframes. The CRM form can reload during tab navigation
   * / LOV popups, so call this before final Submit to ensure names, DOB, gender,
   * title, segment, sub-segment and all LOV code/display pairs are present.
   */
  private async ensureBasicInfoValues(target?: any): Promise<string[]> {
    const page = this.workingPage;
    const TD = this.TD;
    const allFixes: string[] = [];

    // Re-apply values to the active account frame only. Iterating every page frame
    // caused repeated LOV attempts and large logs without improving reliability.
    const candidates: any[] = [];
    if (target) candidates.push(target);
    await this.getRetailAccountFrame('ensureBasicInfoValues');
    if (this.accountFrame) candidates.push(this.accountFrame);
    if (this.mainAccountFrame && this.mainAccountFrame !== this.accountFrame) candidates.push(this.mainAccountFrame);
    const formDisp = page.frame({ name: 'formDispFrame' });
    if (formDisp && !candidates.includes(formDisp)) candidates.push(formDisp);

    const frames = candidates.filter(f => f && typeof f.evaluate === 'function');
    if (!frames.length) {
      console.log('  ⚠ Cannot find Basic Info frame for final re-apply');
      return [];
    }

    // Pick a single active account frame; do not re-apply the same LOV fields across
    // every candidate frame, which produced repeated lookup attempts and huge logs.
    const activeFrame = this.accountFrame || this.mainAccountFrame || formDisp || target;

    const args = {
      firstName: String(TD.customerData.firstName || '').toUpperCase(),
      lastName: String(TD.customerData.lastName || '').toUpperCase(),
      preferredName: String(TD.customerData.preferredName || ''),
      shortName: String(TD.customerData.shortName || ''),
      dob: String(TD.customerData.dateOfBirth || ''),
      nreDate: String(TD.customerData.nonResidentDate || ''),
      title: String(TD.customerData.title || ''),
      segment: String(TD.customerData.segment || ''),
      segmentDisplay: String((TD.customerData as any).segmentDisplay || ''),
      subSegment: String(TD.customerData.subSegment || ''),
      subSegmentDisplay: String((TD.customerData as any).subSegmentDisplay || ''),
      sector: String((TD.customerData as any).sector || ''),
      sectorDisplay: String((TD.customerData as any).sectorDisplay || ''),
      subSector: String((TD.customerData as any).subSector || ''),
      subSectorCode: String((TD.customerData as any).subSectorCode || ''),
      region: String((TD.customerData as any).region || ''),
      regionDisplay: String((TD.customerData as any).regionDisplay || ''),
      tdsTable: String((TD.customerData as any).tdsTable || ''),
      tdsTableDisplay: String((TD.customerData as any).tdsTableDisplay || ''),
      cityOfBirth: String((TD.customerData as any).cityOfBirth || ''),
      cityOfBirthDisplay: String((TD.customerData as any).cityOfBirthDisplay || ''),
      customerType: String((TD.customerData as any).customerType || ''),
      customerTypeDisplay: String((TD.customerData as any).customerTypeDisplay || ''),
      chargeLevel: String((TD.customerData as any).chargeLevelCode || (TD.customerData as any).chargeLevel || ''),
      chargeLevelDisplay: String((TD.customerData as any).chargeLevelDisplay || (TD.customerData as any).chargeLevelCode || (TD.customerData as any).chargeLevel || ''),
      preferredLocale: String(TD.customerData.preferredLocale || ''),
      preferredLanguage: String(TD.customerData.preferredLanguage || TD.customerData.nativeLanguage || ''),
      nativeLanguage: String(TD.customerData.nativeLanguage || ''),
      defaultChannel: String(TD.customerData.defaultChannelForAlerts || 'BRANCH').toUpperCase(),
      solId: String(TD.customerData.solId || ''),
      rmId: String(TD.customerData.primaryRelationshipManagerId || '')
    };

    // Re-apply workbook-driven LOV code/display pairs first so any hidden field
    // variants are populated before the generic safeguard runs.
    const lovBaseKeys = this.getRetailLovBaseKeys('customerData').length
      ? this.getRetailLovBaseKeys('customerData').filter(k => !['preferredLocale', 'primaryRelationshipManagerId', 'solId'].includes(k))
      : ['title', 'segment', 'customerType', 'sector', 'region', 'tdsTable', 'cityOfBirth', 'chargeLevelCode'];
    for (const baseKey of lovBaseKeys) {
      if (!activeFrame) break;
      await this.resolveRetailLovPair(activeFrame, 'customerData', baseKey, { skipPopup: false }).catch(() => {});
    }

    const directives: any[] = [
      { label: 'firstName', value: args.firstName, match: args.firstName, codeNames: ['AccountBO.Cust_First_Name', 'AccountModBO.Cust_First_Name', 'AccountModBO.firstName', 'AccountBO.firstName', 'ContactBO.firstName', 'ContactBO.Cust_First_Name'], displayNames: ['Cat_AccountBO.Cust_First_Name', 'Cat_AccountModBO.Cust_First_Name'], selectNames: [] },
      { label: 'lastName', value: args.lastName, match: args.lastName, codeNames: ['AccountBO.Cust_Last_Name', 'AccountModBO.Cust_Last_Name', 'AccountModBO.lastName', 'AccountBO.lastName', 'ContactBO.lastName', 'ContactBO.Cust_Last_Name'], displayNames: ['Cat_AccountBO.Cust_Last_Name', 'Cat_AccountModBO.Cust_Last_Name'], selectNames: [] },
      { label: 'preferredName', value: args.preferredName, match: args.preferredName, codeNames: ['AccountBO.PreferredName', 'AccountModBO.PreferredName', 'AccountBO.Preferred_Name', 'AccountModBO.Preferred_Name'], displayNames: ['Cat_AccountBO.PreferredName', 'Cat_AccountModBO.PreferredName'], selectNames: [] },
      { label: 'shortName', value: args.shortName, match: args.shortName, codeNames: ['AccountBO.short_name', 'AccountModBO.short_name', 'AccountModBO.shortName', 'AccountBO.shortName'], displayNames: ['Cat_AccountBO.short_name', 'Cat_AccountModBO.short_name'], selectNames: [] },
      { label: 'dobDisplay', value: args.dob, match: args.dob, codeNames: ['3_AccountBO.Cust_DOB', '3_AccountModBO.Cust_DOB'], displayNames: [], selectNames: [] },
      { label: 'dobHidden', value: args.dob, match: args.dob, codeNames: ['AccountBO.Cust_DOB', 'AccountModBO.Cust_DOB'], displayNames: [], selectNames: [] },
      { label: 'nreDateDisplay', value: args.nreDate, match: args.nreDate, codeNames: ['3_AccountBO.DateOfBecomingNRE', '3_AccountModBO.NRE_Date'], displayNames: [], selectNames: [] },
      { label: 'nreDateHidden', value: args.nreDate, match: args.nreDate, codeNames: ['AccountBO.DateOfBecomingNRE', 'AccountModBO.NRE_Date'], displayNames: [], selectNames: [] },
      { label: 'gender', value: 'MALE', match: 'MALE', codeNames: ['AccountModBO.Gender', 'AccountBO.Gender'], displayNames: [], selectNames: ['AccountModBO.Gender', 'AccountBO.Gender'] },
      { label: 'nre', value: 'Y', match: 'Y', codeNames: ['AccountModBO.CustomerNREFlg', 'AccountBO.CustomerNREFlg'], displayNames: [], selectNames: ['AccountModBO.CustomerNREFlg', 'AccountBO.CustomerNREFlg'] },
      { label: 'subSegment', value: args.subSegment, match: args.subSegment, codeNames: ['AccountModBO.SubSegment', 'AccountModBO.Sub_Segment', 'AccountBO.SubSegment', 'AccountBO.Sub_Segment'], displayNames: ['Cat_AccountModBO.SubSegment', 'Cat_AccountModBO.Sub_Segment', 'Cat_AccountBO.SubSegment', 'Cat_AccountBO.Sub_Segment'], selectNames: ['AccountModBO.SubSegment', 'AccountModBO.Sub_Segment', 'AccountBO.SubSegment', 'AccountBO.Sub_Segment'] },
      { label: 'nativeLang', value: String(args.nativeLanguage || 'ENGLISH').toUpperCase(), match: String(args.nativeLanguage || 'ENGLISH').toUpperCase(), codeNames: ['AccountModBO.NativeLangCode', 'AccountBO.NativeLangCode'], displayNames: ['Cat_AccountModBO.NativeLangCode', 'Cat_AccountBO.NativeLangCode'], selectNames: ['AccountModBO.NativeLangCode', 'AccountBO.NativeLangCode'] },
      // Preferred Locale is handled by setLovByFieldName so the LOV popup can resolve code/display.
      { label: 'preferredLanguage', value: args.preferredLanguage, match: args.preferredLanguage, codeNames: ['AccountModBO.Cust_Language', 'AccountBO.Cust_Language'], displayNames: ['Cat_AccountModBO.Cust_Language', 'Cat_AccountBO.Cust_Language'], selectNames: [] },
      { label: 'defaultChannel', value: String(args.defaultChannel || 'BRANCH').toUpperCase(), match: String(args.defaultChannel || 'BRANCH').toUpperCase(), codeNames: ['AccountModBO.DefaultChannel_Alert', 'AccountBO.DefaultChannel_Alert'], displayNames: ['Cat_AccountModBO.DefaultChannel_Alert', 'Cat_AccountBO.DefaultChannel_Alert'], selectNames: ['AccountModBO.DefaultChannel_Alert', 'AccountBO.DefaultChannel_Alert'] },
      { label: 'minor', value: 'N', match: 'N', codeNames: ['AccountModBO.CustomerMinor', 'AccountBO.CustomerMinor'], displayNames: [], selectNames: ['AccountModBO.CustomerMinor', 'AccountBO.CustomerMinor'] },
      { label: 'ebank', value: 'N', match: 'N', codeNames: ['AccountModBO.IsEbankingEnabled', 'AccountBO.IsEbankingEnabled'], displayNames: [], selectNames: ['AccountModBO.IsEbankingEnabled', 'AccountBO.IsEbankingEnabled'] },
      { label: 'solId', value: args.solId, match: args.solId, codeNames: ['AccountBO.Primary_sol_id', 'AccountModBO.Primary_sol_id'], displayNames: [], selectNames: [] },
      { label: 'rmId', value: args.rmId, match: args.rmId, codeNames: ['Acc_manager', 'AccountModBO.Acc_manager', 'AccountBO.Acc_manager'], displayNames: [], selectNames: [] },
      { label: 'title', value: args.title, match: args.title, codeNames: ['AccountModBO.Salutation_code', 'AccountBO.Salutation_code', 'Salutation_code'], displayNames: ['Cat_AccountModBO.Salutation_code', 'Cat_AccountBO.Salutation_code'], selectNames: [] },
      { label: 'segment', value: args.segment, match: args.segmentDisplay, codeNames: ['AccountModBO.Segmentation_Class', 'AccountBO.Segmentation_Class', 'Segmentation_Class'], displayNames: ['Cat_AccountModBO.Segmentation_Class', 'Cat_AccountBO.Segmentation_Class'], selectNames: [] },
      { label: 'sector', value: args.sector, match: args.sectorDisplay, codeNames: ['AccountModBO.Sector', 'AccountBO.Sector', 'Sector'], displayNames: ['Cat_AccountModBO.Sector', 'Cat_AccountBO.Sector'], selectNames: [] },
      { label: 'subSector', value: args.subSectorCode, match: args.subSector, codeNames: ['AccountModBO.Subsector', 'AccountBO.Subsector', 'Subsector'], displayNames: ['Cat_AccountModBO.Subsector', 'Cat_AccountBO.Subsector'], selectNames: [] },
      { label: 'region', value: args.region, match: args.regionDisplay, codeNames: ['AccountModBO.region', 'AccountModBO.Region', 'AccountBO.region', 'AccountBO.Region', '3_AccountModBO.region', '3_AccountBO.region'], displayNames: ['Cat_AccountModBO.region', 'Cat_AccountModBO.Region', 'Cat_AccountBO.region', 'Cat_AccountBO.Region'], selectNames: [] },
      { label: 'tdsTable', value: args.tdsTable, match: args.tdsTableDisplay, codeNames: ['AccountModBO.Tds_tbl', 'AccountModBO.TDS_TBL', 'AccountBO.Tds_tbl', 'AccountBO.TDS_TBL'], displayNames: ['Cat_AccountModBO.Tds_tbl', 'Cat_AccountBO.Tds_tbl'], selectNames: [] },
      { label: 'cityOfBirth', value: args.cityOfBirth, match: args.cityOfBirthDisplay, codeNames: ['AccountModBO.PlaceOfBirth', 'AccountBO.PlaceOfBirth', 'AccountModBO.CityOfBirth', 'AccountBO.CityOfBirth', 'AccountModBO.Cust_Birth_City', 'AccountBO.Cust_Birth_City'], displayNames: ['Cat_AccountModBO.PlaceOfBirth', 'Cat_AccountBO.PlaceOfBirth', 'Cat_AccountModBO.CityOfBirth', 'Cat_AccountBO.CityOfBirth'], selectNames: [] },
      { label: 'customerType', value: args.customerType, match: args.customerTypeDisplay, codeNames: ['AccountModBO.CustomerType', 'AccountModBO.Cust_type_code', 'AccountBO.CustomerType', 'AccountBO.Cust_type_code'], displayNames: ['Cat_AccountModBO.CustomerType', 'Cat_AccountModBO.Cust_type_code', 'Cat_AccountBO.CustomerType', 'Cat_AccountBO.Cust_type_code'], selectNames: [] },
      { label: 'chargeLevel', value: args.chargeLevel, match: args.chargeLevelDisplay, codeNames: ['AccountModBO.ChargeLevelCode', 'AccountBO.ChargeLevelCode'], displayNames: ['Cat_AccountModBO.ChargeLevelCode', 'Cat_AccountBO.ChargeLevelCode'], selectNames: [] }
    ];

    const evalBody = (args: any) => {
      const getCore = (s: string) => String(s || '').replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '').trim();
      const fire = (el: HTMLElement) => {
        const inp = el as HTMLInputElement;
        const type = String(inp.type || '').toLowerCase();
        const name = inp.name || '';
        const n = name.toUpperCase();
        const isDisplay = /^Cat_/i.test(name) || /^CAT_/i.test(name) || /^cat_/i.test(name);
        const isDateLike = /^3_/i.test(name) && /(DOB|DATE|NRE)/i.test(name);
        // Hidden/pi_ fields always fire. Visible SELECT/TEXTAREA fire. Plain text inputs fire
        // unless they are LOV display fields, date display fields, or LOV code inputs that have
        // a Cat_ display companion / LOV button (avoid re-opening popups / appending *).
        if (type !== 'hidden' && !/^pi_/i.test(name)) {
          if (el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') { /* continue */ }
          else if (type !== 'text' && type !== 'tel' && type !== '') return;
          else if (isDisplay || isDateLike) return;
          const core = getCore(name).toUpperCase();
          if (core && (document.querySelector(`input[name^="Cat_"][name*="${core}"]`) || document.querySelector(`input[name^="btnone_"][name*="${core}"]`) || document.querySelector(`input[name^="btntwo_"][name*="${core}"]`))) return;
        }
        if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; }
        el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true }));
      };
      const setPi = (base: string): void => {
        if (!base) return;
        const b = base.toUpperCase();
        for (const pi of Array.from(document.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
          const pn = pi.name || '';
          if (!/^pi_/i.test(pn)) continue;
          const stripped = pn.replace(/^((3_|h_|H_|pi_|PI_|AccountBO\.|AccountModBO\.|Cat_|cat_|CAT_)+)/gi, '').trim().toUpperCase();
          if (stripped === b) {
            (pi as any).disabled = false;
            pi.removeAttribute('readonly');
            (pi as HTMLInputElement).value = '1'; fire(pi as HTMLElement);
          }
        }
      };
      const setInput = (names: string[], codeVal: string, displayVal: string): boolean => {
        if (!codeVal && !displayVal) return false;
        const strip = getCore;
        const isDisplayName = (s: string) => /cat_/i.test(s);
        let any = false;
        let core = '';
        for (const n of names) {
          core = strip(n);
          if (core) break;
        }
        for (const n of names) {
          const isDisplay = isDisplayName(n);
          const val = isDisplay ? (displayVal || codeVal) : codeVal;
          const base = strip(n);
          for (const el of Array.from(document.querySelectorAll(`input[name="${n}"], select[name="${n}"], textarea[name="${n}"]`)) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
            if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'button') continue;
            if (el.tagName === 'SELECT') {
              const sel = el as HTMLSelectElement;
              const v = val.toUpperCase();
              for (const o of Array.from(sel.options)) {
                if (o.text.trim().toUpperCase() === v || o.value.toUpperCase() === v) {
                  if (sel.value !== o.value) { sel.value = o.value; fire(sel); }
                  any = true; break;
                }
              }
              if (!any) {
                for (const o of Array.from(sel.options)) {
                  if (o.text.trim().toUpperCase().includes(v) || o.value.toUpperCase().includes(v)) {
                    if (sel.value !== o.value) { sel.value = o.value; fire(sel); }
                    any = true; break;
                  }
                }
              }
              continue;
            }
            const inp = el as HTMLInputElement;
            if (inp.value !== val) {
              if (isDisplay && !val) {
                any = true;
                continue;
              }
              inp.removeAttribute('readonly');
              inp.removeAttribute('disabled');
              inp.value = val; fire(inp);
              if (!isDisplay && base) setPi(base);
            }
            any = true;
          }
          // Also sync hidden h_/3_/H_ variants for this name.
          for (const prefix of ['h_', 'H_', '3_']) {
            const hiddenName = prefix + n.replace(/^((3_|h_|H_)+)/gi, '');
            for (const h of Array.from(document.querySelectorAll(`input[type="hidden"][name="${hiddenName}"]`)) as HTMLInputElement[]) {
              const isHDisplay = /cat_/i.test(h.name || '');
              const targetVal = isHDisplay ? (displayVal || codeVal) : codeVal;
              if (h.value !== targetVal) { h.value = targetVal; fire(h); }
              if (!isHDisplay && base) setPi(base);
              any = true;
            }
          }
        }
        // Fallback: find any input/select/textarea (visible or hidden) whose stripped core name matches.
        if (core) {
          for (const el of Array.from(document.querySelectorAll('input, select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
            if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'button') continue;
            const n = el.name || '';
            if (!n) continue;
            const hCore = strip(n);
            if (!hCore || hCore.toUpperCase() !== core.toUpperCase()) continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 && r.height === 0 && (el as HTMLInputElement).type !== 'hidden') continue;
            const isDisplay = /cat_/i.test(n);
            const val = isDisplay ? (displayVal || codeVal) : codeVal;
            if (el.tagName === 'SELECT') {
              const sel = el as HTMLSelectElement;
              const v = String(val).toUpperCase();
              let matched = false;
              for (const o of Array.from(sel.options)) {
                if (o.text.trim().toUpperCase() === v || o.value.toUpperCase() === v) { if (sel.value !== o.value) { sel.value = o.value; fire(sel); } matched = true; break; }
                if (o.text.trim().toUpperCase().includes(v) || o.value.toUpperCase().includes(v)) { if (sel.value !== o.value) { sel.value = o.value; fire(sel); } matched = true; break; }
              }
              if (matched) any = true;
              continue;
            }
            const inp = el as HTMLInputElement;
            if (inp.value !== val) {
              if (isDisplay && !val) { any = true; continue; }
              inp.removeAttribute('readonly');
              inp.removeAttribute('disabled');
              inp.value = val; fire(inp);
              if (!isDisplay && hCore) setPi(hCore);
            }
            any = true;
          }
        }
        return any;
      };
      const setSelect = (names: string[], match: string): boolean => {
        if (!match) return false;
        const v = match.toUpperCase();
        for (const n of names) {
          const sel = document.querySelector(`select[name="${n}"]`) as HTMLSelectElement;
          if (sel) {
            for (const o of Array.from(sel.options)) {
              if (o.text.trim().toUpperCase() === v || o.value.toUpperCase() === v) {
                if (sel.value !== o.value) { sel.value = o.value; fire(sel); return true; }
                return true;
              }
            }
            for (const o of Array.from(sel.options)) {
              if (o.text.trim().toUpperCase().includes(v) || o.value.toUpperCase().includes(v)) {
                if (sel.value !== o.value) { sel.value = o.value; fire(sel); return true; }
                return true;
              }
            }
          }
        }
        // Broad fallback: any visible select whose stripped core name matches one of the provided names.
        const strip = getCore;
        const coreSet = new Set<string>();
        for (const n of names) {
          const c = strip(n);
          if (c) coreSet.add(c.toUpperCase());
        }
        if (coreSet.size === 0) return false;
        for (const sel of Array.from(document.querySelectorAll('select')) as HTMLSelectElement[]) {
          const r = sel.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const c = strip(sel.name || '');
          if (!c || !coreSet.has(c.toUpperCase())) continue;
          for (const o of Array.from(sel.options)) {
            if (o.text.trim().toUpperCase() === v || o.value.toUpperCase() === v || o.text.trim().toUpperCase().includes(v) || o.value.toUpperCase().includes(v)) {
              if (sel.value !== o.value) { sel.value = o.value; fire(sel); }
              return true;
            }
          }
        }
        return false;
      };
      const apply = (d: any): boolean => {
        let fixed = false;
        const displayVal = d.match || d.value;
        if (d.codeNames && setInput(d.codeNames, d.value, displayVal)) fixed = true;
        // Only write to a display/Cat_ input when an explicit display text is available.
        // Falling back to the code value here would put raw codes (e.g. 41, 540) in the UI.
        if (d.displayNames && setInput(d.displayNames, d.value, d.match || '')) fixed = true;
        if (d.selectNames && setSelect(d.selectNames, d.match || d.value)) fixed = true;
        return fixed;
      };
      const fixes: string[] = [];
      for (const d of args.directives) {
        if (apply(d)) fixes.push(d.label);
      }
      return fixes;
    };

    for (const frame of frames) {
      try {
        const result = await frame.evaluate(evalBody, { directives });
        if (result && result.length) {
          allFixes.push(...result);
        }
      } catch (e) { console.log('  ⚠ ensureBasicInfoValues frame error: ' + String(e).substring(0, 100)); }
    }

    if (allFixes.length) console.log(`  ✓ Basic Info values ensured: ${[...new Set(allFixes)].join(', ')}`);
    return [...new Set(allFixes)];
  }

  /**
   * Finish the General/Basic Info tab with the fields that follow the core LOVs.
   * Customer Type, Sector, Region, TDS and Charge Level are handled earlier in
   * fillBasicInfo to avoid duplicate population.
   */
  private async completeBasicInfoCommonFields(): Promise<void> {
    const page = this.workingPage;
    const TD = this.TD;

    // Re-focus the main Basic Info frame after DOB focus / Tax Certification may have switched tabs.
    await this.reacquireAccountFrame('completeBasicInfoCommonFields main', undefined, true).catch(() => {});
    if (!this.accountFrame) this.accountFrame = this.mainAccountFrame || this.getDemoFrame();
    await page.waitForTimeout(this.timeouts.short);

    // Native Language
    const nativeLangValue = String(TD.customerData.nativeLanguage || '').trim();
    const nativeLangMatch = nativeLangValue ? nativeLangValue.toUpperCase() : 'ENGLISH';
    const nativeLang = this.accountFrame.locator('select[name="AccountModBO.NativeLangCode"]');
    if (await nativeLang.isVisible({ timeout: 8000 }).catch(() => false)) {
      await nativeLang.selectOption({ label: nativeLangMatch }).catch(async () => {
        const val = await this.accountFrame.evaluate((lang: string) => { const s = document.querySelector('select[name="AccountModBO.NativeLangCode"]') as HTMLSelectElement; if (!s) return ''; for (const o of Array.from(s.options)) { if (o.text.trim().toUpperCase() === lang) return o.value; } return ''; }, nativeLangMatch).catch(() => '');
        if (val) await nativeLang.selectOption(val);
      });
      await this.accountFrame.evaluate(() => { const s = document.querySelector('select[name="AccountModBO.NativeLangCode"]') as HTMLSelectElement; if (s) { s.dispatchEvent(new Event('change', { bubbles: true })); s.dispatchEvent(new Event('blur', { bubbles: true })); } }).catch(() => {});
      console.log(`\u2713 Native Language: ${nativeLangMatch}`);
    }
    await page.waitForTimeout(this.timeouts.short);

    // Preferred Native Language via LOV
    await this.refreshAccountFrame('before Cust_Language LOV', undefined, true);
    await page.waitForTimeout(this.timeouts.short);

    const custLangBtn = this.accountFrame.locator('input[name="btnone_AccountModBO.Cust_Language"]');
    if (await custLangBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await this.closeUnexpectedPopups(page);
      const lovPromise = page.context().waitForEvent('page', { timeout: this.timeouts.popupLoad }).catch(() => null);
      await custLangBtn.evaluate((el: HTMLElement) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).catch(() => {});
      const lovPopup = await lovPromise;
      if (lovPopup) {
        await lovPopup.bringToFront();
        await new Promise(r => setTimeout(r, 2000));
        if (!lovPopup.isClosed() && lovPopup.url().includes('SSOblank')) {
          const hm = lovPopup.url().match(/wizardHashKey=([a-f0-9]+)/);
          if (hm) await lovPopup.goto(`https://clrnuat.clarienbank.com/FinacleCRM/servlet/com.infy.cis.ui.common.LookupforCategory?wizardHashKey=${hm[1]}`, { timeout: 15000, waitUntil: 'domcontentloaded' }).catch(() => {});
        }
        const ready = await this.waitForPopupReady(lovPopup, 'Cust_Language LOV');
        if (ready && !lovPopup.isClosed()) {
          for (const lf of lovPopup.frames()) { const sub = lf.locator('input[value="Submit"]').first(); if (await sub.isVisible({ timeout: 3000 }).catch(() => false)) { await sub.click(); break; } }
          await page.waitForTimeout(this.timeouts.medium);
          if (!lovPopup.isClosed()) {
            for (const lf of lovPopup.frames()) {
              const cell = lf.getByText(TD.customerData.preferredLanguage, { exact: true }).first();
              if (await cell.isVisible({ timeout: 5000 }).catch(() => false)) {
                try { await Promise.race([cell.dblclick({ timeout: this.timeouts.medium }), lovPopup.waitForEvent('close', { timeout: this.timeouts.long })]); } catch (_) {}
                console.log(`\u2713 Preferred Native Language: ${TD.customerData.preferredLanguage}`);
                break;
              }
            }
          }
          await this.safeClosePopup(lovPopup, 5000);
        } else { await this.safeClosePopup(lovPopup, 5000); }
      }
    } else {
      const custLangValue = String(TD.customerData.preferredLanguage || TD.customerData.nativeLanguage || '').trim();
      if (custLangValue) {
        await this.accountFrame.evaluate((locale: string) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const cl = document.querySelector('input[name="AccountModBO.Cust_Language"]') as HTMLInputElement;
          if (cl) { cl.value = locale; fire(cl); }
          const cat = document.querySelector('input[name="Cat_AccountModBO.Cust_Language"]') as HTMLInputElement;
          if (cat) { cat.value = locale; fire(cat); }
        }, custLangValue).catch(() => {});
      }
    }
    await page.waitForTimeout(this.timeouts.short);

    // Preferred Locale (re-set)
    await this.refreshAccountFrame('after Cust_Language LOV', undefined, true);
    const preferredLocaleResetValue = String(TD.customerData.preferredLocale || '').trim();
    if (preferredLocaleResetValue) {
      let preferredLocaleSet = false;
      const candidates = [this.accountFrame, ...page.frames()].filter(f => f && typeof f.evaluate === 'function');
      for (const f of candidates) {
        const hasField = await f.evaluate((name: string) => !!document.querySelector(`input[name="${name}"], select[name="${name}"]`), 'Cat_PsychographicBO.Preferred_Locale').catch(() => false);
        if (hasField) {
          preferredLocaleSet = await this.setLovByFieldName(f, 'Cat_PsychographicBO.Preferred_Locale', preferredLocaleResetValue, 'Preferred Locale').catch(() => false);
          if (preferredLocaleSet) break;
        }
      }
      if (!preferredLocaleSet) {
        for (const f of candidates) {
          try {
            await f.evaluate((locale: string) => {
              const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
              const pl = document.querySelector('input[name="Cat_PsychographicBO.Preferred_Locale"]') as HTMLInputElement;
              if (pl) { pl.removeAttribute('readonly'); pl.value = locale; fire(pl); }
              const plc = document.querySelector('input[name="PsychographicBO.Preferred_Locale"]') as HTMLInputElement;
              if (plc) { plc.value = locale; fire(plc); }
            }, preferredLocaleResetValue);
          } catch (_) {}
        }
      }
    }

    await this.refreshAccountFrame('after Preferred Locale', undefined, true);

    // Default Channel, Minor Indicator, IsEbankingEnabled, PRM ID
    const defaultChannel = String(TD.customerData.defaultChannelForAlerts || 'BRANCH').trim().toUpperCase();
    const minorInd = String(TD.customerData.minorIndicator || 'N').trim().toUpperCase();
    const ebankInd = String(TD.customerData.enableEBanking || 'N').trim().toUpperCase();
    await this.accountFrame.evaluate((vals: any) => {
      const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
      const setSel = (name: string, match: string) => { const s = document.querySelector(`select[name="${name}"]`) as HTMLSelectElement; if (s) { for (const o of Array.from(s.options)) { if (o.text.trim().toUpperCase().includes(match) || o.value === match) { s.value = o.value; fire(s); break; } } } };
      setSel('AccountBO.DefaultChannel_Alert', vals.defaultChannel);
      setSel('AccountModBO.CustomerMinor', vals.minorInd);
      setSel('AccountModBO.IsEbankingEnabled', vals.ebankInd);
    }, { defaultChannel, minorInd, ebankInd }).catch(() => {});

    // Basel Profiling and Foreign A/c. Tax Reporting (mandatory in newer builds)
    for (const f of page.frames()) {
      const fixes = await f.evaluate(() => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        const findLabel = (el: HTMLElement): string => {
          let node = el.parentElement;
          for (let i = 0; i < 5 && node; i++) { const text = (node.textContent || '').trim(); if (text.length > 0) return text; node = node.parentElement; }
          return '';
        };
        const setNo = (sel: HTMLSelectElement): boolean => {
          for (const o of Array.from(sel.options)) { if (o.value === 'N' || o.text.trim().toUpperCase() === 'NO' || o.text.trim().toUpperCase().startsWith('NO')) { sel.value = o.value; fire(sel); return true; } }
          return false;
        };
        const results: string[] = [];
        for (const sel of Array.from(document.querySelectorAll('select'))) {
          const r = sel.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const name = sel.name || '';
          const label = findLabel(sel).toLowerCase();
          const combined = (name + ' ' + label).toLowerCase();
          if ((combined.includes('basel') && combined.includes('profil')) || name.toLowerCase().includes('basel')) {
            if (setNo(sel)) results.push('BaselProfiling');
          }
          if ((label.includes('foreign') && (label.includes('tax') || label.includes('a/c'))) || name.toLowerCase().includes('foreign') || name.toLowerCase().includes('taxreporting') || name.toLowerCase().includes('fatca')) {
            if (setNo(sel)) results.push('ForeignAcTaxReporting');
          }
        }
        return results;
      }).catch(() => [] as string[]);
      if (fixes && fixes.length) console.log(`\u2713 Mandatory selects: ${fixes.join(', ')}`);
    }

    await this.accountFrame.evaluate((rmId: string) => {
      const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
      const inp = document.querySelector('input[name="Acc_manager"]') as HTMLInputElement;
      if (inp) { inp.value = rmId; fire(inp); }
    }, TD.customerData.primaryRelationshipManagerId).catch(() => {});
    console.log(`\u2713 PRM ID: ${TD.customerData.primaryRelationshipManagerId}`);

    // Sync hidden pi_ values while the General tab is still active.
    await this.syncSelectHiddenFields(this.accountFrame);

    // Tax Certification Details are part of the General tab; fill them now so
    // later steps can proceed directly to Submit without re-visiting tabs.
    await this.fillTaxCertificationSection(TD.taxCertificationData).catch(() => {});

    await this.captureEvidence('Retail Basic Info - after');
  }

  // Backwards-compatible no-op: the Currency sub-tab population is now completed inside fillBasicInfo.
  async fillCurrencySubTab(): Promise<void> {
    console.log('\n=== Currency Sub-Tab (within General) — completed as part of Basic Info ===');
  }

  // ==================== FILL CONTACT TAB ====================
  async fillContactTab(): Promise<void> {
    console.log('\n========== CONTACT TAB ==========');
    await this.captureEvidence('Retail Contact - before');
    const page = this.workingPage;
    const TD = this.TD;
    await this.reacquireAccountFrame('before Contact tab');

    // Click Contact tab — try multiple approaches
    let contactTabClicked = false;
    // Approach 1: Click tab element by ID in accountFrame
    const tabResult = await this.accountFrame.evaluate(() => {
      const tab = document.getElementById('tab_tpageCont3') || document.getElementById('td_tpageCont3');
      if (tab) { (tab as HTMLElement).click(); return tab.id; }
      // Scan for "Address" or "Contact" tab text
      for (const el of Array.from(document.querySelectorAll('td, a, span'))) {
        const txt = (el as HTMLElement).textContent?.trim() || '';
        if (txt === 'Contact' || txt === 'Address' || txt === 'Contact Details') {
          (el as HTMLElement).click(); return 'text:' + txt;
        }
      }
      return '';
    }).catch(() => '');
    if (tabResult) { contactTabClicked = true; console.log(`\u2713 Clicked Contact tab (${tabResult})`); }

    // Approach 2: Try clicking in other frames
    if (!contactTabClicked) {
      for (const f of page.frames()) {
        if (f === this.accountFrame) continue;
        const clicked = await f.evaluate(() => {
          const tab = document.getElementById('tab_tpageCont3') || document.getElementById('td_tpageCont3');
          if (tab) { (tab as HTMLElement).click(); return tab.id; }
          for (const el of Array.from(document.querySelectorAll('td, a, span'))) {
            const txt = (el as HTMLElement).textContent?.trim() || '';
            if (txt === 'Contact' || txt === 'Contact Details' || txt === 'Address Details') {
              (el as HTMLElement).click(); return 'text:' + txt;
            }
          }
          return '';
        }).catch(() => '');
        if (clicked) { contactTabClicked = true; console.log(`\u2713 Clicked Contact tab in frame "${f.name()}" (${clicked})`); break; }
      }
    }
    if (!contactTabClicked) console.log('⚠ Contact tab element not found in any frame');

    // Wait for contact content to load
    let contactFormFrame: any = null;
    const deadline = Date.now() + 60000;
    let visibleFieldCount = 0;
    while (Date.now() < deadline) {
      await page.waitForTimeout(this.timeouts.medium);
      // Search ALL frames for the one with address-related fields
      for (const f of page.frames()) {
        const count = await f.evaluate(() => {
          const hasAddr = !!document.querySelector('input[name="Add Address Details"], input[name*="address"], input[name*="Address"]');
          if (!hasAddr) return 0;
          return Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length;
        }).catch(() => 0);
        if (count > 0) { contactFormFrame = f; visibleFieldCount = count; break; }
      }
      if (visibleFieldCount > 0) break;
      // Also check formDispFrame
      const fdf = page.frame({ name: 'formDispFrame' });
      if (fdf) {
        visibleFieldCount = await fdf.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
        if (visibleFieldCount > 0) { contactFormFrame = fdf; break; }
      }
    }
    console.log(`  Contact content: ${visibleFieldCount} fields in frame "${contactFormFrame?.name() || 'NONE'}"`);

    const addressFrame = contactFormFrame || this.accountFrame;

    // Preferred Address Type
    const prefAddr = addressFrame.locator('select[name="AccountBO.Address.preferredAddress"]');
    if (await prefAddr.isVisible({ timeout: 5000 }).catch(() => false)) {
      await prefAddr.selectOption({ label: TD.contactData.preferredAddressType });
      console.log(`\u2713 Preferred Address Type: ${TD.contactData.preferredAddressType}`);
    }
    await page.waitForTimeout(this.timeouts.short);

    const contact = TD.contactData;
    const addresses = contact.addresses || [contact];
    const phones = contact.phones || [contact];
    const emails = contact.emails || [contact];

    // === ADDRESS POPUP ===
    for (const addr of addresses) { await this.addAddress(addressFrame, addr); }

    // === PHONE POPUP ===
    for (const phone of phones) { await this.addPhone(addressFrame, phone); }

    // === EMAIL POPUP ===
    for (const email of emails) { await this.addEmail(addressFrame, email); }

    await this.closeUnexpectedPopups(page);
    await page.waitForTimeout(this.timeouts.short3);
  }

  // ==================== ADDRESS POPUP HELPER ====================
  private async addAddress(addressFrame: any, addressData?: any): Promise<void> {
    const page = this.workingPage;
    const data = addressData || this.TD.contactData;

    // Re-find the Add Address button in case the frame was detached/recreated
    let addBtnFrame: any = addressFrame;
    let addBtn = addBtnFrame.locator('input[name="Add Address Details"]');
    if (!(await addBtn.isVisible({ timeout: this.timeouts.medium }).catch(() => false))) {
      let found = false;
      for (const f of page.frames()) {
        const b = f.locator('input[name="Add Address Details"]');
        if (await b.isVisible({ timeout: 3000 }).catch(() => false)) { addBtnFrame = f; addBtn = b; found = true; break; }
      }
      if (!found) { console.log('\u26a0 Add Address Details button not found'); return; }
    }

    await this.closeUnexpectedPopups(page);
    await page.waitForTimeout(this.timeouts.short);

    const popupPromise = page.context().waitForEvent('page', { timeout: this.timeouts.popupLoad }).catch(() => null);
    try { await addBtn.click({ force: true, timeout: 10000 }); } catch (_) {
      await addBtnFrame.evaluate(() => { const b = document.querySelector('input[name="Add Address Details"]') as HTMLInputElement; if (b) b.click(); });
    }
    const addressPopup = await popupPromise;
    if (!addressPopup) { console.log('\u26a0 No address popup opened'); return; }

    await addressPopup.waitForLoadState('domcontentloaded').catch(() => {});
    for (let i = 0; i < 30; i++) { const url = addressPopup.url(); if (!url.includes('about:blank') && !url.includes('SSOblank.html')) break; await addressPopup.waitForTimeout(1000); }
    await addressPopup.waitForLoadState('load').catch(() => {});
    await addressPopup.waitForTimeout(3000);

    // Find target frame in popup
    let popupTarget: any = addressPopup;
    for (const pf of addressPopup.frames()) {
      const c = await pf.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
      if (c > 5) { popupTarget = pf; break; }
    }
    await this.captureEvidence('Retail Address popup opened', undefined, addressPopup).catch(() => {});

    // Preferred Format
    const pf = popupTarget.locator('select[name="AccountBO.Address.PreferredFormat"]');
    if (await pf.isVisible({ timeout: 3000 }).catch(() => false)) {
      await pf.selectOption({ label: 'FREE TEXT' });
      await pf.evaluate((el: HTMLSelectElement) => el.dispatchEvent(new Event('change', { bubbles: true })));
      console.log('\u2713 Preferred Format: FREE TEXT');
      if (!addressPopup.isClosed()) await addressPopup.waitForTimeout(this.timeouts.short).catch(() => {});
    }

    // Address Category
    const ac = popupTarget.locator('select[name="AccountBO.Address.addressCategory"]');
    if (await ac.isVisible({ timeout: 3000 }).catch(() => false)) {
      const catOpts = await ac.evaluate((el: HTMLSelectElement) => Array.from(el.options).map(o => o.text)).catch(() => [] as string[]);
      const preferred = data.addressType || 'Mailing';
      const exact = catOpts.find((o: string) => o.trim() === preferred);
      const fallback = catOpts.find((o: string) => o === 'Mailing') || catOpts.find((o: string) => o.includes(preferred)) || catOpts.find((o: string) => o.includes('Mailing'));
      const validCat = exact || fallback;
      if (validCat) { await ac.selectOption({ label: validCat }); await ac.evaluate((el: HTMLSelectElement) => el.dispatchEvent(new Event('change', { bubbles: true }))); console.log(`\u2713 Address Category: ${validCat}`); }
    }

    // Address fields
    const fillField = async (name: string, value: string, label: string) => {
      const loc = popupTarget.locator(`input[name="${name}"], textarea[name="${name}"]`).first();
      if (await loc.isVisible({ timeout: 3000 }).catch(() => false)) { await loc.fill(value); console.log(`\u2713 ${label}: ${value}`); }
    };
    await fillField('AccountBO.Address.address_Line1', data.addressLine1, 'Address Line 1');
    await fillField('AccountBO.Address.FreeTextLabel', data.addressLabel, 'Address Label');
    await fillField('AccountBO.Address.house_no', data.houseNo, 'House No');
    await fillField('AccountBO.Address.premise_name', data.premiseName, 'Premise Name');
    await fillField('AccountBO.Address.building_level', data.buildingLevel, 'Building Level');
    await fillField('AccountBO.Address.street_no', data.streetNo, 'Street No');
    await fillField('AccountBO.Address.suburb', data.suburb, 'Suburb');
    await fillField('AccountBO.Address.street_name', data.streetName || data.addressLabel, 'Street Name');
    await fillField('AccountBO.Address.locality_name', data.localityName, 'Locality Name');
    await fillField('AccountBO.Address.town', data.city, 'Town');

    // LOV fields
    await this.selectLovValue({ parentPage: page, target: popupTarget, buttonName: 'btnone_AccountBO.Address.city', searchValue: data.city, label: 'City', config: this.config, directFieldName: 'AccountBO.Address.city', parentPopup: addressPopup });
    await this.selectLovValue({ parentPage: page, target: popupTarget, buttonName: 'btnone_AccountBO.Address.state', searchValue: data.state, label: 'State', config: this.config, directFieldName: 'AccountBO.Address.state', parentPopup: addressPopup });
    await this.selectLovValue({ parentPage: page, target: popupTarget, buttonName: 'btnone_AccountBO.Address.country', searchValue: data.country, label: 'Country', config: this.config, directFieldName: 'AccountBO.Address.country', parentPopup: addressPopup });

    // Country fallback
    const cv = await popupTarget.locator('input[name="Cat_AccountBO.Address.country"]').inputValue().catch(() => '');
    if (!cv || cv.trim().length === 0) {
      await popupTarget.evaluate(() => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        const c = document.querySelector('input[name="AccountBO.Address.country"]') as HTMLInputElement;
        if (c) { c.value = 'BM'; fire(c); }
        const cat = document.querySelector('input[name="Cat_AccountBO.Address.country"]') as HTMLInputElement;
        if (cat) { cat.value = 'BERMUDA'; fire(cat); }
      }).catch(() => {});
    }

    // Zip, Start Date, End Date, Address Proof
    await fillField('AccountBO.Address.zip', data.zip, 'Zip');
    const startDateFields = ['3_AccountBO.Address.Start_Date', 'AccountBO.Address.Start_Date', 'h_AccountBO.Address.Start_Date'];
    for (const sd of startDateFields) {
      const sl = popupTarget.locator(`input[name="${sd}"], textarea[name="${sd}"]`).first();
      if (await sl.isVisible({ timeout: 1500 }).catch(() => false)) {
        await sl.fill(data.startDate);
      } else {
        await popupTarget.evaluate((args: { n: string; v: string }) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const el = document.querySelector(`input[name="${args.n}"]`) as HTMLInputElement;
          if (el) { el.removeAttribute('readonly'); el.value = args.v; fire(el); }
        }, { n: sd, v: data.startDate }).catch(() => {});
      }
    }
    console.log(`\u2713 Start Date: ${data.startDate}`);
    const endDateLoc = popupTarget.locator('input[name="AccountBO.Address.End_Date"]');
    if (await endDateLoc.isVisible({ timeout: 3000 }).catch(() => false)) {
      if (!(await endDateLoc.isDisabled().catch(() => true))) { await endDateLoc.fill('31/12/2099'); }
    }
    const addrProof = popupTarget.locator('select[name="AccountBO.Address.IsAddressProofRcvd"]');
    if (await addrProof.isVisible({ timeout: 3000 }).catch(() => false)) { await addrProof.selectOption({ label: 'Y' }); console.log('\u2713 Address Proof: Y'); }
    await this.captureEvidence('Retail Address popup filled', undefined, addressPopup).catch(() => {});

    // Save address popup
    let saveBtn: any = null;
    let saveBtnFrame: any = null;
    const saveSelectors = [
      'input[name="Save"]', 'input[value="Save"]', 'input[name="save"]', 'input[value="save"]',
      'input[type="submit"][value="Save"]', 'input[type="submit"][value="Submit"]',
      'input[value="Submit"]', 'input[value="OK"]', 'input[value="ok"]',
      'button:has-text("Save")', 'button:has-text("Submit")',
      'a:has-text("Save")', 'a:has-text("Submit")'
    ];
    for (const pf of addressPopup.frames().concat([popupTarget])) {
      for (const sel of saveSelectors) {
        const b = pf.locator(sel).first();
        if (await b.isVisible({ timeout: 3000 }).catch(() => false)) { saveBtn = b; saveBtnFrame = pf; break; }
      }
      if (saveBtn) break;
    }
    if (saveBtn) {
      await this.captureEvidence('Retail Address popup before save', undefined, addressPopup).catch(() => {});
      const addrDlgHandler = async (d: Dialog) => { await d.accept().catch(() => {}); };
      addressPopup.on('dialog', addrDlgHandler);
      await saveBtn.click();
      console.log('\u2713 Clicked Save in Address popup');
      try { await addressPopup.waitForEvent('close', { timeout: 10000 }); } catch (_) {}
      await this.safeClosePopup(addressPopup, 3000);
      await this.captureEvidence('Retail Address popup after save', undefined, addressPopup).catch(() => {});
      try { addressPopup.removeListener('dialog', addrDlgHandler); } catch (_) {}
    } else {
      console.log('\u26a0 Save button not found in Address popup');
    }
    await page.waitForTimeout(this.timeouts.medium);

    // Propagate the start date to any Start_Date hidden fields in the main form
    for (const f of page.frames()) {
      await f.evaluate((v: string) => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        for (const el of Array.from(document.querySelectorAll('input, textarea')) as (HTMLInputElement | HTMLTextAreaElement)[]) {
          const n = (el.name || '').toLowerCase();
          if (n.includes('start_date') && !n.includes('end_date') && !n.startsWith('cat_') && !n.startsWith('btn') && !n.startsWith('pi_')) {
            el.removeAttribute('readonly');
            el.value = v;
            fire(el);
          }
        }
      }, data.startDate).catch(() => {});
    }

    await this.closeUnexpectedPopups(page);
    console.log('\u2713 Address saved');
  }

  // ==================== PHONE POPUP HELPER ====================
  private async addPhone(phoneEmailFrame: any, phoneData?: any): Promise<void> {
    const page = this.workingPage;
    const data = phoneData || this.TD.contactData;
    const base = this.TD.contactData;

    // Switch to Phone and E-Mail sub-tab
    let contactFrame = page.frame({ name: 'formDispFrame' });
    let phoneTabClicked = false;
    for (const frame of [contactFrame, this.accountFrame, phoneEmailFrame].filter(Boolean)) {
      const tab = frame.getByText('Phone and E-Mail', { exact: false }).first();
      if (await tab.isVisible({ timeout: 5000 }).catch(() => false)) { await tab.click(); phoneTabClicked = true; console.log('\u2713 Clicked Phone and E-Mail sub-tab'); break; }
    }
    if (!phoneTabClicked) {
      for (const f of page.frames()) {
        const clicked = await f.evaluate(() => {
          for (const el of Array.from(document.querySelectorAll('a, td, span, div'))) { if ((el.textContent?.trim() || '').includes('Phone') && (el.textContent?.trim() || '').includes('E-Mail')) { (el as HTMLElement).click(); return true; } }
          return false;
        }).catch(() => false);
        if (clicked) { phoneTabClicked = true; break; }
      }
    }

    // Wait for phone fields
    let phoneFieldCount = 0;
    const phoneDeadline = Date.now() + 60000;
    while (Date.now() < phoneDeadline) {
      await page.waitForTimeout(this.timeouts.medium4);
      contactFrame = page.frame({ name: 'formDispFrame' });
      if (!contactFrame) continue;
      phoneFieldCount = await contactFrame.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
      if (phoneFieldCount > 0) break;
    }

    let pef = contactFrame || this.accountFrame;
    // Check if phone fields exist in contactFrame
    const hasPhone = await pef.evaluate(() => Array.from(document.querySelectorAll('input, select')).some(el => { const n = (el as HTMLInputElement).name; return n && (n.includes('Phone') || n.includes('phone') || n.includes('Email') || n.includes('Add Phone')); })).catch(() => false);
    if (!hasPhone) {
      for (const f of page.frames()) {
        const has = await f.evaluate(() => Array.from(document.querySelectorAll('input, select')).some(el => { const n = (el as HTMLInputElement).name; return n && (n.includes('Phone') || n.includes('phone') || n.includes('Email') || n.includes('Add Phone')); })).catch(() => false);
        if (has) { pef = f; break; }
      }
    }

    // Preferred Contact No. Type
    const prefContact = pef.locator('select[name="AccountBO.PhoneEmail.PhoneEmailType"]');
    if (await prefContact.isVisible({ timeout: 5000 }).catch(() => false)) {
      const opts = await prefContact.locator('option').allTextContents();
      const match = opts.find((o: string) => o === base.preferredContactNoType) || opts.find((o: string) => o.includes('COMMUNICATION PHONE')) || opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
      if (match) { await prefContact.selectOption({ label: match }); console.log(`\u2713 Preferred Contact No. Type: ${match}`); }
    }

    // Preferred E-Mail ID Type
    const prefEmail = pef.locator('select[name="AccountBO.PhoneEmail.PhoneEmailType1"]');
    if (await prefEmail.isVisible({ timeout: 5000 }).catch(() => false)) {
      const opts = await prefEmail.locator('option').allTextContents();
      const preferredType = data.emailType || '';
      const exact = preferredType ? opts.find((o: string) => o.trim().toUpperCase() === preferredType.toUpperCase()) : undefined;
      const includes = preferredType ? opts.find((o: string) => o.trim().toUpperCase().includes(preferredType.toUpperCase())) : undefined;
      const fallback = opts.find((o: string) => o.includes('COMMUNICATION')) || opts.find((o: string) => o.includes('WORK')) || opts.find((o: string) => o.includes('HOME')) || opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
      const match = exact || includes || fallback;
      if (match) {
        await prefEmail.selectOption({ label: match });
        console.log(`\u2713 Preferred E-Mail ID Type: ${match}`);
      }
    }

    // Preferred Mobile Alert Type
    const prefMobile = pef.locator('select[name="AccountBO.Preferred_Mobile_Alert_Type"]');
    if (await prefMobile.isVisible({ timeout: 3000 }).catch(() => false)) {
      const opts = await prefMobile.locator('option').allTextContents();
      const match = opts.find((o: string) => o === base.preferredContactNoType) || opts.find((o: string) => o.includes('COMMUNICATION PHONE')) || opts.find((o: string) => o.includes('MOBILE')) || opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
      if (match) { await prefMobile.selectOption({ label: match }); }
    }
    await page.waitForTimeout(this.timeouts.short);

    // Open Phone popup
    let addPhonePef = pef;
    let addPhoneBtn = addPhonePef.locator('input[name="Add Phone and E-mail"], input[value="Add Phone and E-mail"]').first();
    if (!(await addPhoneBtn.isVisible({ timeout: this.timeouts.medium }).catch(() => false))) {
      for (const f of page.frames()) {
        const b = f.locator('input[name="Add Phone and E-mail"], input[value="Add Phone and E-mail"]').first();
        if (await b.isVisible({ timeout: 3000 }).catch(() => false)) { addPhonePef = f; addPhoneBtn = b; break; }
      }
    }
    if (await addPhoneBtn.isVisible({ timeout: this.timeouts.medium }).catch(() => false)) {
      const popupPromise = page.context().waitForEvent('page', { timeout: this.timeouts.long15 }).catch(() => null);
      try { await addPhoneBtn.click({ force: true, timeout: 10000 }); } catch (_) { await addPhonePef.evaluate(() => { const b = document.querySelector('input[name="Add Phone and E-mail"], input[value="Add Phone and E-mail"]') as HTMLInputElement; if (b) b.click(); }); }

      const phonePopup = await popupPromise;
      if (phonePopup) {
        await phonePopup.waitForLoadState('domcontentloaded').catch(() => {});
        await phonePopup.waitForTimeout(3000);

        let pt: any = phonePopup;
        for (const pf of phonePopup.frames()) { const c = await pf.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0); if (c > 2) { pt = pf; break; } }

        // Select Phone
        const poe = pt.locator('select[name="AccountBO.PhoneEmail.PhoneOrEmail"]');
        if (await poe.isVisible({ timeout: 3000 }).catch(() => false)) {
          const opts = await poe.locator('option').allTextContents();
          const phoneOpt = opts.find((o: string) => o === 'Phone' || o.includes('Phone'));
          if (phoneOpt) { await poe.selectOption({ label: phoneOpt }); await phonePopup.waitForTimeout(2000); }
        }

        // Phone Type
        const phoneType = pt.locator('select[name="AccountBO.PhoneEmail.PhoneEmailType"]');
        if (await phoneType.isVisible({ timeout: 3000 }).catch(() => false)) {
          const opts = await phoneType.locator('option').allTextContents();
          const preferred = data.phoneType || 'COMMUNICATION PHONE';
          const match = opts.find((o: string) => o.trim() === preferred) || opts.find((o: string) => o.includes(preferred)) || opts.find((o: string) => o.includes('COMMUNICATION PHONE')) || opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
          if (match) { await phoneType.selectOption({ label: match }); }
        }

        // Phone details
        const fillIfEnabled = async (sel: string, val: string, popup: Page) => {
          const loc = pt.locator(sel);
          if (await loc.isVisible({ timeout: 3000 }).catch(() => false)) {
            if (!(await loc.isDisabled().catch(() => true))) { await loc.fill(val); }
            else { await popup.waitForTimeout(2000); if (await loc.isEnabled({ timeout: 3000 }).catch(() => false)) await loc.fill(val); }
          }
        };
        await fillIfEnabled('input[name="AccountBO.PhoneEmail.PhoneNo.cntrycode"]', data.countryCode, phonePopup);
        await fillIfEnabled('input[name="AccountBO.PhoneEmail.PhoneNo.areacode"]', data.areaCode, phonePopup);
        await fillIfEnabled('input[name="AccountBO.PhoneEmail.PhoneNo.localcode"]', data.phoneNumber, phonePopup);
        console.log(`\u2713 Phone: +${data.countryCode} ${data.areaCode} ${data.phoneNumber}`);

        await phonePopup.waitForTimeout(2000);

        let phoneSaveBtn: any = null;
        for (const pf of phonePopup.frames()) {
          for (const sel of ['input[name="Save"]', 'input[value="Save"]', 'input[name="save"]', 'input[value="save"]']) {
            const b = pf.locator(sel).first();
            if (await b.isVisible({ timeout: 3000 }).catch(() => false)) { phoneSaveBtn = b; break; }
          }
          if (phoneSaveBtn) break;
        }

        if (phoneSaveBtn) {
          const phoneDlgHandler = async (d: Dialog) => { await d.accept().catch(() => {}); };
          phonePopup.on('dialog', phoneDlgHandler);
          await phoneSaveBtn.click();
          console.log('\u2713 Clicked Save in Phone popup');
          try { await phonePopup.waitForEvent('close', { timeout: 5000 }); } catch (_) {}
          await this.safeClosePopup(phonePopup, 5000);
          console.log('\u2713 Phone saved');
          try { phonePopup.removeListener('dialog', phoneDlgHandler); } catch (_) {}
        } else {
          console.log('\u26a0 Save button not found in Phone popup');
        }
        await page.waitForTimeout(this.timeouts.medium);
        await this.closeUnexpectedPopups(page);
      }
    }
  }

  // ==================== EMAIL POPUP HELPER ====================
  private async addEmail(phoneEmailFrame: any, emailData?: any): Promise<void> {
    const page = this.workingPage;
    const data = emailData || this.TD.contactData;

    await this.closeUnexpectedPopups(page);
    let pef = page.frame({ name: 'formDispFrame' }) || this.accountFrame;

    // Re-search the Add Phone and E-mail button in case the frame was detached/recreated
    let addEmailPef = pef;
    let addEmailBtn = addEmailPef.locator('input[name="Add Phone and E-mail"], input[value="Add Phone and E-mail"]').first();
    if (!(await addEmailBtn.isVisible({ timeout: this.timeouts.medium }).catch(() => false))) {
      for (const f of page.frames()) {
        const b = f.locator('input[name="Add Phone and E-mail"], input[value="Add Phone and E-mail"]').first();
        if (await b.isVisible({ timeout: 3000 }).catch(() => false)) { addEmailPef = f; addEmailBtn = b; break; }
      }
    }
    if (!(await addEmailBtn.isVisible({ timeout: this.timeouts.medium }).catch(() => false))) { console.log('\u26a0 Add Phone and E-mail button not found for Email'); return; }

    const popupPromise = page.context().waitForEvent('page', { timeout: this.timeouts.long15 }).catch(() => null);
    try { await addEmailBtn.click({ force: true, timeout: 10000 }); } catch (_) { await addEmailPef.evaluate(() => { const b = document.querySelector('input[name="Add Phone and E-mail"], input[value="Add Phone and E-mail"]') as HTMLInputElement; if (b) b.click(); }); }

    const emailPopup = await popupPromise;
    if (!emailPopup) { console.log('\u26a0 No email popup opened'); return; }

    await emailPopup.waitForLoadState('domcontentloaded').catch(() => {});
    await emailPopup.waitForTimeout(3000);

    let et: any = emailPopup;
    for (const ef of emailPopup.frames()) { const c = await ef.evaluate(() => Array.from(document.querySelectorAll('input, select')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0); if (c > 2) { et = ef; break; } }

    // Select E-mail
    const poe = et.locator('select[name="AccountBO.PhoneEmail.PhoneOrEmail"]');
    if (await poe.isVisible({ timeout: 3000 }).catch(() => false)) {
      const opts = await poe.locator('option').allTextContents();
      const emailOpt = opts.find((o: string) => o === 'E-mail' || o.includes('Email'));
      if (emailOpt) { await poe.selectOption({ label: emailOpt }); await emailPopup.waitForTimeout(3000); }
    }

    // Email Type
    const emailType1 = et.locator('select[name="AccountBO.PhoneEmail.PhoneEmailType1"]');
    const emailType = et.locator('select[name="AccountBO.PhoneEmail.PhoneEmailType"]');
    const emailTypeDD = await emailType1.isVisible({ timeout: 3000 }).catch(() => false) ? emailType1 : emailType;
    if (await emailTypeDD.isVisible({ timeout: 3000 }).catch(() => false)) {
      const opts = await emailTypeDD.locator('option').allTextContents();
      const preferred = data.emailType || '';
      const match = opts.find((o: string) => preferred && o.trim() === preferred) || opts.find((o: string) => o.includes('COMMUNICATION') || o.includes('HOME')) || opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
      if (match) { await emailTypeDD.selectOption({ label: match }); }
      await emailPopup.waitForTimeout(2000);
    }

    // Email address
    const patterns = ['input[name="AccountBO.PhoneEmail.Email"]', 'input[name*="EmailId"]', 'input[name*="email"]', 'input[name*="Email"]'];
    for (const p of patterns) {
      const ef = et.locator(p).first();
      if (await ef.isVisible({ timeout: 2000 }).catch(() => false)) {
        await ef.fill(data.email);
        console.log(`\u2713 Email: ${data.email}`);
        break;
      }
    }

    await emailPopup.waitForTimeout(2000);

    // Mark as Preferred inside the email popup if a flag exists
    const emailPreferredVal = String(data.isPreferred || 'Y').toUpperCase();
    const preferredEmailSel = et.locator('select[name*="IsPreferred" i], select[name*="Preferred" i]').first();
    if (await preferredEmailSel.isVisible({ timeout: 2000 }).catch(() => false)) {
      const opts = await preferredEmailSel.locator('option').allTextContents().catch(() => []);
      const desired = (emailPreferredVal === 'Y' || emailPreferredVal === 'YES') ? ['Y', 'YES', 'TRUE', '1'] : ['N', 'NO', 'FALSE', '0'];
      const preferredOpt = opts.find((o: string) => desired.includes(o.trim().toUpperCase())) || opts.find((o: string) => o.trim() !== '--Select--' && o.trim() !== '');
      if (preferredOpt) {
        await preferredEmailSel.selectOption({ label: preferredOpt }).catch(() => {});
        console.log('\u2713 Marked email as Preferred in popup (select)');
      }
    } else {
      for (const sel of [
        'input[type="checkbox"][name*="Preferred" i]', 'input[type="radio"][name*="Preferred" i]',
        'input[name*="IsPreferred" i]', 'input[type="checkbox"]', 'input[type="radio"]'
      ]) {
        const pref = et.locator(sel).first();
        if (await pref.isVisible({ timeout: 2000 }).catch(() => false)) {
          if (emailPreferredVal === 'Y' || emailPreferredVal === 'YES') {
            if (!(await pref.isChecked().catch(() => false))) { await pref.check(); }
          }
          console.log('\u2713 Marked email as Preferred in popup');
          break;
        }
      }
    }
    await emailPopup.waitForTimeout(1000);

    let emailSaveBtn: any = null;
    for (const pf of emailPopup.frames()) {
      for (const sel of ['input[name="Save"]', 'input[value="Save"]', 'input[name="save"]', 'input[value="save"]']) {
        const b = pf.locator(sel).first();
        if (await b.isVisible({ timeout: 3000 }).catch(() => false)) { emailSaveBtn = b; break; }
      }
      if (emailSaveBtn) break;
    }

    if (emailSaveBtn) {
      const emailDlgHandler = async (d: Dialog) => { await d.accept().catch(() => {}); };
      emailPopup.on('dialog', emailDlgHandler);
      await emailSaveBtn.click();
      console.log('\u2713 Clicked Save in Email popup');
      try { await emailPopup.waitForEvent('close', { timeout: 5000 }); } catch (_) {}
      await this.safeClosePopup(emailPopup, 5000);
      console.log('\u2713 Email saved');
      try { emailPopup.removeListener('dialog', emailDlgHandler); } catch (_) {}
    } else {
      console.log('\u26a0 Save button not found in Email popup');
    }
    await page.waitForTimeout(this.timeouts.medium);
    await this.closeUnexpectedPopups(page);

    // Mark the email row as preferred in the Phone and E-Mail grid using the CRM email value
    try {
      const emailAddress = data.email || (this.TD.contactData as any).email || '';
      if (emailAddress) {
        const emailTarget = emailAddress.toUpperCase();
        const framesToSearch = phoneEmailFrame ? [phoneEmailFrame, ...page.frames().filter((f: any) => f !== phoneEmailFrame)] : [page.frame({ name: 'formDispFrame' }) || this.accountFrame, ...page.frames()];
        let marked = false;
        for (const f of framesToSearch.filter(Boolean)) {
          marked = await f.evaluate((email: string) => {
            const emailTarget = email.toUpperCase();
            const rows = Array.from(document.querySelectorAll('table tr'));
            for (const row of rows) {
              if ((row.textContent || '').toUpperCase().includes(emailTarget)) {
                const cells = Array.from(row.querySelectorAll('td'));
                if (cells.length === 0) continue;
                const selectCell = cells[cells.length - 1];
                const link = selectCell.querySelector('a');
                if (link) { (link as HTMLElement).click(); return true; }
                const inputs = Array.from(row.querySelectorAll('input[type="radio"], input[type="checkbox"]')) as HTMLInputElement[];
                for (const inp of inputs) {
                  if (inp.offsetWidth > 0 && inp.offsetHeight > 0) {
                    inp.click();
                    inp.checked = true;
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                    inp.dispatchEvent(new Event('click', { bubbles: true }));
                    return true;
                  }
                }
                (selectCell as HTMLElement).click();
                return true;
              }
            }
            return false;
          }, emailTarget).catch(() => false);
          if (marked) { console.log('\u2713 Marked saved email as preferred in contact grid'); break; }
        }
        if (!marked) console.log('\u26a0 Could not mark saved email as preferred in contact grid');
      }
    } catch (_) {}
    await this.captureEvidence('Retail Contact - after');
  }

  // ==================== QUALIFICATION RECORD FILLER ====================
  private async fillQualificationRecord(frame: any, rec: any): Promise<void> {
    const page = this.workingPage;
    // Use the provided qualification frame/popup consistently
    let qf = frame || this.getDemoFrame();
    // Set Qualification first so dependent fields are revealed
    const qualification = rec.qualification || rec.qualificationType || rec.qualificationCode || '';
    if (qualification) {
      await this.setGenericFieldByLabel(qf, 'Qualification', String(qualification), 'select').catch(() => {});
      await page.waitForTimeout(2000).catch(() => {});
    }
    // Do not re-set qualification in the generic fill below
    const data: any = { ...rec };
    delete data.qualification;
    delete data.qualificationType;
    delete data.qualificationCode;

    // Fill the rest of the qualification fields by metadata first
    for (let pass = 0; pass < 2; pass++) {
      qf = frame || this.getDemoFrame();
      await this.fillSectionByMeta(qf, 'qualificationData', data, this.TD._meta).catch(() => {});
      await page.waitForTimeout(1500).catch(() => {});
    }

    // Fallback: fill each known field by label explicitly in case fillSectionByMeta missed it
    const knownFields = [
      { key: 'graduationDay', label: 'Graduation Day', type: 'date' },
      { key: 'instituteOrUniversity', label: 'Institute or University', type: 'text' },
      { key: 'mainSubject', label: 'Main Subject', type: 'text' },
      { key: 'marksObtained', label: 'Marks Obtained', type: 'number' },
      { key: 'marksObtainedPcnt', label: 'Marks Obtained (Pcnt.)', type: 'number' },
      { key: 'classObtained', label: 'Class Obtained', type: 'select' }
    ];
    for (const f of knownFields) {
      const v = rec[f.key];
      if (v === undefined || v === null || String(v).trim() === '') continue;
      for (let pass = 0; pass < 2; pass++) {
        qf = frame || this.getDemoFrame();
        const ok = await this.setGenericFieldByLabel(qf, f.label, String(v), f.type).catch(() => false);
        if (ok) { await page.waitForTimeout(500).catch(() => {}); break; }
      }
    }
    await this.syncSelectHiddenFields(frame || this.getDemoFrame()).catch(() => {});
  }

  // ==================== FILL ID DOCUMENT TAB ====================
  async fillIdDocumentTab(): Promise<void> {
    console.log('\n========== ID DOCUMENT TAB ==========');
    await this.captureEvidence('Retail ID Document - before');
    const page = this.workingPage;
    const TD = this.TD;

    await this.reacquireAccountFrame('before ID Doc tab');

    // Click ID Document tab
    await this.accountFrame.evaluate(() => {
      if (typeof (window as any).showTabFortabDemoForm === 'function') (window as any).showTabFortabDemoForm('tpageCont5');
      else { const tab = document.getElementById('td_tpageCont5') || document.getElementById('tab_tpageCont5'); if (tab) (tab as HTMLElement).click(); }
    }).catch(() => {});
    console.log('\u2713 Clicked ID Document tab');
    await page.waitForTimeout(this.timeouts.medium);

    let idDocFrame: any = this.accountFrame;
    const formDispFrame = page.frame({ name: 'formDispFrame' });
    if (formDispFrame) idDocFrame = formDispFrame;

    // Wait for AddIdentificationDetails button
    let idDocReady = false;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      for (const f of [idDocFrame, this.accountFrame]) {
        const has = await f.evaluate(() => { const b = document.querySelector('input[name="AddIdentificationDetails"]') as HTMLInputElement; return b ? b.getBoundingClientRect().width > 0 : false; }).catch(() => false);
        if (has) { idDocReady = true; idDocFrame = f; break; }
      }
      if (idDocReady) break;
      await this.accountFrame.evaluate(() => { if (typeof (window as any).showTabFortabDemoForm === 'function') (window as any).showTabFortabDemoForm('tpageCont5'); }).catch(() => {});
      await page.waitForTimeout(this.timeouts.short3);
    }

    const docsToAdd = Array.isArray(TD.documents) ? [...TD.documents] : [];
    if (TD.validDocData?.documentCode && !docsToAdd.some(d => d.documentCode === TD.validDocData.documentCode)) {
      docsToAdd.push(TD.validDocData);
    }
    if (docsToAdd.length === 0) docsToAdd.push(TD.validDocData);
    // If a Passport (IDPAS) record exists, prefer it; otherwise respect workbook values
    const hasPassport = docsToAdd.some(d => String(d.documentCode).toUpperCase().includes('PAS'));
    for (let i = 0; i < docsToAdd.length; i++) {
      const doc = docsToAdd[i];
      const isPassport = String(doc.documentCode || '').toUpperCase().includes('PAS') || String(doc.documentType || '').toLowerCase().includes('passport');
      if (hasPassport) doc.isPreferred = isPassport ? 'Y' : 'N';
    }
    for (const docData of docsToAdd) {
      const docCodeUpper = String(docData.documentCode || '').toUpperCase();
      const docTypeUpper = String(docData.documentType || '').toUpperCase();
      // Some document codes (e.g. OTDOC / OTHER) do not accept an expiry date.
      const skipExpiry = docCodeUpper === 'OTDOC' || docTypeUpper === 'OTHER';
      // Ensure every document has the mandatory date fields populated so the popup save
      // does not fail silently and leave the General Details identification grid empty.
      if (!docData.expiryDate && !skipExpiry) docData.expiryDate = '31/12/2099';
      if (skipExpiry) docData.expiryDate = '';
      if (!docData.receivedOn && docData.issueDate) docData.receivedOn = docData.issueDate;
      if (!docData.receivedOn) docData.receivedOn = '01/01/2020';
      if (!docData.countryOfIssue) docData.countryOfIssue = 'BM';
      if (!docData.countryOfIssueDisplay) docData.countryOfIssueDisplay = docData.countryOfIssue === 'BM' ? 'BERMUDA' : docData.countryOfIssue;

    // Open popup
    const addBtn = idDocFrame.locator('input[name="AddIdentificationDetails"], input[value="Add Identification Document Details"]').first();
    if (!(await addBtn.isVisible({ timeout: this.timeouts.long }).catch(() => false))) { console.log('\u26a0 Add ID Doc button not found'); return; }

    const popupPromise = page.context().waitForEvent('page', { timeout: this.timeouts.popupLoad }).catch(() => null);
    try { await addBtn.click({ force: true, timeout: 10000 }); } catch (_) {
      await idDocFrame.evaluate(() => { const b = document.querySelector('input[name="AddIdentificationDetails"]') as HTMLInputElement; if (b) b.click(); });
    }
    console.log('\u2713 Clicked Add Identification Document Details');

    const docPopup = await popupPromise;
    if (!docPopup) { console.log('\u26a0 No ID Doc popup opened'); return; }

    await this.waitForPopupReady(docPopup, 'ID Doc');
    const target = await this.findPopupTarget(docPopup);

    // Document Type
    const docTypeSelect = target.locator('select[name="EntityDocumentBO.DocTypeCode"]');
    if (await docTypeSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
      const opts = await this.getSelectOptions(target, 'select[name="EntityDocumentBO.DocTypeCode"]');
      const targetType = opts.find(o => o === docData.documentType) || opts.find(o => o.includes(docData.documentType || 'IDCUS')) || opts.find(o => o !== '--Select--' && o.length > 0);
      if (targetType) {
        await docTypeSelect.selectOption({ label: targetType });
        await docTypeSelect.evaluate((el: HTMLSelectElement) => el.dispatchEvent(new Event('change', { bubbles: true })));
        console.log(`\u2713 Document Type: ${targetType}`);
        for (let i = 0; i < 5; i++) {
          await docPopup.waitForTimeout(this.timeouts.short);
          const docCodes = await this.getSelectOptions(target, 'select[name="EntityDocumentBO.DocCode"]');
          if (docCodes.some(o => o !== '--Select--' && o.length > 0)) break;
        }
      }
    }

    // Document Code
    const docCodeSelect = target.locator('select[name="EntityDocumentBO.DocCode"]');
    if (await docCodeSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
      const opts = await this.getSelectOptions(target, 'select[name="EntityDocumentBO.DocCode"]');
      const targetCode = opts.find(o => o.includes(docData.documentCode)) || opts.find(o => o !== '--Select--' && o.length > 0);
      if (targetCode) {
        await docCodeSelect.selectOption({ label: targetCode });
        await docCodeSelect.evaluate((el: HTMLSelectElement) => el.dispatchEvent(new Event('change', { bubbles: true })));
        console.log(`\u2713 Document Code: ${targetCode}`);
      }
    }

    // Unique ID
    const uid = target.locator('input[name="EntityDocumentBO.ReferenceNumber"]');
    if (await uid.isVisible({ timeout: 3000 }).catch(() => false)) { await uid.fill(''); await uid.fill(docData.uniqueId); console.log(`\u2713 Unique ID: ${docData.uniqueId}`); }

    // Place of Issue via LOV
    await this.selectDocLov(docPopup, target, 'btnone_EntityDocumentBO.PlaceOfIssue', docData.placeOfIssue, 'Place of Issue', 'EntityDocumentBO.PlaceOfIssue', 'Cat_EntityDocumentBO.PlaceOfIssue');
    // Country of Issue via LOV (workbook-driven; default to INDIA/IN when missing)
    const countryOfIssue = docData.countryOfIssueDisplay || docData.countryOfIssue || 'INDIA';
    const countryCode = docData.countryOfIssue || 'IN';
    await this.selectDocLov(docPopup, target, 'btnone_EntityDocumentBO.CountryOfIssue', countryOfIssue, 'Country of Issue', 'EntityDocumentBO.CountryOfIssue', 'Cat_EntityDocumentBO.CountryOfIssue', countryCode);

    // Issue Date, Expiry Date (only set when workbook has a value)
    if (docData.issueDate) {
      await target.evaluate((val: string) => { const el = document.querySelector('input[name="3_EntityDocumentBO.DocIssueDate"]') as HTMLInputElement; if (el) { el.removeAttribute('readonly'); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); } }, docData.issueDate).catch(() => {});
      console.log(`\u2713 Issue Date: ${docData.issueDate}`);
    }
    if (docData.expiryDate) {
      await target.evaluate((val: string) => { const el = document.querySelector('input[name="3_EntityDocumentBO.DocExpiryDate"]') as HTMLInputElement; if (el) { el.removeAttribute('readonly'); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); } }, docData.expiryDate).catch(() => {});
      console.log(`\u2713 Expiry Date: ${docData.expiryDate}`);
    }

    // Is Document Verified
    const isVerified = target.locator('select[name="EntityDocumentBO.IsDocumentVerified"]');
    if (await isVerified.isVisible({ timeout: 2000 }).catch(() => false)) {
      if (!(await isVerified.isDisabled().catch(() => true))) {
        const verifiedOpts = await isVerified.locator('option').allTextContents().catch(() => []);
        const desiredVerified = ['Y', 'YES', 'TRUE', '1'];
        const verifiedOpt = verifiedOpts.find((o: string) => desiredVerified.includes(o.trim().toUpperCase())) || 'Y';
        await isVerified.selectOption({ label: verifiedOpt }).catch(() => isVerified.selectOption({ value: 'Y' }).catch(() => {}));
        console.log(`\u2713 Is Document Verified: ${verifiedOpt}`);
      }
    }

    // Is Preferred
    const preferredVal = String(docData.isPreferred || docData.mandatoryDocument || 'Y').toUpperCase();
    const isYes = ['Y', 'YES', 'TRUE', '1'].includes(preferredVal);
    const isPreferredSel = target.locator('select[name*="IsPreferred" i]');
    if (await isPreferredSel.isVisible({ timeout: 2000 }).catch(() => false)) {
      const opts = await isPreferredSel.locator('option').allTextContents().catch(() => []);
      const desired = isYes ? ['Y', 'YES', 'TRUE', '1'] : ['N', 'NO', 'FALSE', '0'];
      const preferredOpt = opts.find((o: string) => desired.includes(o.trim().toUpperCase())) || opts.find((o: string) => o.trim() !== '--Select--' && o.trim() !== '');
      if (preferredOpt) await isPreferredSel.selectOption({ label: preferredOpt }).catch(() => {});
    } else {
      const isPreferredChk = target.locator('input[type="checkbox"][name*="IsPreferred" i], input[type="radio"][name*="IsPreferred" i]').first();
      if (await isPreferredChk.isVisible({ timeout: 2000 }).catch(() => false)) {
        if (isYes) await isPreferredChk.check().catch(() => {});
      }
    }

    // Received On
    if (docData.receivedOn) {
      await target.evaluate((val: string) => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        const candidates = ['3_EntityDocumentBO.ReceivedDate', '3_EntityDocumentBO.DocReceivedDate', 'EntityDocumentBO.ReceivedDate', 'EntityDocumentBO.DocReceivedDate'];
        for (const n of candidates) {
          const el = document.querySelector(`input[name="${n}"]`) as HTMLInputElement;
          if (el) { el.removeAttribute('readonly'); el.value = val; fire(el); }
        }
      }, docData.receivedOn).catch(() => {});
      console.log(`\u2713 Received On: ${docData.receivedOn}`);
    }

    // Save
    const dlgs: string[] = [];
    const dlgHandler = async (d: Dialog) => { dlgs.push(d.message()); await d.accept().catch(() => {}); };
    docPopup.on('dialog', dlgHandler);
    const saveBtn = target.locator('input[name="save"], input[name="SAVE"], input[value="Save"]').first();
    if (await saveBtn.isVisible({ timeout: 5000 }).catch(() => false)) { await saveBtn.click(); console.log('\u2713 Clicked Save'); }
    if (!docPopup.isClosed()) await docPopup.waitForTimeout(3000).catch(() => {});
    docPopup.removeListener('dialog', dlgHandler);

    if (!docPopup.isClosed()) {
      try { await docPopup.waitForEvent('close', { timeout: 5000 }); } catch (_) {}
      await this.safeClosePopup(docPopup, 5000);
    }
    console.log('\u2713 ID Doc saved');
    }
    await page.waitForTimeout(this.timeouts.short3);

    // Mark the preferred and verified document row in the parent grid (Passport / preferred workbook doc)
    const preferredDoc = docsToAdd.find((d: any) => String(d.isPreferred).toUpperCase() === 'Y') || (hasPassport ? docsToAdd.find((d: any) => String(d.documentCode || '').toUpperCase().includes('PAS')) : null) || docsToAdd[docsToAdd.length - 1];
    const preferredIdentifier = preferredDoc ? String(preferredDoc.uniqueId || preferredDoc.documentCode || preferredDoc.documentType || '') : '';
    for (const f of [page.frame({ name: 'formDispFrame' }) || idDocFrame, ...page.frames()]) {
      let marked = false;
      if (preferredIdentifier) {
        marked = await f.evaluate((ident: string) => {
          const rows = Array.from(document.querySelectorAll('tr'));
          for (const row of rows) {
            if ((row.textContent || '').includes(ident)) {
              const inputs = Array.from(row.querySelectorAll('input[type="radio"], input[type="checkbox"]')) as HTMLInputElement[];
              for (const inp of inputs) {
                if (inp.offsetWidth > 0 && inp.offsetHeight > 0) { inp.click(); inp.checked = true; inp.dispatchEvent(new Event('change', { bubbles: true })); return true; }
              }
            }
          }
          return false;
        }, preferredIdentifier).catch(() => false);
      }
      if (!marked) {
        for (const sel of ['input[type="radio"][name="radio1"]', 'input[type="radio"][name="radio0"]', 'input[type="radio"]', 'input[name="IsPreferred"]']) {
          const btn = f.locator(sel).first();
          if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) { await btn.click(); marked = true; break; }
        }
      }
      if (marked) { console.log('\u2713 Marked document as Preferred (row identifier: ' + preferredIdentifier + ')'); break; }
    }
    // Also try to mark the same row as Document Verified if a checkbox is available in the grid.
    if (preferredIdentifier) {
      for (const f of [page.frame({ name: 'formDispFrame' }) || idDocFrame, ...page.frames()]) {
        const verifiedMarked = await f.evaluate((ident: string) => {
          const rows = Array.from(document.querySelectorAll('tr'));
          for (const row of rows) {
            if ((row.textContent || '').includes(ident)) {
              const inputs = Array.from(row.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[];
              for (const inp of inputs) {
                const name = (inp.name || '').toLowerCase();
                if (name.includes('verify') || name.includes('verified') || name.includes('docverified')) {
                  if (!inp.checked) { inp.click(); inp.checked = true; inp.dispatchEvent(new Event('change', { bubbles: true })); }
                  return true;
                }
              }
            }
          }
          return false;
        }, preferredIdentifier).catch(() => false);
        if (verifiedMarked) { console.log('\u2713 Marked document as Verified in grid'); break; }
      }
    }
    await this.closeUnexpectedPopups(page);
    await page.waitForTimeout(this.timeouts.short3);
    await this.captureEvidence('Retail ID Document - after');
  }

  // ==================== FILL CURRENCY TAB ====================
  async fillCurrencyTab(): Promise<void> {
    console.log('\n========== CURRENCY TAB ==========');
    await this.captureEvidence('Retail Currency - before');
    const page = this.workingPage;
    const TD = this.TD;

    // Activate the Currency sub-tab via the wizard tab driver and wait for the
    // matching formDispFrame to become visible.
    let ccyFrame: any = await this.activateWizardTab(
      'tpageCont6',
      /RetailTF_det|MainTFDetForm|AccountMod_det|CIFMod_det/i,
      'input[name*=\"Add\"], input[name*=\"CCY\"], input[name*=\"MiscellaneousInfo\"], input[name*=\"strText10\"]'
    );
    if (!ccyFrame) {
      // Fallback: click any visible 'Currency' text and search broadly for the frame.
      for (const f of page.frames()) {
        const t = f.getByText('Currency', { exact: false }).first();
        if (await t.isVisible({ timeout: 3000 }).catch(() => false)) { await t.click(); console.log('\u2713 Clicked Currency tab (text fallback)'); break; }
      }
      await page.waitForTimeout(this.timeouts.medium);
      ccyFrame = await this.findActiveFormDispFrame(
        page,
        /RetailTF_det|MainTFDetForm|AccountMod_det|CIFMod_det/i,
        'input[name*=\"Add\"], input[name*=\"CCY\"], input[name*=\"MiscellaneousInfo\"], input[name*=\"strText10\"]'
      );
    }
    if (!ccyFrame) ccyFrame = this.accountFrame || page.frames().find((f: any) => !f.isDetached() && /AccountMod_det|RetailTF_det/i.test(f.url()));
    if (!ccyFrame) { console.log('\u26a0 Could not locate Currency tab frame'); return; }

    await page.waitForTimeout(this.timeouts.medium);
    const ccyList = TD.currencies || [TD.validCcyData];
    const CCY_FIELDS = {
      ccyDisplay: 'Cat_PsychographicBO.MiscellaneousInfo.strText10',
      ccyCode: 'PsychographicBO.MiscellaneousInfo.strText10',
      creditDiscount: '3_PsychographicBO.MiscellaneousInfo.dbFloat1',
      debitDiscount: '3_PsychographicBO.MiscellaneousInfo.dbFloat2',
      withholdingTax: '3_PsychographicBO.MiscellaneousInfo.dbFloat3',
      floorLimit: '3_PsychographicBO.MiscellaneousInfo.dbFloat4',
      expiryDate: '3_PsychographicBO.MiscellaneousInfo.dtDate1'
    };

    let ccyPopup: Page | null = null;
    let ccyTarget: any = null;

    const getCcyTarget = async (): Promise<any> => {
      if (!ccyPopup || ccyPopup.isClosed()) return null;
      return this.findPopupTarget(ccyPopup);
    };
    const evalCcy = async (fn: (args: any) => any, arg: any): Promise<any> => {
      let lastErr: any;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (!ccyTarget) ccyTarget = await getCcyTarget();
          if (!ccyTarget) throw new Error('No CCY target frame');
          return await ccyTarget.evaluate(fn, arg);
        } catch (e: any) {
          lastErr = e;
          if (attempt === 2 || !e.message?.includes('has been closed')) throw e;
          console.log('  \u26a0 CCY frame closed, reacquiring...');
          await page.waitForTimeout(this.timeouts.short3);
          ccyTarget = await getCcyTarget();
        }
      }
      throw lastErr;
    };

    for (const ccyData of ccyList) {
      if (ccyPopup && ccyPopup.isClosed()) { ccyPopup = null; ccyTarget = null; }
      // Open CCY popup, reusing any already-open popup from a previous record
      const baseTargets = Array.from(new Set([ccyFrame, this.accountFrame, ...page.frames()]));
      const framesToSearch: any[] = [...baseTargets];
      if (ccyPopup && !ccyPopup.isClosed()) {
        framesToSearch.unshift(ccyPopup);
        for (const f of ccyPopup.frames()) { if (!framesToSearch.includes(f)) framesToSearch.unshift(f); }
      }
      for (const sf of framesToSearch) {
        for (const sel of ['input[value="Add CCY"]', 'input[name*="AddCCY"]', 'input[name*="AddCcy"]', 'input[value="Add"]', 'input[name*="Add"]']) {
          const btn = sf.locator(sel).first();
          if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
            const pp = page.context().waitForEvent('page', { timeout: this.timeouts.popupLoad }).catch(() => null);
            await btn.click();
            ccyPopup = (await pp) || ccyPopup;
            if (ccyPopup) { await this.waitForPopupReady(ccyPopup, 'CCY'); ccyTarget = await this.findPopupTarget(ccyPopup); }
            break;
          }
        }
        if (ccyPopup) break;
        const link = sf.getByText('Add CCY', { exact: false }).first();
        if (await link.isVisible({ timeout: 2000 }).catch(() => false)) {
          const pp = page.context().waitForEvent('page', { timeout: this.timeouts.popupLoad }).catch(() => null);
          await link.click();
          ccyPopup = (await pp) || ccyPopup;
          if (ccyPopup) { await this.waitForPopupReady(ccyPopup, 'CCY'); ccyTarget = await this.findPopupTarget(ccyPopup); }
          break;
        }
      }

      if (!ccyPopup || !ccyTarget) { console.log('\u26a0 Could not open CCY popup'); break; }

      // Set CCY via evaluate
      await evalCcy((args: { codeName: string; dispName: string; code: string }) => {
        const ce = document.querySelector(`input[name="${args.codeName}"]`) as HTMLInputElement;
        const de = document.querySelector(`input[name="${args.dispName}"]`) as HTMLInputElement;
        if (ce) { ce.value = args.code; ce.dispatchEvent(new Event('change', { bubbles: true })); }
        if (de) { de.value = args.code; de.dispatchEvent(new Event('change', { bubbles: true })); }
      }, { codeName: CCY_FIELDS.ccyCode, dispName: CCY_FIELDS.ccyDisplay, code: ccyData.ccy });
      console.log(`\u2713 CCY: ${ccyData.ccy}`);

      // Fill CCY fields
      const fieldMap = [
        { name: CCY_FIELDS.creditDiscount, value: ccyData.creditDiscountPcnt, label: 'Credit Discount' },
        { name: CCY_FIELDS.debitDiscount, value: ccyData.debitDiscountPcnt, label: 'Debit Discount' },
        { name: CCY_FIELDS.withholdingTax, value: ccyData.withholdingTaxPcnt, label: 'Withholding Tax' },
        { name: CCY_FIELDS.floorLimit, value: ccyData.withholdingTaxFloorLimit, label: 'Floor Limit' },
        { name: CCY_FIELDS.expiryDate, value: ccyData.preferentialExpiryDate, label: 'Expiry Date' }
      ];
      for (const field of fieldMap) {
        await evalCcy((a: { fieldName: string; val: string }) => {
          const el = document.querySelector(`input[name="${a.fieldName}"]`) as HTMLInputElement;
          if (el) { el.removeAttribute('readonly'); el.value = a.val; el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); }
        }, { fieldName: field.name, val: field.value });
        console.log(`\u2713 ${field.label}: ${field.value}`);
      }

      // Save CCY popup - search the popup main page plus every child frame.
      let ccySaveBtn: any = null;
      const saveSelectors = [
        'input[name="save"]', 'input[name="SAVE"]', 'input[id*="save" i]', 'input[value="Save" i]',
        'input[value="save"]', 'input[value="OK"]', 'input[value="Submit"]', 'input[value*="Save" i]',
        'button', 'input[type="image"]', 'input[type="button"]'
      ];
      const ccySearchTargets = [ccyPopup, ...ccyPopup.frames()];
      for (const pf of ccySearchTargets) {
        for (const sel of saveSelectors) {
          const b = pf.locator(sel).first();
          if (await b.isVisible({ timeout: 3000 }).catch(() => false)) {
            const txt = await b.getAttribute('value').catch(() => '');
            const name = await b.getAttribute('name').catch(() => '');
            if (!ccySaveBtn || (txt || '').toLowerCase().includes('save') || (name || '').toLowerCase().includes('save')) { ccySaveBtn = b; }
            if ((txt || '').toLowerCase().includes('save') || (name || '').toLowerCase().includes('save')) break;
          }
        }
        if (ccySaveBtn) {
          const txt = await ccySaveBtn.getAttribute('value').catch(() => '');
          const name = await ccySaveBtn.getAttribute('name').catch(() => '');
          if ((txt || '').toLowerCase().includes('save') || (name || '').toLowerCase().includes('save')) break;
        }
      }
      if (ccySaveBtn) {
        const ccyDlgHandler = async (d: Dialog) => { await d.accept().catch(() => {}); };
        ccyPopup.on('dialog', ccyDlgHandler);
        await ccySaveBtn.click();
        console.log('\u2713 Clicked Save');
        try { await ccyPopup.waitForEvent('close', { timeout: 5000 }); ccyPopup = null; ccyTarget = null; } catch (_) {}
        console.log('\u2713 CCY popup saved');
        try { ccyPopup?.removeListener('dialog', ccyDlgHandler); } catch (_) {}
      } else {
        console.log('\u26a0 Save button not found in CCY popup');
      }
      await page.waitForTimeout(this.timeouts.short3);
      await this.closeUnexpectedPopups(page);
    }

    await this.captureEvidence('Retail Currency - after');
  }

  // ==================== FILL DEMOGRAPHIC TAB ====================
  async fillDemographicTab(): Promise<void> {
    console.log('\n========== DEMOGRAPHIC TAB ==========');
    await this.captureEvidence('Retail Demographic - before');
    const page = this.workingPage;
    const TD = this.TD;

    // Click the outer Demographic tab and wait for its server-bound form.
    const clicked = await this.clickTabByText(page, 'Demographic');
    if (!clicked) {
      await this.clickTabById(page, 'tab1');
      await this.clickTabById(page, 'tpageCont1');
    }
    if (clicked) console.log('\u2713 Clicked Demographic tab');
    await page.waitForTimeout(this.timeouts.medium);

    let demoFrame: any = await this.findActiveFormDispFrame(
      page,
      /DemographicMod_det|MainDemographicDetForm|MainDemographicDetFormCust/i
    );
    if (!demoFrame) {
      for (const f of page.frames()) {
        if (!f.isDetached() && /DemographicMod_det|MainDemographicDetForm|MainDemographicDetFormCust/i.test(String(f.url?.() || ''))) {
          const ok = await f.evaluate(() => { const b = document.body; return !!(b && b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().height > 0); }).catch(() => false);
          if (ok) { demoFrame = f; break; }
        }
      }
    }
    if (!demoFrame) demoFrame = this.getDemoFrame();

    // Wait for demographic fields to load on the active frame
    let demoFieldCount = 0;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const count = await demoFrame.evaluate(() => Array.from(document.querySelectorAll('input, select, textarea')).filter(el => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length).catch(() => 0);
      if (count >= 5) { demoFieldCount = count; break; }
      await page.waitForTimeout(this.timeouts.short3);
    }

    // Discover field names dynamically
    const fieldInfo = await demoFrame.evaluate(() => {
      const info: any = { nationalityFields: [], maritalFields: [], allSelects: [], allLovButtons: [] };
      document.querySelectorAll('input, select').forEach(el => {
        const inp = el as HTMLInputElement;
        const name = inp.name || '';
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) return;
        if (name.toLowerCase().includes('national') || name.toLowerCase().includes('nationality')) info.nationalityFields.push({ name, type: inp.type, tag: el.tagName, value: inp.value });
        if (name.toLowerCase().includes('marital')) info.maritalFields.push({ name, type: inp.type, tag: el.tagName, value: inp.value });
        if (el.tagName === 'SELECT') { const sel = el as HTMLSelectElement; const opts = Array.from(sel.options).map(o => o.text.trim()).filter(t => t.length > 0); info.allSelects.push({ name, options: opts.slice(0, 20) }); }
      });
      document.querySelectorAll('input[type="button"]').forEach(el => { const inp = el as HTMLInputElement; if (inp.name.startsWith('btnone_') || inp.name.startsWith('btntwo_')) info.allLovButtons.push({ name: inp.name }); });
      return info;
    }).catch(() => ({ nationalityFields: [], maritalFields: [], allSelects: [], allLovButtons: [] }));

    this.nationalityDisplay = fieldInfo.nationalityFields.find((f: any) => f.name.startsWith('Cat_'))?.name || '';
    this.nationalityCode = fieldInfo.nationalityFields.find((f: any) => !f.name.startsWith('Cat_') && !f.name.startsWith('btn') && !f.name.startsWith('pi_'))?.name || '';
    this.nationalityLovBtn = fieldInfo.allLovButtons.find((b: any) => b.name.toLowerCase().includes('national'))?.name || '';
    this.maritalStatusField = fieldInfo.maritalFields.find((f: any) => f.tag === 'SELECT')?.name || '';

    // Nationality (workbook-driven) - direct code/display first to avoid LOV popup hangs
    const nationalityValue = String(TD.demographicData?.nationalityDisplay || TD.demographicData?.nationality || '');
    const nationalityCode = String(TD.demographicData?.nationality || '');
    let natSelected = false;

    if (nationalityCode && this.nationalityCode && this.nationalityDisplay) {
      natSelected = await this.setLov(demoFrame, [this.nationalityCode], [this.nationalityDisplay], nationalityCode, nationalityValue, 'Nationality').catch(() => false) || false;
    }

    if (!natSelected && this.nationalityCode && nationalityCode) {
      await this.lovSetDirectCodeDisplay(demoFrame, this.nationalityCode, nationalityCode, nationalityValue, 'Nationality').catch(() => {});
      natSelected = true;
      console.log(`\u2713 Nationality: ${nationalityValue} (direct)`);
    }

    // Fallback to LOV popup only when direct field discovery failed
    if (!natSelected && nationalityValue) {
      try {
        natSelected = await this.selectLovValue({ parentPage: page, target: demoFrame, buttonName: this.nationalityLovBtn, searchValue: nationalityValue, label: 'Nationality', config: this.config, directFieldName: this.nationalityCode || undefined });
      } catch (e) { console.log('\u26a0 Nationality LOV error: ' + ((e as Error).message || '').substring(0, 100)); }
    }
    await page.waitForTimeout(this.timeouts.short).catch(() => {});

    // Residence Country
    demoFrame = this.getDemoFrame();
    try {
      const resInfo = await demoFrame.evaluate(() => {
        const fields = { codeName: '', dispName: '', codeVal: '' };
        document.querySelectorAll('input').forEach(el => {
          const inp = el as HTMLInputElement;
          if (inp.name.includes('Residence_Country') && !inp.name.startsWith('Cat_') && !inp.name.startsWith('btn') && !inp.name.startsWith('pi_')) { fields.codeName = inp.name; fields.codeVal = inp.value; }
          if (inp.name.startsWith('Cat_') && inp.name.includes('Residence_Country')) fields.dispName = inp.name;
        });
        return fields;
      }).catch(() => ({ codeName: '', dispName: '', codeVal: '' }));
      if (resInfo.codeName && (!resInfo.codeVal || resInfo.codeVal.length === 0)) {
        const resCode = String(TD.demographicData?.countryOfBirth ?? '');
        const resDisplay = String(TD.demographicData?.countryOfBirthDisplay ?? '');
        if (resCode && resDisplay) {
          await demoFrame.evaluate((a: { code: string; disp: string; codeVal: string; dispVal: string }) => {
            const ce = document.querySelector(`input[name="${a.code}"]`) as HTMLInputElement;
            const de = document.querySelector(`input[name="${a.disp}"]`) as HTMLInputElement;
            if (ce) { ce.value = a.codeVal; ce.dispatchEvent(new Event('change', { bubbles: true })); }
            if (de) { de.value = a.dispVal; de.dispatchEvent(new Event('change', { bubbles: true })); }
          }, { code: resInfo.codeName, disp: resInfo.dispName, codeVal: resCode, dispVal: resDisplay }).catch(() => {});
          console.log(`\u2713 Residence Country: ${resDisplay}`);
        } else {
          console.log('\u26a0 Residence Country not found in workbook data');
        }
      }
    } catch (e) { console.log(`\u26a0 Residence Country error: ${(e as Error).message?.substring(0, 80)}`); }

    // Marital Status: set the discovered select by value/text, using the CRM sheet value.
    const marVal = this.TD.demographicData?.maritalStatus;
    if (marVal) {
      let marSet = false;
      if (this.maritalStatusField) {
        marSet = await this.setSelect(demoFrame, [this.maritalStatusField], marVal, 'Marital Status').catch(() => false) || false;
      }
      if (!marSet) {
        marSet = await this.setSelectOrLovByLabel(demoFrame, 'Marital Status', marVal, undefined, 'select').catch(() => false) || false;
      }
      if (!marSet) {
        // Cross-frame fallback: search every frame for any select whose options contain
        // the desired marital value, or a select near a "Marital Status" label/identifier.
        for (const f of page.frames()) {
          const found = await f.evaluate((val: string) => {
            const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
            const v = val.toUpperCase();
            // First try a label-aware lookup.
            const label =
              document.getElementById('lblDemographicModBO.Marital_Status') as HTMLElement ||
              document.getElementById('lblDemographicBO.Marital_Status') as HTMLElement ||
              Array.from(document.querySelectorAll('label, td, th, div, span')).find(el => {
                const t = (el.textContent || '').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
                return t.startsWith('marital status') && t.includes('status');
              }) as HTMLElement;
            let candidateSels: HTMLSelectElement[] = [];
            if (label) {
              const row = label.closest('tr, td, div, fieldset, form, table');
              if (row) candidateSels = Array.from(row.querySelectorAll('select'));
            }
            if (!candidateSels.length) {
              candidateSels = Array.from(document.querySelectorAll('select'));
            }
            for (const sel of candidateSels) {
              for (const o of Array.from(sel.options)) {
                const ot = o.text.trim().toUpperCase();
                const ov = o.value.toUpperCase();
                if (ot === v || ov === v || ot.startsWith(v) || ot.includes(v) || v.includes(ot)) {
                  if (sel.value !== o.value) {
                    sel.disabled = false; sel.removeAttribute('readonly');
                    sel.value = o.value; fire(sel);
                  }
                  return o.text.trim();
                }
              }
            }
            return '';
          }, marVal).catch(() => '');
          if (found) { marSet = true; console.log(`\u2713 Marital Status: ${found}`); break; }
        }
      }
      if (marSet) console.log(`\u2713 Marital Status: ${marVal}`);
      else console.log(`\u26a0 Marital Status not set: ${marVal}`);
    }

    // Available Channels (dual list under Demographics)
    const availableChannels = TD.demographicData?.availableChannels;
    if (availableChannels) {
      await this.setDualListByLabel(demoFrame, 'Available Channels', String(availableChannels)).catch(() => {});
    }

    // Fill the remaining Demographic General Details fields from the workbook.
    // This must run while the General Details sub-tab is still active so the
    // controls are visible and can be matched by label.
    await this.fillDemographicGeneralDetails(demoFrame, this.TD.demographicData).catch(() => {});

    // Do not Save the main demographic section now; all tab data must be persisted only on final Submit.
    await this.syncSelectHiddenFields(demoFrame).catch(() => {});
    await page.waitForTimeout(this.timeouts.medium).catch(() => {});

    // Qualification sub-tab
    console.log('\n=== Qualification Details ===');
    let qualificationTabClicked = false;
    const qLabels = ['Qualification Details', 'Education Details', 'Qualification', 'Education'];
    const qFrames = [this.accountFrame, page.frame({ name: 'formDispFrame' }), ...page.frames()].filter(Boolean);
    for (const f of qFrames as any[]) {
      const clicked = await f.evaluate((labels: string[]) => {
        const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').trim().toLowerCase();
        const all = Array.from(document.querySelectorAll('a, td, span, div, li, button, input[type="button"]')) as HTMLElement[];
        for (const label of labels) {
          const target = label.toLowerCase();
          for (const e of all) {
            const txt = normalize(e.textContent || e.getAttribute('value') || '');
            const rect = e.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0 && (txt === target || txt.endsWith(label.toLowerCase()))) {
              const tag = e.tagName.toLowerCase();
              if (tag === 'input' || tag === 'button' || tag === 'a' || tag === 'td' || tag === 'li' || tag === 'span') {
                e.click();
                return label;
              }
            }
          }
        }
        return '';
      }, qLabels).catch(() => '');
      if (clicked) { qualificationTabClicked = true; console.log('\u2713 Clicked Qualification tab: ' + clicked); break; }
      for (const label of qLabels) {
        const qTab = f.getByText(label, { exact: false }).first();
        if (await qTab.isVisible({ timeout: 2000 }).catch(() => false)) { await qTab.click(); qualificationTabClicked = true; console.log('\u2713 Clicked Qualification tab: ' + label); break; }
      }
      if (qualificationTabClicked) break;
    }
    if (qualificationTabClicked) {
      await page.waitForTimeout(this.timeouts.medium).catch(() => {});
      demoFrame = this.getDemoFrame();

      // The qualification form may load in a separate iframe/popup (DemographicEducationDetails)
      const qUrlPattern = /DemographicEducation|EducationDetails|Qualification|Education/i;
      let qFrame: any = null;
      for (const f of page.frames()) {
        if (qUrlPattern.test(f.url())) {
          const c = await this.countVisibleFields(f).catch(() => 0);
          if (c >= 5) { qFrame = f; break; }
        }
      }
      if (!qFrame) {
        qFrame = await this.waitForFrameOrPageByUrl(page, qUrlPattern, 8000).catch(() => null);
      }
      if (qFrame) {
        demoFrame = qFrame;
        console.log(`  Qualification form found in frame/page: ${(qFrame.url?.() || qFrame.name?.() || 'popup')}`);
      }

      const qualRecords = Array.isArray(TD.qualificationData) ? TD.qualificationData : [];
      for (const rec of qualRecords) {
        let addBtn: any = null;
        if (!qFrame) {
          const searchFrames = [this.getDemoFrame(), this.accountFrame, ...page.frames()].filter(Boolean);
          for (const f of searchFrames) {
            for (const label of ['Add Educational Details', 'Add Education Details', 'Add Qualification', 'Add Education', 'Education Details', 'Add Details', 'Add']) {
              addBtn = await this.findVisibleButton(f, label);
              if (addBtn) { demoFrame = f; break; }
            }
            if (!addBtn) addBtn = await this.findButtonByKeywords(f, ['Add', 'Education']);
            if (!addBtn) addBtn = await this.findButtonByKeywords(f, ['Add', 'Qualification']);
            if (addBtn) { demoFrame = f; break; }
          }
        } else {
          // Qualification fields already visible in qFrame
          await this.fillQualificationRecord(qFrame, rec).catch(() => {});
          await this.saveCurrentSection(qFrame, 'Save');
          await this.syncSelectHiddenFields(qFrame).catch(() => {});
          continue;
        }
        if (addBtn) {
          const pagesBefore = new Set(page.context().pages().filter((p: any) => !p.isClosed()));
          const framesBefore = new Set(page.frames());
          try { await addBtn.click({ timeout: 8000 }); } catch (_) { await addBtn.evaluate((el: HTMLElement) => el.click()).catch(() => {}); }
          await page.waitForTimeout(this.timeouts.short).catch(() => {});
          let qFormFrame: any = null;
          // Look for the newly opened qualification frame/page
          for (const f of page.frames()) {
            if (!framesBefore.has(f) || qUrlPattern.test(f.url())) {
              const c = await this.countVisibleFields(f).catch(() => 0);
              if (c >= 5) { qFormFrame = f; break; }
            }
          }
          if (!qFormFrame) {
            for (const p of page.context().pages()) {
              if (!pagesBefore.has(p) && !p.isClosed() && qUrlPattern.test(p.url())) { qFormFrame = p; break; }
            }
          }
          if (qFormFrame) {
            await this.fillQualificationRecord(qFormFrame, rec).catch(() => {});
            await this.saveCurrentSection(qFormFrame, 'Save');
            await this.syncSelectHiddenFields(qFormFrame).catch(() => {});
            if (!qFormFrame.isClosed || !qFormFrame.isClosed()) { await this.safeClosePopup(qFormFrame, 5000); }
          } else {
            console.log('  Falling back to inline qualification form fill...');
            await this.fillQualificationRecord(demoFrame, rec).catch(() => {});
            // Main-form Save intentionally skipped to avoid postback/data loss; final Submit persists the data.
          }
        } else {
          console.log('\u26a0 Add Education Details button not found');
          await this.fillQualificationRecord(demoFrame, rec).catch(() => {});
          // Main-form Save intentionally skipped to avoid postback/data loss; final Submit persists the data.
        }
      }
      await page.waitForTimeout(this.timeouts.short).catch(() => {});
      demoFrame = this.getDemoFrame();
      await this.syncSelectHiddenFields(demoFrame).catch(() => {});
      await page.waitForTimeout(this.timeouts.short).catch(() => {});
    }

    // Employment Details sub-tab
    console.log('\n=== Employment Details ===');
    for (const f of page.frames()) { const tab = f.getByText('Employment Details', { exact: false }).first(); if (await tab.isVisible({ timeout: 5000 }).catch(() => false)) { await tab.click(); break; } }
    await page.waitForTimeout(this.timeouts.medium).catch(() => {});
    demoFrame = this.getDemoFrame();

    // Discover and set Employee Type
    let empFields: any[] = [];
    const empSearchFrames = [page.frame({ name: 'formDispFrame' }), ...page.frames().filter(f => { try { return f.url().includes('DemographicMod_det') || f.url().includes('Mod_det'); } catch (_) { return false; } })].filter(Boolean);
    for (const f of empSearchFrames) {
      if (!f) continue;
      const fields = await f.evaluate(() => {
        const r: any[] = [];
        document.querySelectorAll('select').forEach(el => { const sel = el as HTMLSelectElement; const rect = el.getBoundingClientRect(); if (rect.width > 0 && rect.height > 0 && sel.name !== 'op_code' && sel.name !== 'res_type' && sel.name !== 'soln_type') { r.push({ name: sel.name, options: Array.from(sel.options).map(o => o.text.trim()).filter(t => t.length > 0).slice(0, 20) }); } });
        return r;
      }).catch(() => []);
      if (fields.length > empFields.length) { empFields = fields; demoFrame = f; }
    }
    for (const ef of empFields) {
      if (ef.options.some((o: string) => o.includes('SALARIED') || o.includes('EMPLOYED') || o.includes('RETIRED')) || ef.name.toLowerCase().includes('employ')) {
        this.empTypeField = ef.name;
        break;
      }
    }

    const setSelectByOptionText = async (frame: any, selName: string, value: string, label: string): Promise<boolean> => {
      if (!selName || !value) return false;
      const sel = frame.locator(`select[name="${selName}"]`);
      if (!(await sel.isVisible({ timeout: 5000 }).catch(() => false))) return false;
      const optionValue = await frame.evaluate((args: { selName: string; match: string }) => {
        const select = document.querySelector(`select[name="${args.selName}"]`) as HTMLSelectElement;
        if (!select) return '';
        const target = args.match.trim().toUpperCase();
        if (!target) return '';
        const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('\\b' + escape(target) + '\\b', 'i');
        for (const o of Array.from(select.options)) { if (re.test(o.text.trim())) return o.value; }
        return '';
      }, { selName, match: value }).catch(() => '');
      if (optionValue) {
        await sel.selectOption(optionValue).catch(() => {});
        await frame.evaluate((sn: string) => {
          const s = document.querySelector(`select[name="${sn}"]`) as HTMLSelectElement;
          if (s) { s.dispatchEvent(new Event('change', { bubbles: true })); s.dispatchEvent(new Event('blur', { bubbles: true })); }
        }, selName).catch(() => {});
        console.log(`\u2713 ${label}: ${value}`);
        return true;
      }
      return false;
    };

    const empType = TD.employmentData?.employmentType || 'SALARIED';
    if (this.empTypeField) {
      await setSelectByOptionText(demoFrame, this.empTypeField, empType, 'Employee Type');
    }
    // Fallback: use the CRM label directly in case the discovered name was wrong.
    if (TD.employmentData?.employmentType) {
      await this.setSelectOrLovByLabel(demoFrame, 'Employement Type(Employment Details)', TD.employmentData.employmentType, undefined, 'select').catch(() => {});
      await this.setSelectOrLovByLabel(demoFrame, 'Employment Type(Employment Details)', TD.employmentData.employmentType, undefined, 'select').catch(() => {});
    }

    // Bank Relation Type is enabled only after Employment Type is populated. Wait for it, then select.
    const bankRelationTypeValue = String(TD.employmentData?.bankRelationType || '').trim();
    if (bankRelationTypeValue) {
      const isBankRelationReady = async (): Promise<boolean> => {
        for (const f of empSearchFrames) {
          if (!f) continue;
          const ready = await f.evaluate((val: string) => {
            const target = val.toUpperCase();
            const selects = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
            for (const s of selects) {
              if (s.disabled || s.getAttribute('readonly')) continue;
              const rect = s.getBoundingClientRect();
              if (rect.width === 0 || rect.height === 0) continue;
              const name = (s.name || '').toLowerCase();
              const aria = (s.getAttribute('aria-label') || '').toLowerCase();
              const row = s.closest('tr, td, div');
              const rowText = row ? (row.textContent || '').toLowerCase() : '';
              if (name.includes('bankrelation') || name.includes('bank_relation') || aria.includes('bank relation') || rowText.includes('bank relation type')) {
                const hasOptions = Array.from(s.options).some(o => {
                  const t = o.text.trim().toUpperCase();
                  const v = o.value.trim().toUpperCase();
                  return t && t !== '--SELECT--' && t !== '--Select--' && v && v !== '';
                });
                if (hasOptions) return true;
              }
            }
            return false;
          }, bankRelationTypeValue).catch(() => false);
          if (ready) return true;
        }
        return false;
      };
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && !(await isBankRelationReady())) {
        await page.waitForTimeout(500).catch(() => {});
      }
      await this.setSelectOrLovByLabel(demoFrame, 'Bank Relation Type', bankRelationTypeValue, undefined, 'select').catch(() => {});
      // Verify / fix the selection directly if the generic setter missed it
      const bankSet = await demoFrame.evaluate((val: string) => {
        const target = val.toUpperCase();
        const selects = Array.from(document.querySelectorAll('select')) as HTMLSelectElement[];
        for (const s of selects) {
          const name = (s.name || '').toLowerCase();
          const row = s.closest('tr, td, div');
          const rowText = row ? (row.textContent || '').toLowerCase() : '';
          if (name.includes('bankrelation') || name.includes('bank_relation') || rowText.includes('bank relation type')) {
            for (const o of Array.from(s.options)) {
              const ot = o.text.trim().toUpperCase();
              const ov = o.value.trim().toUpperCase();
              if (ot === target || ov === target || ot.includes(target)) {
                if (s.value !== o.value) {
                  s.value = o.value;
                  s.dispatchEvent(new Event('change', { bubbles: true }));
                  s.dispatchEvent(new Event('blur', { bubbles: true }));
                }
                return true;
              }
            }
          }
        }
        return false;
      }, bankRelationTypeValue).catch(() => false);
      if (bankSet) console.log(`\u2713 Bank Relation Type: ${bankRelationTypeValue}`); else console.log(`\u26a0 Bank Relation Type not set: ${bankRelationTypeValue}`);
    }

    // Employee Designation: use the CRM value as-is via LOV fallback (no wildcards).
    const employeeDesignation = String(TD.employmentData?.employeeDesignation || '').trim();
    if (employeeDesignation) {
      const designationSet = await this.setLovWithFallback(demoFrame, 'Employee Designation', employeeDesignation, employeeDesignation, 'Employee Designation').catch(() => false);
      if (designationSet) console.log(`\u2713 Employee Designation: ${employeeDesignation}`); else console.log(`\u26a0 Employee Designation not set: ${employeeDesignation}`);
    }

    // Income and Expense Details sub-tab
    console.log('\n=== Income and Expense Details ===');
    for (const f of page.frames()) {
      const tab = f.getByText('Income and Expense Details', { exact: false }).first();
      if (await tab.isVisible({ timeout: 5000 }).catch(() => false)) { await tab.click(); break; }
      const tab2 = f.getByText('Income and Expense', { exact: false }).first();
      if (await tab2.isVisible({ timeout: 2000 }).catch(() => false)) { await tab2.click(); break; }
    }
    await page.waitForTimeout(this.timeouts.medium).catch(() => {});
    demoFrame = this.getDemoFrame();

    // Discover income fields
    let incomeFieldInfo = { selects: [] as any[], inputs: [] as any[] };
    const incSearchFrames = [page.frame({ name: 'formDispFrame' }), ...page.frames().filter(f => { try { return f.url().includes('DemographicMod_det') || f.url().includes('Mod_det'); } catch (_) { return false; } })].filter(Boolean);
    for (const f of incSearchFrames) {
      if (!f) continue;
      const info = await f.evaluate(() => {
        const selects: any[] = []; const inputs: any[] = [];
        document.querySelectorAll('select').forEach(el => { const sel = el as HTMLSelectElement; const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && sel.name !== 'op_code' && sel.name !== 'res_type' && sel.name !== 'soln_type') { selects.push({ name: sel.name, options: Array.from(sel.options).map(o => o.text.trim()).filter(t => t.length > 0).slice(0, 20), selectedText: sel.options[sel.selectedIndex]?.text.trim() || '' }); } });
        document.querySelectorAll('input').forEach(el => { const inp = el as HTMLInputElement; const r = el.getBoundingClientRect(); const t = inp.type?.toLowerCase() || ''; if (r.width > 0 && r.height > 0 && t !== 'hidden' && t !== 'button' && t !== 'submit' && t !== 'image' && inp.name !== 'res_id') inputs.push({ name: inp.name, value: inp.value, readonly: inp.readOnly, type: t }); });
        return { selects, inputs };
      }).catch(() => ({ selects: [] as any[], inputs: [] as any[] }));
      if ((info.selects.length + info.inputs.length) > (incomeFieldInfo.selects.length + incomeFieldInfo.inputs.length)) { incomeFieldInfo = info; demoFrame = f; }
    }

    // Income and Employment Type(s) in the Income and Expense tab
    const incIncomeType = TD.incomeExpenseData?.incomeType || 'SALARIED';
    const incEmploymentType = TD.incomeExpenseData?.employmentType || TD.employmentData?.employmentType || 'SALARIED';

    // Explicit label-based fallbacks so the Income/Expense fields are not missed
    await this.setSelectOrLovByLabel(demoFrame, 'Employment Type( Income and Expense Details)', incEmploymentType, undefined, 'select').catch(() => {});
    await this.setSelectOrLovByLabel(demoFrame, 'Employment Type(Income and Expense Details)', incEmploymentType, undefined, 'select').catch(() => {});
    await this.setSelectOrLovByLabel(demoFrame, 'Income Type', incIncomeType, undefined, 'select').catch(() => {});
    await this.setSelectOrLovByLabel(demoFrame, 'Nature of Income', incIncomeType, undefined, 'select').catch(() => {});

    this.incomeTypeField = '';
    for (const sf of incomeFieldInfo.selects) {
      const isEmployment = /employ/i.test(sf.name);
      const isIncomeType = /income/i.test(sf.name) && !isEmployment;
      if (!isEmployment && !isIncomeType) continue;
      const sel = demoFrame.locator(`select[name="${sf.name}"]`);
      if (!(await sel.isVisible({ timeout: 3000 }).catch(() => false))) continue;
      const match = isEmployment ? incEmploymentType : incIncomeType;
      const val = await demoFrame.evaluate((args: { selName: string; match: string }) => {
        const sel = document.querySelector(`select[name="${args.selName}"]`) as HTMLSelectElement;
        if (!sel) return '';
        const target = args.match.trim().toUpperCase();
        if (!target) return '';
        const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('\\b' + escape(target) + '\\b', 'i');
        for (const o of Array.from(sel.options)) {
          if (re.test(o.text.trim())) return o.value;
        }
        return '';
      }, { selName: sf.name, match }).catch(() => '');
      if (val) {
        await sel.selectOption(val).catch(() => {});
        console.log(`\u2713 ${isEmployment ? 'Employment' : 'Income'} Type: ${match}`);
        if (isIncomeType) this.incomeTypeField = sf.name;
      }
    }

    // Currency field
    for (const sf of incomeFieldInfo.selects) {
      if (sf.name === 'DemographicModBO.CU_Annual_Salary_Income') { this.demoCurrencyField = sf.name; break; }
      if (sf.options.some((o: string) => o.includes('BMD') || o.includes('USD') || o.includes('EUR'))) { if (!this.demoCurrencyField) this.demoCurrencyField = sf.name; }
    }
    if (this.demoCurrencyField) {
      const ccySel = demoFrame.locator(`select[name="${this.demoCurrencyField}"]`);
      if (await ccySel.isVisible({ timeout: 5000 }).catch(() => false)) {
        const val = await demoFrame.evaluate((selName: string) => { const sel = document.querySelector(`select[name="${selName}"]`) as HTMLSelectElement; if (!sel) return ''; for (const o of Array.from(sel.options)) { if (o.text.trim().includes('BMD') || o.value === 'BMD') return o.value; } return ''; }, this.demoCurrencyField).catch(() => '');
        if (val) { await ccySel.selectOption(val).catch(() => {}); console.log('\u2713 Currency: BMD'); }
      }
    }

    // Gross Income
    this.grossIncomeField = '';
    for (const inp of incomeFieldInfo.inputs) { if (inp.name.toLowerCase().includes('salary_income') || inp.name.toLowerCase().includes('gross') || inp.name.toLowerCase().includes('annual_salary')) { this.grossIncomeField = inp.name; break; } }
    if (!this.grossIncomeField) {
      this.grossIncomeField = await demoFrame.evaluate(() => { const el = document.querySelector('input[name="3_DemographicBO.Annual_Salary_Income"]') as HTMLInputElement; return el ? el.name : ''; }).catch(() => '');
    }
    if (!this.grossIncomeField) { for (const f of page.frames()) { const found = await f.evaluate(() => { const el = document.querySelector('input[name="3_DemographicBO.Annual_Salary_Income"]') as HTMLInputElement; return el ? el.name : ''; }).catch(() => ''); if (found) { this.grossIncomeField = found; demoFrame = f; break; } } }
    if (this.grossIncomeField) {
      const grossIncome = this.TD.incomeExpenseData.grossIncome || '';
      if (grossIncome) {
        await demoFrame.evaluate((fn: string) => { const el = document.querySelector(`input[name="${fn}"]`) as HTMLInputElement; if (el) el.removeAttribute('readonly'); }, this.grossIncomeField).catch(() => {});
        const loc = demoFrame.locator(`input[name="${this.grossIncomeField}"]`);
        if (await loc.isVisible({ timeout: 5000 }).catch(() => false)) { await loc.fill(grossIncome).catch(() => {}); }
        else { await demoFrame.evaluate((a: { fn: string; v: string }) => { const el = document.querySelector(`input[name="${a.fn}"]`) as HTMLInputElement; if (el) { el.removeAttribute('readonly'); el.value = a.v; el.dispatchEvent(new Event('change', { bubbles: true })); } }, { fn: this.grossIncomeField, v: grossIncome }).catch(() => {}); }
        console.log('\u2713 Gross Income: ' + grossIncome);
      }
    }

    // Monthly Expense
    this.monthlyExpenseField = await demoFrame.evaluate(() => { const el = document.querySelector('input[name="3_DemographicBO.Annual_Operating_Exp"]') as HTMLInputElement; return el ? el.name : ''; }).catch(() => '');
    if (!this.monthlyExpenseField) { for (const f of page.frames()) { const found = await f.evaluate(() => { const el = document.querySelector('input[name="3_DemographicBO.Annual_Operating_Exp"]') as HTMLInputElement; return el ? el.name : ''; }).catch(() => ''); if (found) { this.monthlyExpenseField = found; demoFrame = f; break; } } }
    if (!this.monthlyExpenseField) { for (const inp of incomeFieldInfo.inputs) { if ((inp.name || '').toLowerCase().includes('operating_exp')) { this.monthlyExpenseField = inp.name; break; } } }
    if (this.monthlyExpenseField) {
      const monthlyExpense = this.TD.incomeExpenseData.annualOperatingExpense || '';
      if (monthlyExpense) {
        await demoFrame.evaluate((fn: string) => { const el = document.querySelector(`input[name="${fn}"]`) as HTMLInputElement; if (el) el.removeAttribute('readonly'); }, this.monthlyExpenseField).catch(() => {});
        const loc = demoFrame.locator(`input[name="${this.monthlyExpenseField}"]`);
        if (await loc.isVisible({ timeout: 5000 }).catch(() => false)) { await loc.fill(monthlyExpense).catch(() => {}); }
        else { await demoFrame.evaluate((a: { fn: string; v: string }) => { const el = document.querySelector(`input[name="${a.fn}"]`) as HTMLInputElement; if (el) { el.removeAttribute('readonly'); el.value = a.v; el.dispatchEvent(new Event('change', { bubbles: true })); } }, { fn: this.monthlyExpenseField, v: monthlyExpense }).catch(() => {}); }
        console.log('\u2713 Monthly Expense: ' + monthlyExpense);
      }
    }

    await this.fillSectionByMeta(demoFrame, 'employmentData', this.TD.employmentData, this.TD._meta).catch(() => {});
    await this.fillSectionByMeta(demoFrame, 'incomeExpenseData', this.TD.incomeExpenseData, this.TD._meta).catch(() => {});
    await this.syncSelectHiddenFields(demoFrame).catch(() => {});
    await this.captureEvidence('Retail Demographic - after');

    await this.fillPsychographicDetails();

    const additionalSections: any[] = [
      { name: 'otherBankData', tabLabels: ['Other Bank', 'Other Bank Details', 'Banking Details', 'Relationship'], isArray: true, skipSave: true },
      { name: 'creditCardData', tabLabels: ['Card', 'Credit Card', 'Card Details'], isArray: true, skipSave: true }
    ];
    const baselProfilingRequired = String(this.TD.customerData?.baselProfilingRequired || '').trim().toUpperCase();
    if (baselProfilingRequired !== 'N') {
      additionalSections.push({ name: 'riskBaselData', tabLabels: ['Risk', 'Basel', 'Risk Details', 'Basel Details'], skipSave: true });
    } else {
      console.log('\u2192 Basel Profiling Required = N; skipping Risk/Basel section');
    }
    await this.fillAdditionalSections(additionalSections, this.TD, this.TD._meta);
    await this.captureEvidence('Retail Additional sections - after');
  }

  /**
   * Row-aware Demographic General Details setter. It locates the table row for the
   * supplied label and sets every control in that row: visible code/display inputs,
   * hidden code/display companions, pi_ presence flags, native selects, checkboxes,
   * text/date/number inputs. It fires the required input/change/blur events and, for
   * LOV fields, a final blur on the visible code input so CRM validation auto-populates
   * hidden fields and enables dependent controls.
   */
  private async setGeneralDetailsField(frame: any, label: string, value: string, displayValue?: string, fieldKey?: string): Promise<boolean> {
    const code = String(value || '').trim();
    if (!code || !label) return false;
    const display = String(displayValue || '').trim();

    return await frame.evaluate((args: { label: string; code: string; display: string; fieldKey: string }) => {
      const normalize = (s: string) => String(s || '').replace(/[\s\u00A0]+/g, ' ').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const fire = (el: HTMLElement, evs: string[] = ['input', 'change', 'blur']) => { for (const ev of evs) el.dispatchEvent(new Event(ev, { bubbles: true })); };
      const isVisible = (el: HTMLElement) => {
        if ((el as HTMLInputElement).type === 'hidden') return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      };
      const isButton = (el: HTMLElement) => {
        if (el.tagName === 'BUTTON') return true;
        const t = ((el as HTMLInputElement).type || '').toLowerCase();
        return t === 'button' || t === 'submit' || t === 'image' || t === 'reset';
      };
      const stripPrefix = (n: string) => String(n || '')
        .replace(/^((3_|h_|H_|pi_|PI_|Cat_|cat_|CAT_)+)/gi, '')
        .replace(/^(AccountBO\.|AccountModBO\.|CorporateBO\.|CorporateModBO\.|DemographicBO\.|DemographicModBO\.|CreditCardBO\.|CreditCardModBO\.|RetailCardBO\.|RetailCardModBO\.|CardBO\.|CardModBO\.)/gi, '')
        .trim();

      const candidates: string[] = [];
      const add = (s: string) => { const a = normalize(s); if (a && a.length > 1) candidates.push(a); };
      add(args.label);
      if (args.fieldKey) { add(args.fieldKey); add(args.fieldKey.replace(/Display$/i, '')); }
      const unique = [...new Set(candidates)].filter(Boolean);
      if (unique.length === 0) return false;

      const all = Array.from(document.querySelectorAll('input, select, textarea')).filter(el => !isButton(el as HTMLElement)) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
      let primaryName = '';
      let primaryInput: HTMLElement | null = null;

      // Finacle labels are often on the control's `display` attribute; use that first.
      for (const el of all) {
        const name = el.name || '';
        const id = (el as HTMLElement).id || '';
        const dispAttr = el.getAttribute('display') || '';
        const normName = normalize(name);
        const normId = normalize(id);
        const normDisp = normalize(dispAttr);
        for (const c of unique) {
          if (normDisp === c || (normDisp.includes(c) && normDisp.length < c.length + 30)) {
            primaryName = name; primaryInput = el as HTMLElement; break;
          }
          if (!primaryInput && (normName.includes(c) || normId.includes(c))) {
            primaryName = name; primaryInput = el as HTMLElement; break;
          }
        }
        if (primaryInput) break;
      }

      // Fallback: visible label text, then sibling/row controls.
      if (!primaryInput) {
        const labelEls = Array.from(document.querySelectorAll('label, td, th, div, span, p, legend, font, b, strong')) as HTMLElement[];
        for (const le of labelEls) {
          const t = normalize(le.innerText || le.textContent || '');
          for (const c of unique) {
            if (t === c || (t.includes(c) && t.length < c.length + 25)) {
              const row = le.closest('tr, td, div, li, fieldset, form') || le.parentElement;
              if (row) {
                const ctrls = Array.from(row.querySelectorAll('input, select, textarea')).filter(e => !isButton(e as HTMLElement) && (e as HTMLInputElement).name && !/^(btnone_|btntwo_|btn)/i.test((e as HTMLInputElement).name)) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
                for (const c of ctrls) {
                  if (isVisible(c as HTMLElement)) { primaryName = c.name; primaryInput = c; break; }
                }
              }
            }
          }
          if (primaryInput) break;
        }
      }

      if (!primaryInput || !primaryName) return false;
      const baseCore = stripPrefix(primaryName);
      if (!baseCore) return false;
      const baseNorm = normalize(baseCore);
      const baseLower = baseCore.toLowerCase();

      const related = all.filter(el => {
        const n = el.name || '';
        if (!n) return false;
        const stripped = stripPrefix(n).toLowerCase();
        return stripped === baseLower || normalize(stripped) === baseNorm || n.toLowerCase().includes(baseLower);
      });

      const yesNoMap: Record<string, string> = { Y: 'Y', YES: 'Y', N: 'N', NO: 'N', TRUE: 'Y', FALSE: 'N' };
      const codeVal = args.code;
      const displayVal = args.display || codeVal;
      let anySet = false;
      let visiblePrimary: HTMLElement | null = null;

      const matchSelect = (sel: HTMLSelectElement, search: string) => {
        const s = search.toUpperCase().replace(/\*+$/g, '').trim();
        if (!s) return false;
        const mapped = yesNoMap[s] || s;
        for (const o of Array.from(sel.options)) {
          const ot = o.text.trim().toUpperCase().replace(/\*+$/g, '');
          const ov = o.value.toUpperCase().replace(/\*+$/g, '');
          if (ot === s || ov === s || ot === mapped || ov === mapped || normalize(ot) === normalize(s) || normalize(ov) === normalize(s)) { sel.value = o.value; return true; }
        }
        for (const o of Array.from(sel.options)) {
          const ot = o.text.trim().toUpperCase().replace(/\*+$/g, '');
          const ov = o.value.toUpperCase().replace(/\*+$/g, '');
          if (ot.includes(s) || ov.includes(s) || ot.includes(mapped) || ov.includes(mapped) || normalize(ot).includes(normalize(s)) || normalize(ov).includes(normalize(s))) { sel.value = o.value; return true; }
        }
        return false;
      };

      for (const el of related) {
        const n = el.name || '';
        const tag = el.tagName;
        const type = tag === 'INPUT' ? (el as HTMLInputElement).type.toLowerCase() : '';
        const isCat = /^cat_/i.test(n);
        const isPi = /^pi_/i.test(n);

        if (tag === 'SELECT') {
          const sel = el as HTMLSelectElement;
          if (isVisible(sel) && !visiblePrimary) visiblePrimary = sel;
          if (matchSelect(sel, codeVal) || matchSelect(sel, displayVal)) {
            sel.disabled = false; sel.removeAttribute('readonly'); fire(sel, ['change', 'blur']); anySet = true;
          }
          continue;
        }

        if (type === 'checkbox' || type === 'radio') {
          const inp = el as HTMLInputElement;
          const desired = ['Y', 'YES', 'TRUE', '1'].includes(codeVal.toUpperCase());
          if (inp.checked !== desired) inp.checked = desired;
          inp.disabled = false; inp.removeAttribute('readonly'); fire(inp, ['change', 'blur']);
          if (!visiblePrimary) visiblePrimary = inp;
          anySet = true; continue;
        }

        const inp = el as HTMLInputElement | HTMLTextAreaElement;
        let targetVal = codeVal;
        if (isCat) targetVal = displayVal;
        if (isPi) targetVal = '1';

        if (inp.value === targetVal) { anySet = true; continue; }
        (inp as any).disabled = false; inp.removeAttribute('readonly'); inp.value = targetVal;
        const hidden = type === 'hidden' || !isVisible(inp as HTMLElement) || isPi;
        fire(inp, ['input', 'change']);
        if (!hidden && !visiblePrimary) visiblePrimary = inp;
        anySet = true;
      }

      if (visiblePrimary) visiblePrimary.dispatchEvent(new Event('blur', { bubbles: true }));
      return anySet;
    }, { label, code, display, fieldKey }).catch(() => false);
  }

  /**
   * Populate the Demographic General Details sub-tab using the workbook demographicData.
   * This uses direct select/input setters and does not open any LOV popup, so the flow
   * does not get stuck at the Nationality field and every listed field is filled.
   */
  private async fillDemographicGeneralDetails(frame: any, data: Record<string, any>): Promise<void> {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;

    const alreadyHandled = new Set([
      'nationality', 'nationalitydisplay', 'countryofbirth', 'countryofbirthdisplay',
      'availablechannels', 'totalnonfundbase', 'totalnonfundbasedisplay',
      'notaxrecalculationbeyonddate', 'taxdeductedatsourceexemptionsubmittedon', 'taxexemptionenddate'
    ]);

    const fieldsMeta: Record<string, { label?: string; type?: string; index?: number }> =
      (this.TD._meta?.fields?.demographicData) || {};

    const keys = Object.keys(data)
      .filter(k => !alreadyHandled.has(k.toLowerCase()))
      .sort((a, b) => (fieldsMeta[a]?.index ?? 9999) - (fieldsMeta[b]?.index ?? 9999));

    const page = this.workingPage;
    for (const key of keys) {
      const rawValue = data[key];
      if (rawValue === undefined || rawValue === null) continue;
      if (typeof rawValue === 'object') continue;
      const strValue = String(rawValue).trim();
      if (strValue === '' || strValue === '[object Object]') continue;
      const value = strValue.replace(/\*+$/g, '').trim();
      const meta = fieldsMeta[key] || {};
      const label = meta.label || key;

      if (key.toLowerCase().includes('channels') || meta.type === 'multiselect') {
        await this.setDualListByLabel(frame, label, value).catch(() => {});
        continue;
      }

      // Decide the best setter from the metadata and the field label.
      const lcLabel = label.toLowerCase();
      const lcKey = key.toLowerCase();
      let typeHint: 'select' | 'text' | 'lov' = 'text';
      if (meta.type === 'select' || meta.type === 'checkbox' || meta.type === 'indicator' || meta.type === 'boolean') {
        typeHint = 'select';
      } else if (meta.type === 'lov' || /\b(code|table)\b/i.test(label) || /relative/i.test(label) || lcKey.endsWith('code')) {
        typeHint = 'lov';
      } else if (meta.type === 'number' || meta.type === 'date' || /\b(amount|fund|limit|worth|deposit|income|expense|balance|score|pcnt|percentage)\b/i.test(lcLabel)) {
        typeHint = 'text';
      } else if (/\b(preferred|indicator|country type|status|channel|month|class)\b/i.test(lcLabel) && !/\b(date|since|from|till)\b/i.test(lcLabel)) {
        typeHint = 'select';
      }

      const candidates = [frame, this.getDemoFrame(), this.accountFrame, ...page.frames()].filter((f, i, a) => f && a.indexOf(f) === i);
      let ok = false;
      for (const f of candidates) {
        if (typeHint === 'lov') {
          ok = await this.setSelectOrLovByLabel(f, label, value, undefined, 'lov').catch(() => false);
        } else {
          const preferred: 'select' | 'text' = typeHint === 'select' ? 'select' : 'text';
          ok = await this.setGenericFieldByLabel(f, label, value, preferred).catch(() => false);
          if (!ok && preferred === 'select') {
            ok = await this.setSelectOrLovByLabel(f, label, value, undefined, 'select').catch(() => false);
          }
        }
        if (ok) break;
      }

      if (!ok) {
        console.log(`  ⚠ Demographic General Details field not set: ${label} = ${value}`);
      }
    }
  }

  // ==================== FILL PSYCHOGRAPHIC DETAILS SUB-TABS ====================
  async fillPsychographicDetails(): Promise<void> {
    const page = this.workingPage;
    const TD = this.TD;

    const psychSections = [
      'individualProfileOrPreferenceData',
      'segmentationData',
      'relationshipData',
      'assetData',
      'productPreferenceData',
      'creditBureauPreferenceData',
      'transactionPlanData'
    ];
    const hasData = (d: any): boolean => {
      if (!d) return false;
      if (Array.isArray(d)) return d.some((r: any) => r && Object.values(r).some(v => v !== undefined && v !== null && String(v).trim() !== ''));
      return typeof d === 'object' && Object.values(d).some(v => v !== undefined && v !== null && String(v).trim() !== '');
    };
    const preferredLocaleValue = String(TD.customerData?.preferredLocale || '').trim();
    if (!preferredLocaleValue && !psychSections.some(s => hasData((TD as any)[s]))) {
      console.log('\n========== PSYCHOGRAPHIC DETAILS - skipped (no workbook data) ==========');
      return;
    }

    console.log('\n========== PSYCHOGRAPHIC DETAILS ==========');
    await this.closeUnexpectedPopups(page);

    // Open the parent Psychographic Details tab once.
    await this.navigateToSectionTab(['Psychographic Details', 'Psychographic', 'Customer Relationship']).catch(() => null);
    await this.reacquireAccountFrame('Psychographic Details').catch(() => {});

    // Each sub-tab is filled only when its corresponding CRM sheet data has values.
    await this.fillAdditionalSections([
      { name: 'individualProfileOrPreferenceData', tabLabels: ['Individual Profile or Preference Details', 'Individual Profile', 'Preference Details'], skipSave: true },
      { name: 'segmentationData', tabLabels: ['Segmentation'], skipSave: true },
      { name: 'relationshipData', tabLabels: ['Relationship Details', 'Relationship'], isArray: true, addLabel: 'Add Relationship', saveLabel: 'Save', skipSave: true },
      { name: 'assetData', tabLabels: ['Asset', 'Asset Details', 'Lifestyle Details', 'Lifestyle'], isArray: true, addLabel: 'Add Lifestyle Details', saveLabel: 'Save', skipSave: true },
      { name: 'productPreferenceData', tabLabels: ['Product Preferences', 'Product Preference'], isArray: true, addLabel: 'Add Product Preferences', saveLabel: 'Save', skipSave: true },
      { name: 'creditBureauPreferenceData', tabLabels: ['Credit Bureau Preferences', 'Credit Bureau'], isArray: true, addLabel: 'Add Credit Bureau Preferences', saveLabel: 'Save', skipSave: true },
      { name: 'transactionPlanData', tabLabels: ['Transaction Plan', 'Transaction'], isArray: true, addLabel: 'Add Transaction', saveLabel: 'Save', skipSave: true }
    ], TD, TD._meta);
  }

  /**
   * Post-process a section after metadata-driven filling to ensure every workbook-driven
   * LOV code/display pair is resolved, persisted, and re-applied without opening a popup.
   */
  private async postProcessSection(targetFrame: any, sectionName: string, _endToEnd: any): Promise<void> {
    if (!targetFrame || !sectionName) return;
    const section = (this.TD as any)[sectionName];
    if (!section || Array.isArray(section)) return;

    const lovBaseKeys = this.getRetailLovBaseKeys(sectionName);
    if (!lovBaseKeys.length) return;

    for (const baseKey of lovBaseKeys) {
      await this.resolveRetailLovPair(targetFrame, sectionName, baseKey, { skipPopup: false }).catch(() => {});
    }
  }

  // ==================== PRE-SUBMIT VERIFICATION ====================
  async preSubmitVerification(): Promise<void> {
    console.log('\n=== Pre-Submit: Verify mandatory fields ===');
    await this.reacquireWorkingPage();
    await this.captureEvidence('Retail Pre-Submit - before');
    const page = this.workingPage;
    const TD = this.TD;

    // General Details
    try {
      for (const f of page.frames()) { const tab = f.getByText('General Details', { exact: false }).first(); if (await tab.isVisible({ timeout: 3000 }).catch(() => false)) { await tab.click(); break; } }
      await page.waitForTimeout(this.timeouts.short3);
      for (const f of page.frames()) {
        const result = await f.evaluate((args: { natCode: string; natDisp: string; marField: string; natValue: string; natDisplay: string; resValue: string; resDisplay: string; marital: string }) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const res = { foundAny: false, fixes: [] as string[] };
          const nc = document.querySelector(`input[name="${args.natCode}"]`) as HTMLInputElement;
          if (nc) { res.foundAny = true; if (!nc.value && args.natValue) { nc.value = args.natValue; fire(nc); const nd = document.querySelector(`input[name="${args.natDisp}"]`) as HTMLInputElement; if (nd) { nd.value = args.natDisplay; fire(nd); } res.fixes.push('Nationality'); } }
          if (args.marField && args.marital) { const ms = document.querySelector(`select[name="${args.marField}"]`) as HTMLSelectElement; if (ms) { res.foundAny = true; if (!ms.value || ms.selectedIndex <= 0) { const match = args.marital.toLowerCase(); for (const o of Array.from(ms.options)) { if (o.text.trim().toLowerCase().includes(match) && !o.text.trim().toLowerCase().includes('un')) { ms.value = o.value; fire(ms); res.fixes.push('Marital'); break; } } } } }
          document.querySelectorAll('input').forEach(el => { const inp = el as HTMLInputElement; if (inp.name.includes('Residence_Country') && !inp.name.startsWith('Cat_') && !inp.name.startsWith('btn') && !inp.name.startsWith('pi_')) { res.foundAny = true; if (!inp.value && args.resValue) { inp.value = args.resValue; fire(inp); const d = document.querySelector(`input[name="Cat_${inp.name}"]`) as HTMLInputElement; if (d) { d.value = args.resDisplay; fire(d); } res.fixes.push('Residence'); } } });
          return res;
        }, { natCode: this.nationalityCode, natDisp: this.nationalityDisplay, marField: this.maritalStatusField, natValue: this.TD.demographicData.nationality, natDisplay: this.TD.demographicData.nationalityDisplay, resValue: this.TD.demographicData.countryOfBirth, resDisplay: this.TD.demographicData.countryOfBirthDisplay, marital: this.TD.demographicData.maritalStatus }).catch(() => ({ foundAny: false, fixes: [] }));
        if (result.foundAny) { if (result.fixes.length > 0) console.log(`  \u2713 Re-filled: ${result.fixes.join(', ')}`); break; }
      }
    } catch (e) { console.log(`  \u26a0 General Details re-fill error`); }

    // Title
    try {
      const titleFrame = this.accountFrame || this.mainAccountFrame || page.frame({ name: 'formDispFrame' });
      if (titleFrame) await this.resolveRetailLovPair(titleFrame, 'customerData', 'title', { skipPopup: true }).catch(() => {});
    } catch (_) {}

    // Employment
    try {
      for (const f of page.frames()) { const tab = f.getByText('Employment Details', { exact: false }).first(); if (await tab.isVisible({ timeout: 3000 }).catch(() => false)) { await tab.click(); break; } }
      await page.waitForTimeout(this.timeouts.short3);
      if (this.empTypeField) {
        const empType = this.TD.employmentData.employmentType || 'SALARIED';
        for (const f of page.frames()) {
          const fixed = await f.evaluate((args: { selName: string; match: string }) => { const sel = document.querySelector(`select[name="${args.selName}"]`) as HTMLSelectElement; if (!sel) return null; if (sel.value && sel.selectedIndex > 0) return false; const m = args.match.toUpperCase(); for (const o of Array.from(sel.options)) { if (o.text.trim().toUpperCase().includes(m) && !o.text.trim().toUpperCase().includes('SELF')) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; } } return false; }, { selName: this.empTypeField, match: empType }).catch(() => null);
          if (fixed === true) { console.log('  \u2713 Re-filled Employee Type = ' + empType); break; }
          if (fixed === false) break;
        }
      }
      // Label-based fallback for Employment Details
      if (this.TD.employmentData?.employmentType) {
        await this.setSelectOrLovByLabel(page, 'Employement Type(Employment Details)', this.TD.employmentData.employmentType, undefined, 'select').catch(() => {});
        await this.setSelectOrLovByLabel(page, 'Employment Type(Employment Details)', this.TD.employmentData.employmentType, undefined, 'select').catch(() => {});
      }
      if (this.TD.employmentData?.bankRelationType) {
        await this.setSelectOrLovByLabel(page, 'Bank Relation Type', this.TD.employmentData.bankRelationType, undefined, 'select').catch(() => {});
      }
    } catch (_) {}

    // Income/Expense
    try {
      for (const f of page.frames()) { const tab = f.getByText('Income and Expense', { exact: false }).first(); if (await tab.isVisible({ timeout: 3000 }).catch(() => false)) { await tab.click(); break; } }
      await page.waitForTimeout(this.timeouts.short3);
      // Label-based re-apply for Income/Expense fields
      if (this.TD.incomeExpenseData?.employmentType) {
        await this.setSelectOrLovByLabel(page, 'Employment Type( Income and Expense Details)', this.TD.incomeExpenseData.employmentType, undefined, 'select').catch(() => {});
        await this.setSelectOrLovByLabel(page, 'Employment Type(Income and Expense Details)', this.TD.incomeExpenseData.employmentType, undefined, 'select').catch(() => {});
      }
      if (this.TD.incomeExpenseData?.incomeType) {
        await this.setSelectOrLovByLabel(page, 'Income Type', this.TD.incomeExpenseData.incomeType, undefined, 'select').catch(() => {});
        await this.setSelectOrLovByLabel(page, 'Nature of Income', this.TD.incomeExpenseData.incomeType, undefined, 'select').catch(() => {});
      }
      for (const f of page.frames()) {
        const incomeType = this.TD.incomeExpenseData.incomeType || 'SALARIED';
        const grossIncome = this.TD.incomeExpenseData.grossIncome || '';
        const expense = this.TD.incomeExpenseData.annualOperatingExpense || '';
        const ccy = this.TD.incomeExpenseData.currency || 'USD';
        const result = await f.evaluate((args: any) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const r = { foundAny: false, fixes: [] as string[] };
          if (args.incTypeField && args.incomeType) { const sel = document.querySelector(`select[name="${args.incTypeField}"]`) as HTMLSelectElement; if (sel) { r.foundAny = true; if (!sel.value || sel.selectedIndex <= 0) { const m = args.incomeType.toUpperCase(); for (const o of Array.from(sel.options)) { if (o.text.trim().toUpperCase().includes(m) && !o.text.trim().toUpperCase().includes('SELF')) { sel.value = o.value; fire(sel); r.fixes.push('IncType'); break; } } } } }
          if (args.grossField && args.grossIncome) { const el = document.querySelector(`input[name="${args.grossField}"]`) as HTMLInputElement; if (el) { r.foundAny = true; if (!el.value || el.value === '0') { el.removeAttribute('readonly'); el.value = args.grossIncome; fire(el); r.fixes.push('Gross'); } } }
          if (args.ccyField && args.ccy) { const sel = document.querySelector(`select[name="${args.ccyField}"]`) as HTMLSelectElement; if (sel) { r.foundAny = true; if (!sel.value || sel.selectedIndex <= 0) { const m = args.ccy.toUpperCase(); for (const o of Array.from(sel.options)) { if (o.text.trim().toUpperCase().includes(m)) { sel.value = o.value; fire(sel); r.fixes.push('CCY'); break; } } } } }
          if (args.expField && args.expense) { const el = document.querySelector(`input[name="${args.expField}"]`) as HTMLInputElement; if (el) { r.foundAny = true; if (!el.value) { el.removeAttribute('readonly'); el.value = args.expense; fire(el); r.fixes.push('Expense'); } } }
          return r;
        }, { incTypeField: this.incomeTypeField, grossField: this.grossIncomeField, ccyField: this.demoCurrencyField, expField: this.monthlyExpenseField, incomeType, grossIncome, ccy, expense }).catch(() => ({ foundAny: false, fixes: [] }));
        if (result.foundAny) { if (result.fixes.length > 0) console.log(`  \u2713 Re-filled Income/Expense: ${result.fixes.join(', ')}`); break; }
      }
    } catch (_) {}

    // General tab mandatory fields
    try {
      const langInputs = {
        nativeLanguage: String(TD.customerData.nativeLanguage || '').trim(),
        preferredLanguage: String(TD.customerData.preferredLanguage || TD.customerData.nativeLanguage || '').trim(),
        preferredLocale: String(TD.customerData.preferredLocale || '').trim(),
        defaultChannel: String(TD.customerData.defaultChannelForAlerts || 'BRANCH').trim().toUpperCase(),
        minorInd: String(TD.customerData.minorIndicator || 'N').trim().toUpperCase(),
        ebankInd: String(TD.customerData.enableEBanking || 'N').trim().toUpperCase()
      };
      for (const f of page.frames()) {
        const result = await f.evaluate((args) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const res = { foundAny: false, fixes: [] as string[] };
          const nativeLang = String(args.nativeLanguage || '').toUpperCase() || 'ENGLISH';
          const nl = document.querySelector('select[name="AccountModBO.NativeLangCode"]') as HTMLSelectElement;
          if (nl) { res.foundAny = true; if (!nl.value || nl.selectedIndex <= 0) { for (const o of Array.from(nl.options)) { if (o.text.trim().toUpperCase() === nativeLang) { nl.value = o.value; fire(nl); res.fixes.push('NativeLang'); break; } } } }
          const custLang = String(args.preferredLanguage || args.nativeLanguage || '').toUpperCase() || 'ENGLISH';
          const cl = document.querySelector('input[name="Cat_AccountModBO.Cust_Language"]') as HTMLInputElement;
          if (cl) { res.foundAny = true; if (!cl.value) { cl.value = custLang; fire(cl); const clc = document.querySelector('input[name="AccountModBO.Cust_Language"]') as HTMLInputElement; if (clc) { clc.value = custLang; fire(clc); } res.fixes.push('CustLang'); } }
          const preferredLocale = String(args.preferredLocale || '').trim();
          if (preferredLocale) {
            const isStale = (v: string) => !v || ['Y', 'Y^'].includes(v.trim().toUpperCase());
            const pl = document.querySelector('input[name="Cat_PsychographicBO.Preferred_Locale"]') as HTMLInputElement;
            if (pl && isStale(pl.value)) { res.foundAny = true; pl.removeAttribute('readonly'); pl.value = preferredLocale; fire(pl); res.fixes.push('LocaleDisplay'); }
            const plc = document.querySelector('input[name="PsychographicBO.Preferred_Locale"]') as HTMLInputElement;
            if (plc && isStale(plc.value)) { res.foundAny = true; plc.value = preferredLocale; fire(plc); res.fixes.push('LocaleCode'); }
            const pls = document.querySelector('select[name="PsychographicBO.Preferred_Locale"]') as HTMLSelectElement;
            if (pls) { res.foundAny = true; const v = preferredLocale.toUpperCase(); let matched = false; for (const o of Array.from(pls.options)) { if (o.value.toUpperCase() === v || o.text.trim().toUpperCase() === v) { pls.value = o.value; fire(pls); matched = true; break; } } if (matched) res.fixes.push('LocaleSelect'); }
          }
          const cm = document.querySelector('select[name="AccountModBO.CustomerMinor"]') as HTMLSelectElement;
          if (cm) { res.foundAny = true; if (!cm.value || cm.selectedIndex <= 0) { for (const o of Array.from(cm.options)) { if (o.value === args.minorInd || o.text.trim().toUpperCase() === args.minorInd) { cm.value = o.value; fire(cm); res.fixes.push('Minor'); break; } } } }
          const eb = document.querySelector('select[name="AccountModBO.IsEbankingEnabled"]') as HTMLSelectElement;
          if (eb) { res.foundAny = true; if (!eb.value || eb.selectedIndex <= 0) { for (const o of Array.from(eb.options)) { if (o.value === args.ebankInd || o.text.trim().toUpperCase() === args.ebankInd) { eb.value = o.value; fire(eb); res.fixes.push('Ebank'); break; } } } }
          const dc = document.querySelector('select[name="AccountBO.DefaultChannel_Alert"]') as HTMLSelectElement;
          if (dc) { res.foundAny = true; if (!dc.value || dc.selectedIndex <= 0) { for (const o of Array.from(dc.options)) { if (o.text.trim().toUpperCase().includes(args.defaultChannel) || o.value === args.defaultChannel) { dc.value = o.value; fire(dc); res.fixes.push('Channel'); break; } } } }
          return res;
        }, langInputs).catch(() => ({ foundAny: false, fixes: [] }));
        if (result.foundAny) { if (result.fixes.length > 0) console.log(`  \u2713 Re-filled General: ${result.fixes.join(', ')}`); break; }
      }
    } catch (_) {}

    // Re-apply Basic Info values to protect against data loss from earlier tab reloads.
    await this.ensureBasicInfoValues().catch(() => {});

    // Relationship Opening Date — set any matching hidden field to a past date
    try {
      const relDate = this.TD.contactData.startDate;
      for (const f of page.frames()) {
        const result = await f.evaluate((v: string) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const fixes: string[] = [];
          const elements = Array.from(document.querySelectorAll('input, select')) as (HTMLInputElement | HTMLSelectElement)[];
          for (const el of elements) {
            const n = (el.name || '').toLowerCase();
            if (!n.startsWith('cat_') && !n.startsWith('btn') && !n.startsWith('pi_') &&
                (n.includes('relationship') || n.includes('reltn') || n.includes('rship')) &&
                (n.includes('open') || n.includes('start')) &&
                !n.includes('type') && !n.includes('class') && !n.includes('createdby')) {
              if (el.tagName === 'SELECT') {
                const sel = el as HTMLSelectElement;
                if (!sel.value || sel.value.toUpperCase() === 'Y' || sel.value.toUpperCase() === 'N') continue;
                for (const o of Array.from(sel.options)) { if (o.text.trim() === v) { sel.value = o.value; fire(sel); fixes.push(sel.name); break; } }
              } else {
                el.removeAttribute('readonly');
                el.value = v;
                fire(el);
                fixes.push(el.name);
              }
            }
          }
          return { found: fixes.length > 0, fields: fixes };
        }, relDate).catch(() => ({ found: false, fields: [] }));
        if (result.found) { console.log(`  \u2713 Relationship date set on: ${(result.fields as string[]).join(', ')}`); break; }
      }
    } catch (_) {}

    // Final guard: ensure Title and Sub-segment code/display pairs are populated
    await this.setTitleAndSubSegment();

    // Tax Certification Details and the remaining mandatory selects live on the
    // General Details tab. Make sure it is active before filling them.
    await this.focusGeneralTab();

    // Tax Certification Details (General tab) — fill last so the earlier tabs flow
    // Basic Info -> Contact -> ID Document -> Currency -> Demographic before verification.
    await this.fillTaxCertificationSection(this.TD.taxCertificationData).catch(() => {});
    await this.closeUnexpectedPopups(page);
    await this.focusGeneralTab();
    await page.waitForTimeout(this.timeouts.short3);

    console.log('\u2713 Pre-submit verification complete');
    await this.captureEvidence('Retail Pre-Submit - after');
  }

  // ==================== WORKING PAGE REACQUIRE ====================
  private async reacquireWorkingPage(): Promise<void> {
    const isCifFrame = (u: string) =>
      u.toLowerCase().includes('com.infy.cis.ui.cif.') ||
      u.toLowerCase().includes('/cif/') ||
      u.includes('AccountMod_det') || u.includes('RetailTF_det') || u.includes('MainAccountDetForm') ||
      u.includes('DemographicMod_det') || u.includes('PsychographicMod_det') ||
      u.includes('MainDemographicDetForm') || u.includes('MainPsychographicDetForm');

    if (this.workingPage && !this.workingPage.isClosed()) {
      for (const f of this.workingPage.frames()) {
        try { if (isCifFrame(f.url())) return; } catch (_) {}
      }
    }
    for (const p of this.page.context().pages()) {
      if (p.isClosed()) continue;
      for (const f of p.frames()) {
        try {
          if (isCifFrame(f.url())) {
            this.workingPage = p;
            console.log(`  Reacquired workingPage: ${p.url().split('/').pop()?.substring(0, 80)}`);
            return;
          }
        } catch (_) {}
      }
    }
    console.log('  Could not reacquire workingPage; falling back to main page');
    if (!this.workingPage || this.workingPage.isClosed()) this.workingPage = this.page;
  }

  // ==================== PRE-SUBMIT FIXES ====================
  private async preSubmitFixes(): Promise<void> {
    const page = this.workingPage;
    const TD = this.TD;

    // 1. Re-set all preferred contact selections after popup closure
    const phoneType = (TD.contactData.phones?.[0] || TD.contactData).phoneType || '';
    const emailType = (TD.contactData.emails?.[0] || TD.contactData).emailType || '';
    const preferredContact = phoneType || (TD.contactData as any).preferredContactNoType || '';
    const preferredEmail = emailType || (TD.contactData as any).preferredEmailIdType || '';
    const preferredMobile = phoneType || (TD.contactData as any).preferredMobileTypeForAlerts || '';

    for (const f of page.frames()) {
      // Preferred Contact No. Type
      try {
        const selNames = ['AccountBO.PhoneEmail.PhoneEmailType', 'AccountBO.PhoneEmail.PhoneEmailType1', 'AccountBO.PreferredContactNoType'];
        for (const name of selNames) {
          const sel = f.locator(`select[name="${name}"]`).first();
          if (await sel.isVisible({ timeout: 2000 }).catch(() => false)) {
            const opts = await sel.locator('option').allTextContents().catch(() => [] as string[]);
            const match = opts.find((o: string) => preferredContact && o.trim().toUpperCase() === preferredContact.toUpperCase()) ||
                          opts.find((o: string) => preferredContact && o.trim().toUpperCase().includes(preferredContact.toUpperCase())) ||
                          opts.find((o: string) => o.includes('WORK')) ||
                          opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
            if (match) { await sel.selectOption({ label: match }); console.log(`\u2713 Pre-submit Preferred Contact No. Type: ${match}`); }
          }
        }
      } catch (_) {}

      // Preferred E-Mail ID Type
      try {
        const selNames = ['AccountBO.PhoneEmail.PhoneEmailType1', 'AccountBO.PhoneEmail.PhoneEmailType', 'AccountBO.PreferredEmailIdType'];
        for (const name of selNames) {
          const sel = f.locator(`select[name="${name}"]`).first();
          if (await sel.isVisible({ timeout: 2000 }).catch(() => false)) {
            const opts = await sel.locator('option').allTextContents().catch(() => [] as string[]);
            const match = opts.find((o: string) => preferredEmail && o.trim().toUpperCase() === preferredEmail.toUpperCase()) ||
                          opts.find((o: string) => preferredEmail && o.trim().toUpperCase().includes(preferredEmail.toUpperCase())) ||
                          opts.find((o: string) => o.includes('COMMUNICATION')) ||
                          opts.find((o: string) => o.includes('WORK')) ||
                          opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
            if (match) { await sel.selectOption({ label: match }); console.log(`\u2713 Pre-submit Preferred E-Mail ID Type: ${match}`); }
          }
        }
      } catch (_) {}

      // Preferred Mobile Alert Type
      try {
        const sel = f.locator('select[name="AccountBO.Preferred_Mobile_Alert_Type"]').first();
        if (await sel.isVisible({ timeout: 2000 }).catch(() => false)) {
          const opts = await sel.locator('option').allTextContents().catch(() => [] as string[]);
          const match = opts.find((o: string) => preferredMobile && o.trim().toUpperCase() === preferredMobile.toUpperCase()) ||
                        opts.find((o: string) => o.includes('WORK')) ||
                        opts.find((o: string) => o !== '--Select--' && o.trim() !== '');
          if (match) { await sel.selectOption({ label: match }); console.log(`\u2713 Pre-submit Preferred Mobile Alert Type: ${match}`); }
        }
      } catch (_) {}
    }

    // 2. Mark preferred records in parent grids (phone, email, identification)
    const markGridRow = async (searchText: string, label: string) => {
      if (!searchText) return false;
      const target = searchText.toUpperCase();
      for (const f of page.frames()) {
        const marked = await f.evaluate((t: string) => {
          const target = t.toUpperCase();
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          for (const row of Array.from(document.querySelectorAll('table tr'))) {
            if ((row.textContent || '').toUpperCase().includes(target)) {
              const cells = Array.from(row.querySelectorAll('td'));
              if (cells.length === 0) continue;
              // Set hidden preferred flag(s) if present in this row.
              for (const inp of row.querySelectorAll('input[type="hidden"][name*="IsPreferred" i], input[type="hidden"][name*="Preferred" i]')) {
                const hidden = inp as HTMLInputElement;
                if (hidden.value.toUpperCase() !== 'Y') { hidden.value = 'Y'; fire(hidden); }
              }
              const lastCell = cells[cells.length - 1];
              const link = lastCell.querySelector('a');
              if (link) { (link as HTMLElement).click(); return true; }
              for (const inp of row.querySelectorAll('input[type="radio"], input[type="checkbox"]')) {
                const radio = inp as HTMLInputElement;
                if (radio.offsetWidth > 0 && radio.offsetHeight > 0) { radio.click(); radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); return true; }
              }
              (lastCell as HTMLElement).click();
              return true;
            }
          }
          return false;
        }, searchText).catch(() => false);
        if (marked) { console.log(`\u2713 Pre-submit marked ${label} grid row for ${searchText}`); return true; }
      }
      return false;
    };

    const phoneNumber = (TD.contactData.phones?.[0] || TD.contactData).phoneNumber || '';
    if (phoneNumber) await markGridRow(String(phoneNumber), 'phone');
    const emailAddress = (TD.contactData.emails?.[0] || TD.contactData).email || '';
    if (emailAddress) await markGridRow(String(emailAddress).toUpperCase(), 'email');

    // Mark the preferred identification row from both documents and validDocData.
    const docsArr = Array.isArray(TD.documents) ? TD.documents : (TD.documents ? [TD.documents] : []);
    const allDocs = [...docsArr];
    if (TD.validDocData?.documentCode && !allDocs.some(d => d.documentCode === TD.validDocData.documentCode && d.uniqueId === TD.validDocData.uniqueId)) {
      allDocs.push(TD.validDocData);
    }
    const isPassport = (d: any) =>
      String(d.documentCode || '').toUpperCase().includes('PAS') ||
      String(d.documentType || '').toUpperCase().includes('PASSPORT') ||
      String(d.documentType || '').toUpperCase() === 'IDCUS';
    const isOtherDoc = (d: any) => String(d.documentCode || '').toUpperCase() === 'OTDOC' || String(d.documentType || '').toUpperCase() === 'OTHER';
    const preferredDoc = allDocs.find((d: any) => String(d.isPreferred).toUpperCase() === 'Y' && !isOtherDoc(d)) ||
                         allDocs.find(isPassport) ||
                         allDocs.find((d: any) => String(d.isPreferred).toUpperCase() === 'Y' && !isOtherDoc(d)) ||
                         allDocs.find((d: any) => !isOtherDoc(d)) ||
                         allDocs[0] ||
                         TD.validDocData ||
                         {};
    const docUniqueId = preferredDoc.uniqueId || '';
    const docCode = preferredDoc.documentCode || '';
    if (docUniqueId) await markGridRow(String(docUniqueId), 'identification');
    else if (docCode) await markGridRow(String(docCode), 'identification');

    // 3. Ensure Basel Profiling / Foreign A/c. Tax Reporting are set to workbook value (default N)
    const baselValue = String(TD.customerData?.baselProfilingRequired || TD.riskBaselData?.baselProfilingRequired || 'N').toUpperCase();
    const foreignTaxValue = String(TD.taxCertificationData?.foreignAcTaxReportingRequired || TD.demographicData?.foreignACTaxReportingRequired || TD.demographicData?.foreignAcTaxReportingRequired || 'N').toUpperCase();

    for (const f of page.frames()) {
      const fixed = await f.evaluate((args: { basel: string; foreign: string }) => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        const findLabel = (el: HTMLElement): string => {
          let node = el.parentElement;
          for (let i = 0; i < 5 && node; i++) { const text = (node.textContent || '').trim(); if (text.length > 0) return text; node = node.parentElement; }
          return '';
        };
        const setNo = (sel: HTMLSelectElement, val: string) => {
          const v = val.toUpperCase();
          for (const o of Array.from(sel.options)) {
            if (o.value.toUpperCase() === v || o.text.trim().toUpperCase() === v || (v === 'N' && (o.value.toUpperCase() === 'NO' || o.text.trim().toUpperCase().startsWith('NO')))) {
              sel.value = o.value; fire(sel); return true;
            }
          }
          return false;
        };
        const results: string[] = [];
        for (const sel of Array.from(document.querySelectorAll('select'))) {
          const r = sel.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const name = (sel.name || '').toLowerCase();
          const label = findLabel(sel).toLowerCase();
          const combined = name + ' ' + label;
          if (combined.includes('basel') && combined.includes('profil')) {
            if (setNo(sel, args.basel)) results.push('BaselProfiling');
          }
          if ((label.includes('foreign') && label.includes('tax')) || name.includes('foreign') || name.includes('taxreporting') || name.includes('fatca')) {
            if (setNo(sel, args.foreign)) results.push('ForeignTaxReporting');
          }
        }
        return results;
      }, { basel: baselValue, foreign: foreignTaxValue }).catch(() => [] as string[]);
      if (fixed && fixed.length) console.log(`\u2713 Pre-submit fixed: ${fixed.join(', ')}`);
    }

    await this.syncSelectHiddenFields();
    await this.forceMandatoryFieldValues();
    await page.waitForTimeout(this.timeouts.short);
  }

  // ==================== FORCE MANDATORY FIELD VALUES ====================
  private async forceMandatoryFieldValues(): Promise<void> {
    const page = this.workingPage;
    const TD = this.TD;

    const phoneType = (TD.contactData.phones?.[0] || TD.contactData).phoneType || 'COMMUNICATION PHONE 1';
    const emailType = (TD.contactData.emails?.[0] || TD.contactData).emailType || 'COMMUNICATION';
    const baselValue = String(TD.customerData?.baselProfilingRequired || TD.riskBaselData?.baselProfilingRequired || 'N').toUpperCase();
    const foreignTaxValue = String(TD.taxCertificationData?.foreignAcTaxReportingRequired || TD.demographicData?.foreignACTaxReportingRequired || TD.demographicData?.foreignAcTaxReportingRequired || 'N').toUpperCase();

    for (const f of page.frames()) {
      try {
        const fixed = await f.evaluate((args: { phoneType: string; emailType: string; basel: string; foreign: string }) => {
          const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
          const matchOpt = (sel: HTMLSelectElement, val: string) => {
            const v = val.toUpperCase();
            for (const o of Array.from(sel.options)) {
              const ot = o.text.trim().toUpperCase();
              const ov = o.value.trim().toUpperCase();
              if (ot === v || ov === v || ot.includes(v) || ov.includes(v)) return o.value;
            }
            for (const o of Array.from(sel.options)) {
              const t = o.text.trim();
              if (t && t !== '--Select--' && t !== '--SELECT--') return o.value;
            }
            return '';
          };
          const trySet = (names: string[], labelKeywords: string[], val: string) => {
            if (!val) return false;
            let set = false;
            for (const sel of Array.from(document.querySelectorAll('select'))) {
              const n = (sel.name || '').toUpperCase();
              let label = '';
              let node = sel.parentElement;
              for (let i = 0; i < 6 && node; i++) { label = (node.textContent || '').trim(); if (label.length > 0) break; node = node.parentElement; }
              const lu = label.toUpperCase();
              const matchName = names.some(x => n.includes(x));
              const matchLabel = labelKeywords.some(k => lu.includes(k));
              if (matchName || matchLabel) {
                const optVal = matchOpt(sel, val);
                if (optVal && sel.value !== optVal) { sel.value = optVal; fire(sel); set = true; }
              }
            }
            return set;
          };

          const results: string[] = [];
          if (trySet(['PREFERREDCONTACTNOTYPE', 'PHONEEMAIL.PHONEEMAILTYPE'], ['PREFERRED CONTACT', 'PHONE'], args.phoneType)) results.push('PreferredContact');
          if (trySet(['PREFERREDEMAILIDTYPE', 'PHONEEMAIL.PHONEEMAILTYPE1'], ['PREFERRED EMAIL', 'EMAIL ID'], args.emailType)) results.push('PreferredEmail');
          if (trySet(['PREFERRED_MOBILE_ALERT_TYPE'], ['PREFERRED MOBILE', 'MOBILE ALERT'], args.phoneType)) results.push('PreferredMobile');
          if (trySet(['BASELPROFILING'], ['BASEL', 'PROFILING'], args.basel)) results.push('BaselProfiling');
          if (trySet(['FOREIGN', 'TAXREPORTING', 'FATCA'], ['FOREIGN A/C. TAX REPORTING', 'FOREIGN TAX', 'TAX REPORTING'], args.foreign)) results.push('ForeignTaxReporting');
          return results;
        }, { phoneType, emailType, basel: baselValue, foreign: foreignTaxValue });
        if (fixed.length) console.log(`  ✓ Force-set fields: ${fixed.join(', ')}`);
      } catch (_) {}
    }

    // Mark grids and set hidden preferred flags
    const phoneNumber = (TD.contactData.phones?.[0] || TD.contactData).phoneNumber || '';
    const emailAddress = (TD.contactData.emails?.[0] || TD.contactData).email || '';

    const docsArr2 = Array.isArray(TD.documents) ? TD.documents : (TD.documents ? [TD.documents] : []);
    const allDocs2 = [...docsArr2];
    if (TD.validDocData?.documentCode && !allDocs2.some(d => d.documentCode === TD.validDocData.documentCode && d.uniqueId === TD.validDocData.uniqueId)) {
      allDocs2.push(TD.validDocData);
    }
    const isPassport2 = (d: any) =>
      String(d.documentCode || '').toUpperCase().includes('PAS') ||
      String(d.documentType || '').toUpperCase().includes('PASSPORT') ||
      String(d.documentType || '').toUpperCase() === 'IDCUS';
    const isOtherDoc2 = (d: any) => String(d.documentCode || '').toUpperCase() === 'OTDOC' || String(d.documentType || '').toUpperCase() === 'OTHER';
    const preferredDoc2 = allDocs2.find((d: any) => String(d.isPreferred).toUpperCase() === 'Y' && !isOtherDoc2(d)) ||
                          allDocs2.find(isPassport2) ||
                          allDocs2.find((d: any) => !isOtherDoc2(d)) ||
                          allDocs2[0] ||
                          TD.validDocData ||
                          {};
    const docUniqueId = preferredDoc2.uniqueId || '';
    const docCode = preferredDoc2.documentCode || '';

    for (const f of page.frames()) {
      try {
        const marked = await f.evaluate((args: { phone: string; email: string; docId: string; docCode: string }) => {
          const fire = (el: HTMLElement) => {  if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; }el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('click', { bubbles: true })); };
          const markRows = (labels: string[]) => {
            for (const table of Array.from(document.querySelectorAll('table'))) {
              for (const row of Array.from(table.querySelectorAll('tr'))) {
                const text = (row.textContent || '').toUpperCase();
                for (const t of labels) {
                  if (t && text.includes(t)) {
                    // Set any hidden preferred flag in this row first.
                    for (const hidden of row.querySelectorAll('input[type="hidden"][name*="IsPreferred" i], input[type="hidden"][name*="Preferred" i]')) {
                      const h = hidden as HTMLInputElement;
                      if (h.value.toUpperCase() !== 'Y') { h.value = 'Y'; fire(h); }
                    }
                    const link = row.querySelector('a');
                    if (link) { (link as HTMLElement).click(); return t; }
                    const radio = row.querySelector('input[type="radio"], input[type="checkbox"]') as HTMLInputElement;
                    if (radio) { radio.click(); radio.checked = true; fire(radio); return t; }
                    const cell = row.querySelector('td:last-child') as HTMLElement;
                    if (cell) { cell.click(); return t; }
                  }
                }
              }
            }
            return '';
          };
          const setHidden = (name: string, val: string) => {
            const el = document.querySelector(`input[name="${name}"]`) as HTMLInputElement;
            if (el && el.value !== val) { el.value = val; fire(el); }
          };
          const out: string[] = [];
          if (args.phone) { const t = args.phone.toUpperCase(); if (markRows([t])) out.push('phone'); setHidden('AccountBO.PhoneEmail.IsPreferred', 'Y'); }
          if (args.email) { const t = args.email.toUpperCase(); if (markRows([t])) out.push('email'); setHidden('AccountBO.PhoneEmail.IsPreferred', 'Y'); }
          if (args.docId) { const t = args.docId.toUpperCase(); const marked = markRows([t]); if (marked) out.push('docId'); }
          if (!args.docId && args.docCode) { const t = args.docCode.toUpperCase(); const marked = markRows([t]); if (marked) out.push('docCode'); }
          // Set a global hidden preferred flag only if a row was actually marked.
          if (out.includes('docId') || out.includes('docCode')) {
            for (const name of ['EntityDocumentBO.IsPreferred', 'AccountBO.EntityDocumentBO.IsPreferred', 'AccountModBO.EntityDocumentBO.IsPreferred']) {
              setHidden(name, 'Y');
            }
          }
          return out;
        }, { phone: String(phoneNumber), email: String(emailAddress).toUpperCase(), docId: String(docUniqueId), docCode: String(docCode) }).catch(() => [] as string[]);
        if (marked.length) console.log(`  ✓ Force-marked grid rows: ${marked.join(', ')}`);
      } catch (_) {}
    }
  }

  // The CRM formDispFrame may be reloaded when a tab is clicked. Before the final
  // Submit we activate the General Details form and re-apply the workbook values.
  // This is not a Pre-Submit Verification step; it is the submission form being
  // prepared for the POST.
  private async prepareGeneralDetailsForSubmit(page: Page): Promise<void> {
    console.log('  Preparing General Details submission form...');

    // 1. Re-apply Basic Info values and set the mandatory Basic-Info selects.
    await this.focusGeneralTab();
    if (!this.accountFrame) this.accountFrame = this.mainAccountFrame || page.frame({ name: 'formDispFrame' });
    const basicFrame = this.accountFrame;
    await this.ensureBasicInfoValues(basicFrame).catch(() => {});
    await this.setTitleAndSubSegment().catch(() => {});

    const baselValue = String(this.TD.customerData?.baselProfilingRequired || this.TD.riskBaselData?.baselProfilingRequired || 'N').toUpperCase();
    const foreignTaxValue = String(
      this.TD.taxCertificationData?.foreignAcTaxReportingRequired ||
      this.TD.demographicData?.foreignACTaxReportingRequired ||
      this.TD.demographicData?.foreignAcTaxReportingRequired || 'N'
    ).toUpperCase();
    // Set the mandatory Basel Profiling Required select on the Basic Info form and persist it
    // before moving to Tax Certification / Demographic, so server-side validation sees the value.
    const baselSet = await this.setGenericFieldByLabel(basicFrame, 'Basel Profiling Required', baselValue, 'select').catch(() => false);
    for (const f of [basicFrame, ...page.frames()]) {
      const done = await f.evaluate((val: string) => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        let set = false;
        for (const sel of Array.from(document.querySelectorAll('select')) as HTMLSelectElement[]) {
          const name = (sel.name || '').toLowerCase();
          if (!name.includes('basel')) continue;
          if (sel.value && sel.selectedIndex > 0) { set = true; continue; }
          for (const o of Array.from(sel.options)) {
            const ov = o.value.toUpperCase(); const ot = o.text.toUpperCase();
            if (ov === val || ot.includes(val) || (val === 'N' && (ov === 'N' || ot.startsWith('NO'))) || (val === 'Y' && (ov === 'Y' || ot.startsWith('YES')))) {
              sel.value = o.value; fire(sel); set = true; break;
            }
          }
        }
        return set;
      }, baselValue).catch(() => false);
      if (done) { console.log(`  ✓ Basel Profiling Required: ${baselValue}`); break; }
    }
    await this.syncSelectHiddenFields(basicFrame).catch(() => {});

    // 1b. Re-apply Foreign Tax Reporting values on the Tax Certification sub-tab (no Save, final Submit will persist).
    await this.fillTaxCertificationSection(this.TD.taxCertificationData).catch(() => {});
    await page.waitForTimeout(this.timeouts.short).catch(() => {});

    // 2. Switch to Demographic -> General Details and re-apply workbook values (no Save).
    await this.focusDemographicGeneralDetailsTab();
    if (!this.accountFrame) this.accountFrame = this.mainAccountFrame || page.frame({ name: 'formDispFrame' });
    const demoFrame = this.accountFrame;

    const natValue = String(this.TD.demographicData?.nationality ?? '');
    const natDisplay = String(this.TD.demographicData?.nationalityDisplay ?? '');
    const marital = String(this.TD.demographicData?.maritalStatus ?? '');
    const resValue = String(this.TD.demographicData?.countryOfBirth ?? '');
    const resDisplay = String(this.TD.demographicData?.countryOfBirthDisplay ?? '');
    if (!marital) console.log('  ⚠ maritalStatus not found in workbook data');

    await demoFrame.evaluate((args: any) => {
      const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
      if (args.natValue) {
        const n = document.querySelector('input[name*="Nationality"]:not([name^="Cat_"]):not([name^="pi_"])') as HTMLInputElement;
        if (n && !n.value) { n.value = args.natValue; fire(n); }
        const nd = document.querySelector('input[name*="Cat_"][name*="Nationality"]') as HTMLInputElement;
        if (nd && args.natDisplay && !nd.value) { nd.value = args.natDisplay; fire(nd); }
      }
      if (args.resValue) {
        const r = document.querySelector('input[name*="Residence_Country"]:not([name^="Cat_"]):not([name^="pi_"])') as HTMLInputElement;
        if (r && !r.value) { r.value = args.resValue; fire(r); }
        const rd = document.querySelector('input[name*="Cat_"][name*="Residence_Country"]') as HTMLInputElement;
        if (rd && args.resDisplay && !rd.value) { rd.value = args.resDisplay; fire(rd); }
      }
      if (args.marital) {
        const s = document.querySelector('select[name*="Marital_Status"], select[name*="marital"]') as HTMLSelectElement;
        if (s && (!s.value || s.selectedIndex <= 0)) {
          const m = String(args.marital).toLowerCase();
          for (const o of Array.from(s.options)) {
            if (o.text.trim().toLowerCase().includes(m) && !o.text.trim().toLowerCase().includes('un')) {
              s.value = o.value; fire(s); break;
            }
          }
        }
      }
    }, { natValue, natDisplay, resValue, resDisplay, marital }).catch(() => {});

    // Frame-wide fallback for Marital Status in case the focused demographic frame is a hidden clone.
    for (const f of [demoFrame, ...page.frames()]) {
      const ok = await f.evaluate((val: string) => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        for (const sel of Array.from(document.querySelectorAll('select')) as HTMLSelectElement[]) {
          const name = (sel.name || '').toLowerCase();
          if (name.includes('marital')) {
            if (sel.value && sel.selectedIndex > 0) return true;
            const m = val.toLowerCase();
            for (const o of Array.from(sel.options)) {
              if (o.text.trim().toLowerCase().includes(m) && !o.text.trim().toLowerCase().includes('un')) {
                sel.value = o.value; fire(sel); return true;
              }
            }
          }
        }
        return false;
      }, marital).catch(() => false);
      if (ok) { console.log(`  ✓ Marital Status: ${marital}`); break; }
    }

    await this.fillDemographicGeneralDetails(demoFrame, this.TD.demographicData).catch(() => {});
    await this.syncSelectHiddenFields(demoFrame).catch(() => {});

    // Persist the Demographic General Details section now. The final action on the
    // General tab is still the official Submit; this intermediate save prevents
    // server-side validation from failing on Marital Status / ID details.
    await this.saveCurrentSection(demoFrame, 'Save');
    await page.waitForTimeout(this.timeouts.short).catch(() => {});

    // Return to the Basic Info / General tab and re-apply workbook values. The formDispFrame
    // can be reloaded by the Tax Certification / Demographic saves, so we fill Basic Info
    // right before the final Submit to ensure title, gender, names, etc. are present.
    await this.focusGeneralTab();
    await page.waitForTimeout(this.timeouts.short).catch(() => {});
    if (!this.accountFrame) this.accountFrame = this.mainAccountFrame || page.frame({ name: 'formDispFrame' });
    await this.ensureBasicInfoValues(this.accountFrame).catch(() => {});
    await this.setTitleAndSubSegment().catch(() => {});
    const baselValue2 = String(this.TD.customerData?.baselProfilingRequired || this.TD.riskBaselData?.baselProfilingRequired || 'N').toUpperCase();
    await this.setGenericFieldByLabel(this.accountFrame, 'Basel Profiling Required', baselValue2, 'select').catch(() => {});
    for (const f of [this.accountFrame, ...page.frames()]) {
      const done = await f.evaluate((val: string) => {
        const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
        let set = false;
        for (const sel of Array.from(document.querySelectorAll('select')) as HTMLSelectElement[]) {
          const name = (sel.name || '').toLowerCase();
          if (!name.includes('basel')) continue;
          if (sel.value && sel.selectedIndex > 0) { set = true; continue; }
          for (const o of Array.from(sel.options)) {
            const ov = o.value.toUpperCase(); const ot = o.text.toUpperCase();
            if (ov === val || ot.includes(val) || (val === 'N' && (ov === 'N' || ot.startsWith('NO'))) || (val === 'Y' && (ov === 'Y' || ot.startsWith('YES')))) {
              sel.value = o.value; fire(sel); set = true; break;
            }
          }
        }
        return set;
      }, baselValue2).catch(() => false);
      if (done) { console.log(`  ✓ Basel Profiling Required: ${baselValue2}`); break; }
    }
    await this.syncSelectHiddenFields(this.accountFrame).catch(() => {});
    await page.waitForTimeout(this.timeouts.short).catch(() => {});

    console.log('  General Details submission form ready');
  }

  /**
   * Trigger the save action in the active buttonFrm so the currently displayed
   * formDispFrame (not a hidden duplicate) is persisted.
   */
  private async saveActiveFormViaButtonFrm(page: Page): Promise<void> {
    const hosts = [page, this.page].filter(h => h && !h.isClosed());
    for (const host of hosts) {
      for (const f of host.frames()) {
        if (
          f.name() === 'buttonFrm' ||
          f.url().toLowerCase().includes('cifshowbuttons') ||
          f.url().toLowerCase().includes('srmbuttons') ||
          f.url().toLowerCase().includes('showbuttons') ||
          f.url().toLowerCase().includes('button')
        ) {
          const done = await f.evaluate(() => {
            const btn = document.getElementById('saveBut') as HTMLInputElement | null;
            if (btn && !btn.disabled && (btn.offsetWidth > 0 || btn.offsetHeight > 0)) {
              btn.click();
              return 'saveBut';
            }
            const fn = (window as any).funcSave;
            if (typeof fn === 'function') {
              fn();
              return 'funcSave()';
            }
            return '';
          }).catch(() => '');
          if (done) {
            console.log(`  ✓ Saved active form via ${done}`);
            return;
          }
        }
      }
    }
  }

  /**
   * Immediately before final Submit, switch back to the Basic Info / General Details tab
   * and ensure the Preferred Locale field matches the CRM test-data value. If it is
   * empty, stale (Y / Y^) or different, write the correct workbook value into the
   * display, code and hidden companion fields across all relevant frames.
   */
  private async verifyPreferredLocaleBeforeSubmit(): Promise<void> {
    const page = this.workingPage;
    const TD = this.TD;
    const target = String(TD.customerData?.preferredLocale || '').trim();
    if (!target) return;

    console.log('\n--- Pre-Submit Preferred Locale verification ---');
    // Avoid switching tabs here; switching reloads formDispFrame and can stale the
    // buttonFrm/selectProcess hash, leading to "URL is tampered" on submit.
    if (!this.accountFrame) {
      this.accountFrame = this.mainAccountFrame || page.frame({ name: 'formDispFrame' });
    }
    await page.waitForTimeout(this.timeouts.short3).catch(() => {});

    const candidates = Array.from(new Set([
      this.accountFrame,
      this.mainAccountFrame,
      page.frame({ name: 'formDispFrame' }),
      ...page.frames()
    ].filter((f: any) => f && typeof f.evaluate === 'function')));

    const stale = (v: string) => !v || ['Y', 'Y^'].includes(v.trim().toUpperCase());

    // 1. Find where the Preferred Locale field lives and read its current value.
    let currentCode = '';
    let currentDisplay = '';
    for (const f of candidates) {
      try {
        const res = await f.evaluate(() => {
          const out: any = {};
          for (const n of ['Cat_PsychographicBO.Preferred_Locale', 'PsychographicBO.Preferred_Locale', 'AccountModBO.Preferred_Locale', 'AccountBO.Preferred_Locale']) {
            const el = document.querySelector(`input[name="${n}"], select[name="${n}"]`) as HTMLInputElement | HTMLSelectElement;
            if (el) out[n] = el.value || '';
          }
          return out;
        }).catch(() => ({}));
        if (res['Cat_PsychographicBO.Preferred_Locale']) currentDisplay = res['Cat_PsychographicBO.Preferred_Locale'];
        if (res['PsychographicBO.Preferred_Locale']) currentCode = res['PsychographicBO.Preferred_Locale'];
        if (res['AccountModBO.Preferred_Locale'] && !currentCode) currentCode = res['AccountModBO.Preferred_Locale'];
      } catch (_) {}
    }

    console.log(`  Current Preferred Locale - display: "${currentDisplay}", code: "${currentCode}", expected: "${target}"`);

    const needsFix = stale(currentCode) || stale(currentDisplay) ||
      (currentCode && currentCode.trim().toUpperCase() !== target.toUpperCase()) ||
      (currentDisplay && currentDisplay.trim().toUpperCase() !== target.toUpperCase());

    if (needsFix || !currentCode || !currentDisplay) {
      // 2. Write the value into all relevant display/code and hidden companion fields.
      for (const f of candidates) {
        try {
          await this.setLovCodeAndDisplay(f, 'Cat_PsychographicBO.Preferred_Locale', target, target, 'Preferred Locale').catch(() => {});
        } catch (_) {}
      }

      // 3. Force the server-bound hidden field in any hdifrm / hidden frame as well.
      for (const f of candidates) {
        try {
          await f.evaluate((value: string) => {
            const fire = (el: HTMLElement) => { if (el.tagName === 'SELECT') { el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); return; } el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('blur', { bubbles: true })); };
            const baseNames = ['PsychographicBO.Preferred_Locale', 'Cat_PsychographicBO.Preferred_Locale'];
            const prefixes = ['', 'h_', 'H_', '3_', 'pi_', 'PI_'];
            for (const base of baseNames) {
              for (const p of prefixes) {
                const name = p + base;
                const el = document.querySelector(`input[name="${name}"], select[name="${name}"]`) as HTMLInputElement | HTMLSelectElement;
                if (!el) continue;
                if ((el as HTMLInputElement).type === 'button' || (el as HTMLInputElement).type === 'submit' || (el as HTMLInputElement).type === 'image') continue;
                (el as HTMLInputElement).removeAttribute('readonly');
                if (el.tagName === 'SELECT') {
                  const v = value.toUpperCase();
                  for (const o of Array.from((el as HTMLSelectElement).options)) {
                    if (o.value.toUpperCase() === v || o.text.trim().toUpperCase() === v) {
                      el.value = o.value;
                      fire(el);
                      break;
                    }
                  }
                } else {
                  (el as HTMLInputElement).value = /^pi_/i.test(name) ? '1' : value;
                  fire(el);
                }
              }
            }
          }, target).catch(() => {});
        } catch (_) {}
      }

      await page.waitForTimeout(this.timeouts.short3).catch(() => {});

      // 4. Re-read and confirm.
      let verifiedDisplay = '';
      let verifiedCode = '';
      for (const f of candidates) {
        try {
          const res = await f.evaluate(() => {
            const out: any = {};
            for (const n of ['Cat_PsychographicBO.Preferred_Locale', 'PsychographicBO.Preferred_Locale']) {
              const el = document.querySelector(`input[name="${n}"], select[name="${n}"]`) as HTMLInputElement | HTMLSelectElement;
              if (el) out[n] = el.value || '';
            }
            return out;
          }).catch(() => ({}));
          if (res['Cat_PsychographicBO.Preferred_Locale']) verifiedDisplay = res['Cat_PsychographicBO.Preferred_Locale'];
          if (res['PsychographicBO.Preferred_Locale']) verifiedCode = res['PsychographicBO.Preferred_Locale'];
        } catch (_) {}
      }

      const codeOk = !stale(verifiedCode) && verifiedCode.trim().toUpperCase() === target.toUpperCase();
      const displayOk = !stale(verifiedDisplay) && verifiedDisplay.trim().toUpperCase() === target.toUpperCase();
      if (codeOk && displayOk) {
        console.log(`  ✓ Preferred Locale confirmed before Submit: "${target}"`);
      } else {
        console.log(`  ⚠ Preferred Locale mismatch before Submit - display: "${verifiedDisplay}", code: "${verifiedCode}", expected: "${target}"`);
      }
    } else {
      console.log(`  ✓ Preferred Locale already correct before Submit: "${target}"`);
    }
  }

  /**
   * Keep the action-button frame's wizardHashKey in sync with the active formDispFrame.
   * After intermediate saves the formDispFrame URL hash is refreshed; the buttonFrm
   * may still use the old hash, causing "URL is tampered" when selectProcess() is called.
   * The hidden wizardHashKey input is treated as the authoritative token, falling back
   * to the URL only when it is not present.
   */
  private async syncButtonFrmWizardHash(): Promise<void> {
    try {
      const page = this.workingPage;
      if (!page || page.isClosed()) return;

      const formUrlPattern = /AccountMod_det|MainAccountDetForm|DemographicMod_det|PsychographicMod_det|RetailTF_det|MainTFDetForm|CIFMod_det/i;
      const fd = await this.findActiveFormDispFrame(page, formUrlPattern);
      if (!fd) return;

      const getHash = async (frame: any): Promise<string> => {
        const url = frame.url() || '';
        const urlHash = (url.match(/[?&]wizardHashKey=([a-f0-9]+)/i) || [])[1] || '';
        const hiddenHash = await frame.evaluate((urlValue: string) => {
          const inputs = Array.from(document.querySelectorAll('input'));
          const hidden = inputs.find(i =>
            i.type === 'hidden' && i.name && /wizardHashKey|hashKey|wizHash/i.test(i.name)
          ) as HTMLInputElement | undefined;
          const hash = hidden?.value?.trim() || (window as any).wizardHashKey || (window as any).hashKey || (window as any).WIZARD_HASH_KEY || '';
          if (!hash && urlValue) {
            const anyInput = inputs.find(i => i.value === urlValue) as HTMLInputElement | undefined;
            return anyInput?.value || '';
          }
          return hash;
        }, urlHash).catch(() => '');
        return hiddenHash || urlHash;
      };

      const fdHash = await getHash(fd);
      if (!fdHash) {
        console.log('  ℹ No wizardHashKey found on active formDispFrame; skipping buttonFrm sync');
        return;
      }

      let bf: any = null;
      for (const f of page.frames()) {
        try {
          if (f.isDetached()) continue;
          const n = String(f.name?.() || '');
          const u = String(f.url?.() || '').toLowerCase();
          if (n === 'buttonFrm' || u.includes('cifshowbuttons') || u.includes('srmbuttons') || u.includes('showbuttons')) {
            bf = f; break;
          }
        } catch (_) {}
      }
      if (!bf) return;

      const bfHash = await getHash(bf);
      if (bfHash.toLowerCase() === fdHash.toLowerCase()) {
        console.log('  ℹ buttonFrm wizardHashKey already in sync with formDispFrame');
        return;
      }

      const setHash = async (frame: any, oldHash: string, newHash: string, includeGlobals: boolean) => {
        await frame.evaluate((args: { oldHash: string; newHash: string; includeGlobals: boolean }) => {
          if (args.includeGlobals) {
            (window as any).wizardHashKey = args.newHash;
            (window as any).hashKey = args.newHash;
            (window as any).WIZARD_HASH_KEY = args.newHash;
          }
          const inputs = Array.from(document.querySelectorAll('input'));
          for (const inp of inputs) {
            if (inp.name && /wizardHashKey|hashKey|wizHash/i.test(inp.name)) {
              inp.value = args.newHash;
              inp.dispatchEvent(new Event('change', { bubbles: true }));
            } else if (args.oldHash && inp.value === args.oldHash) {
              inp.value = args.newHash;
              inp.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
        }, { oldHash, newHash, includeGlobals }).catch(() => {});
      };

      console.log(`  ↻ Syncing buttonFrm wizardHashKey (was ${bfHash || 'none'}, now ${fdHash})`);
      await setHash(bf, bfHash, fdHash, true);

      const bfUrl = bf.url();
      const bfUrlHash = (bfUrl.match(/[?&]wizardHashKey=([a-f0-9]+)/i) || [])[1] || '';
      if (bfUrlHash && bfUrlHash.toLowerCase() !== fdHash.toLowerCase()) {
        const newUrl = bfUrl.replace(new RegExp('([?&])wizardHashKey=' + bfUrlHash, 'i'), '$1wizardHashKey=' + fdHash);
        console.log('  ↻ Reloading buttonFrm with current wizardHashKey');
        await bf.goto(newUrl, { timeout: 15000, waitUntil: 'domcontentloaded' }).catch((e: any) => {
          console.log('  ⚠ buttonFrm reload failed: ' + String(e.message || e).substring(0, 100));
        });
        await page.waitForTimeout(this.timeouts.short3).catch(() => {});
        await setHash(bf, bfUrlHash, fdHash, true);
      }

      await page.waitForTimeout(this.timeouts.short3).catch(() => {});
    } catch (e: any) {
      console.log('  ⚠ syncButtonFrmWizardHash error: ' + String(e.message || e).substring(0, 100));
    }
  }

  // ==================== SUBMIT FORM (retail override) ====================
  async submitForm(): Promise<string> {
    console.log('\n=== TC_RET_SUBMIT_001: Click Submit ===');
    await this.reacquireWorkingPage();
    await this.captureEvidence('Retail Submit - before').catch(() => {});
    const page = this.workingPage;
    // Final no-navigation safety net: mark preferred grid rows and re-apply
    // mandatory selects (Basel/Foreign Tax, preferred contacts, etc.) without
    // leaving the current tab.
    await this.preSubmitFixes().catch(() => {});

    // Verify Preferred Locale in Basic Info / General Details matches the CRM sheet value.
    await this.verifyPreferredLocaleBeforeSubmit().catch(() => {});

    // Ensure the action-button frame uses the same wizardHashKey as the active form,
    // otherwise selectProcess()/submitForm() can trigger the "URL is tampered" error.
    await this.syncButtonFrmWizardHash().catch(() => {});

    // No pre-submit refill/revisit: data entry should already have populated the form.
    let cifId = '';

    // CIF extraction patterns: require a context keyword before the digits so we
    // do not capture phone numbers, account numbers, or other unrelated values.
    const cifIdPatterns = [
      /CIF\s*(?:ID|Id|id)?\s*[:.\s-]*(\d{6,})/i,
      /(?:entity|customer|record)\s*(?:ID|Id|id)?\s*[:.\s-]*(\d{6,})/i,
      /(?:created|saved|submitted)\s+(?:successfully|with|as)?\s*(?:CIF|customer|entity)?\s*(?:ID|Id|id)?\s*[:.\s-]*(\d{6,})/i,
      /(?:CIF|Customer|Entity)\s+(?:ID|Id|number|no\.?)?\s*[:.\s-]*(\d{6,})/i,
    ];
    const extractCifId = (msg: string): string => {
      for (const p of cifIdPatterns) { const m = msg.match(p); if (m) return m[1]; }
      return '';
    };
    const cifPatternSources = cifIdPatterns.map(p => p.source);
    const isProcessingMessage = (t: string) => /saving in progress|please wait while the form loads|processing|loading/i.test(t);
    const isValidationError = (t: string) => /mandatory|required|invalid|error|please provide|not valid|cannot be/i.test(t) && !/saved successfully/i.test(t) && !isProcessingMessage(t);

    const submitDialogMsgs: string[] = [];
    const submitDlgHandler = async (dialog: Dialog) => {
      const msg = dialog.message();
      submitDialogMsgs.push(msg);
      this.lastDialogMessages.push(msg);
      console.log('Submit dialog: "' + msg.substring(0, 250) + '"');
      try {
        if (dialog.type() === 'beforeunload') await dialog.dismiss();
        else if (dialog.type() === 'prompt') await dialog.accept(dialog.defaultValue());
        else await dialog.accept();
      } catch (_) {}
    };
    page.on('dialog', submitDlgHandler);

    // Prefer the official buttonFrm for the final Submit; its submitForm()/selectProcess()
    // functions have access to the tabContentFrm/formDispFrame form data.
    const logSubmitContext = async (label: string) => {
      try {
        for (const host of [page, this.page]) {
          if (!host || host.isClosed()) continue;
          for (const f of host.frames()) {
            const name = String(f.name?.() || '');
            const url = String(f.url?.() || '');
            if (name === 'formDispFrame' || url.toLowerCase().includes('formdispframe') || url.toLowerCase().includes('mod_det') || url.toLowerCase().includes('det')) {
              console.log(`  [submit ctx ${label}] formDispFrame: name=${name}, url=${url.substring(url.lastIndexOf('/') + 1).substring(0, 120)}`);
            }
            if (name === 'buttonFrm' || url.toLowerCase().includes('cifshowbuttons') || url.toLowerCase().includes('srmbuttons') || url.toLowerCase().includes('showbuttons') || url.toLowerCase().includes('button')) {
              const btnInfo = await f.evaluate(() => {
                const sb = document.getElementById('submitBut');
                const btns = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button')).map((b: any) => ({ id: b.id || '', value: b.getAttribute('value') || '', name: b.name || '', onclick: b.getAttribute('onclick') || '', disabled: b.disabled, visible: b.offsetWidth > 0 || b.offsetHeight > 0 }));
                return { submitButHTML: sb ? sb.outerHTML : null, buttons: btns };
              }).catch(() => null);
              if (btnInfo) console.log(`  [submit ctx ${label}] buttonFrm buttons: ${JSON.stringify(btnInfo).substring(0, 700)}`);
            }
          }
        }
      } catch (_) {}
    };

    let submitClicked = false;
    const triggerButtonFrmSubmit = async (): Promise<boolean> => {
      const hosts = [page, this.page].filter((h) => h && !h.isClosed());
      const isButtonFrame = (f: any) => f.name() === 'buttonFrm' || f.url().toLowerCase().includes('cifshowbuttons') || f.url().toLowerCase().includes('srmbuttons') || f.url().toLowerCase().includes('showbuttons') || f.url().toLowerCase().includes('button');

      // 1. Prefer the official "Submit" button in the buttonFrm / show-buttons frame.
      for (const host of hosts) {
        for (const f of host.frames()) {
          if (!isButtonFrame(f)) continue;
          const candidates = ['#submitBut', 'input[value="Submit"]', 'input[value="SUBMIT"]', 'input[type="submit"]', 'button:has-text("Submit")'];
          for (const sel of candidates) {
            try {
              const btn = f.locator(sel).first();
              if (await btn.isVisible({ timeout: 2000 }).catch(() => false) && await btn.isEnabled().catch(() => false)) {
                await btn.click();
                console.log('  ✓ Clicked actual Submit button (' + sel + ') in buttonFrm');
                return true;
              }
            } catch (_) {}
          }
        }
      }

      // 2. Fallback: any visible Submit button in any frame (should normally not be needed).
      for (const host of hosts) {
        for (const f of host.frames()) {
          try {
            const btn = f.locator('input[value="Submit"]').first();
            if (await btn.isVisible({ timeout: 1500 }).catch(() => false) && await btn.isEnabled().catch(() => false)) {
              await btn.click();
              console.log('  ✓ Clicked visible Submit button in frame: ' + (f.name() || f.url()));
              return true;
            }
          } catch (_) {}
        }
      }

      // 3. Last resort: the JS submitForm() function in the buttonFrm.
      for (const host of hosts) {
        for (const f of host.frames()) {
          if (!isButtonFrame(f)) continue;
          const result = await f.evaluate(() => {
            const submitBut = document.getElementById('submitBut') as HTMLInputElement;
            if (submitBut && !submitBut.disabled && (submitBut.offsetWidth > 0 || submitBut.offsetHeight > 0)) { submitBut.click(); return 'submitBut'; }
            // The real submitBut onclick is selectProcess(); use that as the JS fallback.
            const selectProcess = (window as any).selectProcess;
            if (typeof selectProcess === 'function') { selectProcess(); return 'selectProcess()'; }
            const submitFn = (window as any).submitForm;
            if (typeof submitFn === 'function') { submitFn(); return 'submitForm()'; }
            return '';
          }).catch(() => '');
          if (result) { console.log('  ✓ Submit via buttonFrm: ' + result); return true; }
        }
      }
      return false;
    };

    await logSubmitContext('before-click');
    submitClicked = await triggerButtonFrmSubmit();
    if (submitClicked) { this._submitButTriggered = true; console.log('  ℹ submitBut/selectProcess() triggered once'); }
    await page.waitForTimeout(this.timeouts.short).catch(() => {});
    await logSubmitContext('after-click');
    if (!submitClicked) {
      for (const f of page.frames()) {
        const hasSubmit = await f.evaluate(() => {
          const btn = document.querySelector('input[value="Submit"]') as HTMLInputElement;
          if (btn && btn.offsetWidth > 0) { btn.click(); return true; }
          const submitBut = document.getElementById('submitBut') as HTMLInputElement;
          if (submitBut && !submitBut.disabled && submitBut.offsetWidth > 0) { submitBut.click(); return true; }
          return false;
        }).catch(() => false);
        if (hasSubmit) { submitClicked = true; console.log('  ✓ Clicked Submit'); break; }
      }
    }
    if (!submitClicked) {
      console.log('  ⚠ Submit button not found');
      try { page.removeListener('dialog', submitDlgHandler); } catch (_) {}
      return '';
    }

    // Helpers to scan a single page for CIF ID and validation errors.
    const hasCifInUrl = (url: string): string => {
      const m = url.match(/[?&](?:cifid|gcif|entityid|cif_id|cif_no|entity_id|cifno)=([^&]+)/i);
      if (m) { const v = decodeURIComponent(m[1]).replace(/\D/g, ''); if (v.length >= 6) return v; }
      return '';
    };

    const scanForCifInPage = async (p: Page): Promise<string> => {
      if (p.isClosed()) return '';
      const urlCif = hasCifInUrl(p.url());
      if (urlCif) { console.log('  ✓ CIF ID from page URL: ' + urlCif); return urlCif; }
      // Check the formSaveFrame first; it usually contains the post-submit response.
      const fsf = p.frame({ name: 'formSaveFrame' });
      if (fsf) {
        const text = await fsf.evaluate(() => document.body?.innerText || '').catch(() => '');
        const id = extractCifId(text);
        if (id) { console.log('  ✓ CIF ID from formSaveFrame: ' + id); return id; }
      }
      // Check every frame for context-labeled text and hidden CIF inputs.
      for (const f of p.frames()) {
        const result = await f.evaluate((args) => {
          const sources: string[] = args.sources;
          const text = (document.body?.innerText || '').substring(0, 5000);
          for (const s of sources) { const m = text.match(new RegExp(s, 'i')); if (m) return { source: 'text', id: m[1] }; }
          const inputs = Array.from(document.querySelectorAll('input')) as HTMLInputElement[];
          for (const inp of inputs) {
            const name = (inp.name || '').toUpperCase();
            if (!name || name.includes('ENTITYID') || name.includes('PROCESS')) continue;
            if (name === 'CIFID' || name === 'CIF_ID' || name.includes('GCIF') || name.includes('CIF') || name.includes('CUST_ID')) {
              const val = (inp.value || '').trim();
              const m = val.match(/\d{6,}/);
              if (m) return { source: inp.name, id: m[0] };
            }
          }
          return null;
        }, { sources: cifPatternSources }).catch(() => null);
        if (result && result.id) { console.log(`  ✓ CIF ID from ${f.name() || 'frame'} (${result.source}): ${result.id}`); return result.id; }
      }
      return '';
    };

    const scanForErrorsInPage = async (p: Page): Promise<string[]> => {
      if (p.isClosed()) return [];
      const allErrors: string[] = [];
      for (const f of p.frames()) {
        const errs = await f.evaluate(() => {
          const errorSel = '.error, .errMsg, .validationError, [class*="error"], font[color="red"], span[style*="red"]';
          const errorTexts: string[] = [];
          document.querySelectorAll(errorSel).forEach(el => {
            const t = (el as HTMLElement).innerText?.trim();
            if (t && t.length > 2 && t.length < 300 && !t.toLowerCase().includes('function ')) errorTexts.push(t);
          });
          document.querySelectorAll('td, span, div').forEach(el => {
            const t = (el as HTMLElement).innerText?.trim() || '';
            if (t.length > 5 && t.length < 200 && /mandatory|required|invalid|error|please provide|not valid|cannot be/i.test(t) && !/function|var |if\s*\(/.test(t)) errorTexts.push(t);
          });
          return [...new Set(errorTexts)];
        }).catch(() => []);
        for (const e of errs) {
          if (!isProcessingMessage(e) && !/saved successfully/i.test(e)) allErrors.push(e);
        }
      }
      return [...new Set(allErrors)].slice(0, 5);
    };

    // Wait for the application's asynchronous save/reload to finish and for either
    // the CIF ID or the Process Selection popup to appear.
    const deadline = Date.now() + 60000;
    let hasValidationErrors = false;
    let processPopup: Page | null = null;
    let wasProcessing = true;
    while (Date.now() < deadline && !cifId && !page.isClosed()) {
      await page.waitForTimeout(1500).catch(() => {});

      // Check dialogs spawned by the submit action.
      for (const msg of submitDialogMsgs) {
        const id = extractCifId(msg);
        if (id && !cifId) { cifId = id; console.log('  ✓ CIF ID from submit dialog: ' + cifId); break; }
        if (isValidationError(msg)) {
          console.log('  ⚠ Submit dialog validation error: "' + msg.substring(0, 150) + '"');
          hasValidationErrors = true;
        }
      }
      if (cifId || hasValidationErrors) break;

      // Scan every open page for CIF ID.
      const pages = page.context().pages();
      for (const p of pages) {
        if (p.isClosed()) continue;
        const id = await scanForCifInPage(p);
        if (id) { cifId = id; break; }
      }
      if (cifId) break;

      // Detect a Process Selection popup by URL.
      for (const p of pages) {
        if (p.isClosed()) continue;
        const url = p.url().toLowerCase();
        if (url.includes('cifprocessselection') || url.includes('processselection')) { processPopup = p; break; }
      }

      // Scan for validation errors.
      for (const p of pages) {
        const errs = await scanForErrorsInPage(p);
        if (errs.length > 0) {
          console.log('  ⚠ Validation errors: ' + errs.join(' | '));
          hasValidationErrors = true;
        }
      }
      if (hasValidationErrors) break;
      if (processPopup) { console.log('  ℹ Process Selection popup detected during submit wait'); break; }

      // Determine whether a loading/processing indicator is still visible.
      let stillProcessing = false;
      for (const p of pages) {
        if (p.isClosed()) continue;
        for (const f of p.frames()) {
          const processing = await f.evaluate(() => {
            const text = (document.body?.innerText || '').substring(0, 2000);
            return /saving in progress|please wait while the form loads|processing|loading/i.test(text);
          }).catch(() => false);
          if (processing) { stillProcessing = true; break; }
        }
        if (stillProcessing) break;
      }
      if (!stillProcessing && wasProcessing) {
        console.log('  ℹ Submit processing completed, waiting for response...');
      }
      wasProcessing = stillProcessing;
    }

    try { page.removeListener('dialog', submitDlgHandler); } catch (_) {}

    // Final CIF ID pass across all dialog messages and page content.
    if (!cifId) {
      for (const msg of this.lastDialogMessages.slice(-30)) {
        const id = extractCifId(msg);
        if (id && !cifId) { cifId = id; console.log('  ✓ CIF ID from dialog history: ' + cifId); break; }
      }
    }
    if (!cifId) {
      for (const p of page.context().pages()) {
        const id = await scanForCifInPage(p);
        if (id) { cifId = id; break; }
      }
    }

    this._cifId = cifId;
    if (cifId) console.log('✓✓ CIF ID CAPTURED: ' + cifId);
    else console.log('⚠ CIF ID not captured');
    await this.captureEvidence('Retail Submit - after', { cifId }).catch(() => {});
    return cifId;
  }

  // ==================== PROCESS SELECTION ====================
  async handleProcessSelection(): Promise<void> {
    console.log('\n=== TC_RET_PS_001: Process Selection popup ===');
    await this.reacquireWorkingPage();
    await this.captureEvidence('Retail Process Selection - before', { cifId: this._cifId }).catch(() => {});
    const page = this.workingPage;

    // submitForm() already triggered the official #submitBut once. If a Process Selection popup was
    // spawned by that click we handle it below; otherwise we try the Current Process Step tab. We
    // avoid calling selectProcess() again from buttonFrm because the Submit button click already
    // invoked it once.
    try {
      let psPopup: Page | null = null;

      const cifIdPatterns = [
        /CIF\s*(?:ID|Id|id)?\s*[:.\s-]*(\d{6,})/i,
        /(?:entity|customer|record)\s*(?:ID|Id|id)?\s*[:.\s-]*(\d{6,})/i,
        /(?:created|saved|submitted)\s+(?:successfully|with|as)?\s*(?:CIF|customer|entity)?\s*(?:ID|Id|id)?\s*[:.\s-]*(\d{6,})/i,
        /(?:CIF|Customer|Entity)\s+(?:ID|Id|number|no\.?)?\s*[:.\s-]*(\d{6,})/i,
      ];
      const extractCifId = (msg: string): string => {
        for (const p of cifIdPatterns) { const m = msg.match(p); if (m) return m[1]; }
        return '';
      };
      const cifPatternSources = cifIdPatterns.map(p => p.source);

      // 1. Look for an already-open process-selection popup.
      for (const p of page.context().pages()) {
        if (p === page || p.isClosed()) continue;
        try {
          const url = p.url().toLowerCase();
          if (url.includes('cifprocessselection') || url.includes('processselection')) { psPopup = p; console.log('✓ Found open Process Selection popup'); break; }
        } catch (_) {}
      }

      // 2. Wait for the popup to open if it was spawned by Submit.
      if (!psPopup) {
        psPopup = await page.waitForEvent('popup', { timeout: this.timeouts.long15 }).catch(() => null);
        if (psPopup) console.log('✓ Process Selection popup opened after submit');
      }

      // 3. If it still didn't open, trigger it from buttonFrm's selectProcess() function once only.
      let selectProcessCalled = false;
      if (!this._submitButTriggered && (!psPopup || psPopup.isClosed())) {
        for (const host of [page, this.page]) {
          if (!host || host.isClosed()) continue;
          for (const f of host.frames()) {
            const u = f.url().toLowerCase();
            if (f.name() === 'buttonFrm' || u.includes('cifshowbuttons') || u.includes('showbuttons') || u.includes('button')) {
              const triggered = await f.evaluate(() => {
                const sp = (window as any).selectProcess;
                if (typeof sp === 'function') { sp(); return 'selectProcess()'; }
                return '';
              }).catch(() => '');
              if (triggered) {
                selectProcessCalled = true;
                console.log('  ℹ Triggered Process Selection via buttonFrm ' + triggered);
                psPopup = await page.waitForEvent('popup', { timeout: 10000 }).catch(() => null);
                if (psPopup) console.log('✓ Process Selection popup opened after selectProcess()');
                break;
              }
            }
          }
          if (selectProcessCalled) break;
        }
      }
      if (selectProcessCalled && (!psPopup || psPopup.isClosed())) {
        console.log('  ⚠ selectProcess() did not produce a Process Selection popup; skipping fallback that would re-trigger it');
      }

      // 4. If it still didn't open, try the Current Process Step tab.
      if (!psPopup || psPopup.isClosed()) {
        psPopup = await this.openProcessSelectionFromCurrentStepTab(page);
      }

      if (psPopup && !psPopup.isClosed()) {
        psPopup.on('dialog', async (d: Dialog) => {
          const msg = d.message();
          this.lastDialogMessages.push(msg);
          console.log('PS popup dialog: "' + msg.substring(0, 200) + '"');
          try {
            if (d.type() === 'beforeunload') await d.dismiss();
            else if (d.type() === 'prompt') await d.accept(d.defaultValue());
            else await d.accept();
          } catch (_) {}
        });
        await psPopup.waitForLoadState('domcontentloaded', { timeout: this.timeouts.long15 }).catch(() => {});
        await psPopup.waitForTimeout(this.timeouts.medium);

        await this.selectAndSaveKycProcess(psPopup);
      } else {
        console.log('⚠ Process Selection popup not found');
      }

      // Capture CIF ID from the process-selection confirmation dialog or page text.
      if (!this._cifId) {
        for (const msg of this.lastDialogMessages.slice(-20)) {
          const id = extractCifId(msg);
          if (id) { this._cifId = id; console.log('✓ CIF ID captured from process dialog: ' + id); break; }
        }
      }
      if (!this._cifId) {
        for (const p of page.context().pages()) {
          if (p.isClosed()) continue;
          for (const f of p.frames()) {
            const id = await f.evaluate((args) => {
              const text = (document.body?.innerText || '').substring(0, 5000);
              for (const s of args.sources) { const m = text.match(new RegExp(s, 'i')); if (m) return m[1]; }
              return '';
            }, { sources: cifPatternSources }).catch(() => '');
            if (id) { this._cifId = id; console.log('✓ CIF ID from page after process save: ' + id); break; }
          }
          if (this._cifId) break;
        }
      }

      if (this._processSaveConfirmed) console.log('✓ Process Selection saved and confirmed');
      else console.log('⚠ Process Selection confirmation not received');
    } catch (e) { console.log('⚠ Process Selection error: ' + (e as Error).message?.substring(0, 200)); }
    await this.captureEvidence('Retail Process Selection - after', { cifId: this._cifId, processSaveConfirmed: this._processSaveConfirmed }).catch(() => {});
    await this.captureEvidence('Retail final state', { cifId: this._cifId, processSaveConfirmed: this._processSaveConfirmed }).catch(() => {});
  }

  // Open the process-selection popup by clicking the Current Process Step tab, then the window/icon link.
  private async openProcessSelectionFromCurrentStepTab(page: Page): Promise<Page | null> {
    let tabClicked = false;
    for (const f of page.frames()) {
      try {
        const clicked = await f.evaluate(() => {
          const selectors = ['a', 'span', 'div', 'td', 'li', 'button', 'input'];
          for (const sel of selectors) {
            for (const el of document.querySelectorAll(sel)) {
              const text = (el as HTMLElement).innerText?.trim() || (el as HTMLInputElement).value?.trim() || '';
              if (text === 'Current Process Step' || text.includes('Current Process Step')) {
                (el as HTMLElement).click();
                return `clicked ${sel}: "${text}"`;
              }
            }
          }
          return '';
        });
        if (clicked) { console.log(`\u2713 Current Process Step tab: ${clicked}`); tabClicked = true; break; }
      } catch (_) {}
    }
    if (!tabClicked) return null;
    await page.waitForTimeout(this.timeouts.short3).catch(() => {});

    // The process selection may appear inline after clicking the tab.
    for (const f of page.frames()) {
      try {
        const inline = await f.evaluate(() => /Process Selection|Selected Process Name|Suggested Process Name/i.test(document.body?.innerText || ''));
        if (inline) return page;
      } catch (_) {}
    }

    // Otherwise, click an icon/link that opens the process selection window.
    const winPromise = page.context().waitForEvent('page', { timeout: this.timeouts.long15 }).catch(() => null);
    let iconClicked = false;
    for (const f of page.frames()) {
      try {
        const clicked = await f.evaluate(() => {
          const controls = Array.from(document.querySelectorAll('a, img, input, button, span, div, td')) as HTMLElement[];
          for (const el of controls) {
            const title = (el.getAttribute('title') || '').toLowerCase();
            const onclick = (el.getAttribute('onclick') || '').toLowerCase();
            const text = (el.innerText || '').trim().toLowerCase();
            const val = ((el as HTMLInputElement).value || '').toLowerCase();
            if (title.includes('window') || title.includes('new') || onclick.includes('window.open') || onclick.includes('newwindow') || onclick.includes('selectprocess') || text.includes('process selection') || val.includes('process selection')) {
              el.click();
              return true;
            }
          }
          return false;
        });
        if (clicked) { console.log('\u2713 Process selection icon/link clicked'); iconClicked = true; break; }
      } catch (_) {}
    }

    if (!iconClicked) {
      console.log('  ⚠ No process selection icon/link found in Current Process Step tab');
    }

    const win = await winPromise;
    if (win && !win.isClosed()) {
      await win.waitForLoadState('domcontentloaded', { timeout: this.timeouts.long15 }).catch(() => {});
      return win;
    }

    // If no window opened, the form may be inline on the current page.
    return page;
  }

  // Select the KYC approval process in the process-selection popup and save it.
  private async selectAndSaveKycProcess(psPopup: Page): Promise<void> {
    const isWorkingPage = psPopup === this.workingPage;

    // Try to select the KYC process from any visible dropdown.
    const processName = ((this.TD as any).processName || (CRM_TEST_DATA as any).retail.modification?.processName || 'CIFCustomerKYCApproval');
    try {
      for (const f of psPopup.frames()) {
        let chosen = false;
        const selects = await f.locator('select').all().catch(() => []);
        for (const sel of selects) {
          if (chosen) break;
          const options = await sel.locator('option').all().catch(() => []);
          for (const opt of options) {
            const label = ((await opt.textContent().catch(() => '')) || '').trim();
            const value = ((await opt.getAttribute('value').catch(() => '')) || '').trim();
            if (/CIF\s*Customer\s*KYC\s*Approval|CIFCustomerKYCApproval/i.test(label) || /CIF\s*Customer\s*KYC\s*Approval|CIFCustomerKYCApproval/i.test(value)) {
              await sel.selectOption(value ? { value } : { label }, { timeout: 5000 }).catch(() => {});
              console.log(`\u2713 Selected process "${label}"`);
              chosen = true;
              break;
            }
          }
        }
      }
    } catch (_) {}

    // Wait for and click Save Process Selection.
    let saveReady = false;
    for (let i = 0; i < 10 && !saveReady; i++) {
      for (const f of psPopup.frames()) {
        const sb = f.locator('input[value*="Save Process Selection"]').first();
        if (await sb.isVisible({ timeout: 2000 }).catch(() => false)) { saveReady = true; break; }
      }
      if (!saveReady) await psPopup.waitForTimeout(this.timeouts.short);
    }

    let saveClicked = false;
    for (const f of psPopup.frames()) {
      const sb = f.locator('input[value*="Save Process Selection"]').first();
      if (await sb.isVisible({ timeout: 5000 }).catch(() => false)) {
        await sb.click(); saveClicked = true; console.log('\u2713 Clicked "Save Process Selection"'); break;
      }
    }
    if (!saveClicked) {
      for (const f of psPopup.frames()) {
        const c = await f.evaluate(() => { for (const btn of document.querySelectorAll('input[type="button"], input[type="submit"], button')) { const val = (btn.getAttribute('value') || btn.textContent || '').trim(); if (val.includes('Save Process Selection')) { (btn as HTMLElement).click(); return val; } } return ''; }).catch(() => '');
        if (c) { saveClicked = true; break; }
      }
    }

    for (let attempt = 0; attempt < 15 && !this._processSaveConfirmed; attempt++) {
      await psPopup.waitForTimeout(2000).catch(() => {});
      for (const msg of this.lastDialogMessages.slice(-10)) {
        if (msg.toLowerCase().includes('process was saved successfully') || msg.toLowerCase().includes('saved successfully')) {
          this._processSaveConfirmed = true; console.log('\u2713 CONFIRMED: "' + msg + '"'); break;
        }
      }
      if (this._processSaveConfirmed) break;
      if (psPopup.isClosed()) {
        for (const msg of this.lastDialogMessages.slice(-10)) { if (msg.toLowerCase().includes('saved successfully')) { this._processSaveConfirmed = true; break; } }
        break;
      }
    }

    if (!isWorkingPage && !psPopup.isClosed()) {
      try {
        for (const f of psPopup.frames()) { const closeBtn = f.locator('input[value="Close"]').first(); if (await closeBtn.isVisible({ timeout: 3000 }).catch(() => false)) { await closeBtn.click(); break; } }
        await psPopup.waitForTimeout(this.timeouts.short).catch(() => {});
        await this.safeClosePopup(psPopup, 5000);
      } catch (_) {}
    }
  }
}
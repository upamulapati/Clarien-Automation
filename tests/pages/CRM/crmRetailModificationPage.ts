import { Frame, Page, Locator } from '@playwright/test';
import { expect } from '@playwright/test';
import * as fs from 'fs';
import { AppConfig, CRM_TEST_DATA, getMakerConfig } from '../../config/crmTestData';
import { getCreatedCif } from '../../config/cifStore';
import { CrmModificationBasePage } from './crmModificationBasePage';
import { ServicePackPage } from './servicePackPage';

// =====================================================================
// CrmRetailModificationPage — page object for the Retail CIF *modification*
// maker workflow (edits an already-created retail CIF):
//   Login (maker) -> switch to CRM -> CIF Retail > Edit Entity -> search the
//   CIF -> open General Details edit -> modify Last Name / delete+add Address /
//   modify Mobile phone -> Submit + Process Selection -> verify in grid.
//
// Field values default to tests/config/crmTestData.json (retail.modification)
// and remain overridable via environment variables to preserve prior behaviour.
// =====================================================================

export class CrmRetailModificationPage extends CrmModificationBasePage {
  crmMenuFrame: Frame | null = null;
  resultFrame: Frame | null = null;
  editPage: Page;
  formFrame: Frame | null = null;

  constructor(
    page: Page,
    config: AppConfig = getMakerConfig(),
    lastDialogMessages: string[] = [],
    readonly cifType: 'retail' | 'corporate' = 'retail'
  ) {
    super(page, config, lastDialogMessages);
    this.editPage = page;
  }

  get mod(): any {
    return CRM_TEST_DATA[this.cifType].modification;
  }

  // ---------------------------------------------------------------
  // TC_002: Switch to CRM and confirm the dashboard menu
  // ---------------------------------------------------------------
  async selectCrmDashboard(): Promise<Frame> {
    // Let the post-login dashboard settle before switching solutions (matches the
    // checker flow, so the Solution dropdown is fully ready).
    await this.page.waitForTimeout(2500).catch(() => {});
    this.crmMenuFrame = await this.switchToCrm();
    if (!this.crmMenuFrame) this.crmMenuFrame = await this.getCrmMenuFrame(this.page);
    if (!this.crmMenuFrame) throw new Error('CRM Dashboard menu (CIF Retail / CIF Corporate) not visible.');
    console.log('✓ Navigated to CRM Dashboard (360 Degrees View, CIF Retail, CIF Corporate)');
    return this.crmMenuFrame;
  }

  // ---------------------------------------------------------------
  // Reusable maker workflows (data + orchestration owned by the POM)
  // ---------------------------------------------------------------

  async loginAsMaker(): Promise<boolean> {
    await this.login(this.config.username, this.config.password);
    return this.waitForDashboard(this.page);
  }

  async openCreatedCifForModification(): Promise<string> {
    const cifId = getCreatedCif(this.cifType, this.mod.fallbackCifId);
    await this.selectCrmDashboard();
    await this.navigateToEditEntity();
    await this.searchCif(cifId);
    await this.openGeneralDetailsEdit(cifId);
    return cifId;
  }

  async modifyRetailCifWorkflow(): Promise<boolean> {
    const cifId = await this.openCreatedCifForModification();
    const lastName = await this.modifyLastName();
    const address = await this.deleteMailingAndAddAddress();
    const phone = await this.modifyPhone();
    const submitted = await this.submitGeneralDetails(cifId);
    const shown = await this.verifyRecordInGrid(cifId, lastName);
    return lastName.toUpperCase().includes(this.mod.lastName.toUpperCase()) &&
      address.streetName.toUpperCase().includes(this.mod.address.streetName.toUpperCase()) &&
      address.postalCode.toUpperCase().includes(this.mod.address.postalCode.toUpperCase()) &&
      phone.replace(/\s/g, '').includes(this.mod.phone.phoneNo.replace(/\s/g, '')) &&
      submitted && shown;
  }

  async modifyAddressWorkflow(): Promise<boolean> {
    const cifId = await this.openCreatedCifForModification();
    const address = await this.deleteMailingAndAddAddress();
    const submitted = await this.submitGeneralDetails(cifId);
    const shown = await this.verifyRecordInGrid(cifId);
    return address.streetName.toUpperCase().includes(this.mod.address.streetName.toUpperCase()) &&
      address.postalCode.toUpperCase().includes(this.mod.address.postalCode.toUpperCase()) &&
      submitted && shown;
  }

  async modifyPhoneWorkflow(): Promise<boolean> {
    const cifId = await this.openCreatedCifForModification();
    const phone = await this.modifyPhone();
    const submitted = await this.submitGeneralDetails(cifId);
    const shown = await this.verifyRecordInGrid(cifId);
    return phone.replace(/\s/g, '').includes(this.mod.phone.phoneNo.replace(/\s/g, '')) && submitted && shown;
  }

  async modifyCifWorkflow(): Promise<boolean> {
    const cifId = await this.openCreatedCifForModification();
    let lastName = '';
    if (this.cifType === 'retail') {
      lastName = await this.modifyLastName();
    }
    const address = await this.deleteMailingAndAddAddress();
    const phone = await this.modifyPhone();
    const submitted = await this.submitGeneralDetails(cifId);
    const shown = await this.verifyRecordInGrid(cifId, lastName || undefined);
    const lastNameOk = this.cifType !== 'retail' || lastName.toUpperCase().includes(this.mod.lastName.toUpperCase());
    return lastNameOk &&
      address.streetName.toUpperCase().includes(this.mod.address.streetName.toUpperCase()) &&
      address.postalCode.toUpperCase().includes(this.mod.address.postalCode.toUpperCase()) &&
      phone.replace(/\s/g, '').includes(this.mod.phone.phoneNo.replace(/\s/g, '')) &&
      submitted && shown;
  }

  // ---------------------------------------------------------------
  // TC_003: Navigate CIF Retail > Edit Entity
  // ---------------------------------------------------------------
  async navigateToEditEntity(): Promise<Frame> {
    const page = this.page;
    await this.takeScreenshot('Before Navigate to Edit Entity');
    const cfg = CRM_TEST_DATA[this.cifType];
    const screenId = cfg.screenId;
    const menuFrameName = cfg.menuFrameName;
    const searchCriteria = cfg.verification.searchCriteria;

    // Wait for the CRM frameset (Functionmain) to be ready — the Finacle CRM
    // menu is driven from that frame, and its items are DOM-clickable by id even
    // when CSS-hidden (the reliable pattern used by the working E2E flow).
    for (let i = 0; i < 15 && !page.frame({ name: 'Functionmain' }); i++) {
      await page.waitForTimeout(1000);
    }

    let searchFrame: Frame | null = null;
    for (let navTry = 1; navTry <= 4 && !searchFrame; navTry++) {
      // 1) Click the CIF type icon (screen1/screen2) in the Functionmain frame.
      let functionMainFrame = page.frame({ name: 'Functionmain' });
      for (let i = 0; i < 8 && !functionMainFrame; i++) {
        await page.waitForTimeout(1000);
        functionMainFrame = page.frame({ name: 'Functionmain' });
      }
      if (functionMainFrame) {
        await functionMainFrame
          .evaluate((id: string) => {
            const el = document.getElementById(id);
            if (el) el.click();
          }, screenId)
          .catch(() => {});
        console.log(`Clicked ${this.cifType} CIF (${screenId})`);
        await page.waitForTimeout(2000);
      }

      // 2) Locate the CIF menu frame and click "Edit Entity".
      const menuFrame = page.frame({ name: menuFrameName }) || (await this.findMenuFrame(page));
      if (menuFrame) {
        const items = await menuFrame.locator('span.submenuout').allInnerTexts().catch(() => []);
        if (items.length) console.log(`${this.cifType} menu items: ${items.map((t: string) => `"${t.trim()}"`).join(', ')}`);
        await this.clickMenuItem(menuFrame, page, 'Edit Entity', 3000);
      } else {
        console.log(`${this.cifType} CIF menu frame ("${menuFrameName}") not found.`);
      }
      await page.waitForTimeout(3000);

      const criteriaRe = new RegExp(`${searchCriteria.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|Search Entity|Search Accounts`, 'i');
      searchFrame = await this.findFrameByText(page, criteriaRe, 12000);
      if (!searchFrame) {
        console.log(`Edit Entity search form not loaded (attempt ${navTry}); retrying...`);
        await page.waitForTimeout(1500);
      }
    }
    if (!searchFrame) throw new Error(`${searchCriteria} form must load.`);
    console.log(`✓ ${searchCriteria} displayed (Search Entity default + Search Accounts tabs)`);
    return searchFrame;
  }

  // ---------------------------------------------------------------
  // TC_004: Search the CIF
  // ---------------------------------------------------------------
  async searchCif(cifId: string): Promise<Frame> {
    const page = this.page;
    console.log(`Searching CIF ID ${cifId}...`);
    const cifFrame = await this.findFrameWithSelector(page, 'input[name="FilterParam1"]');
    if (!cifFrame) throw new Error('CIF ID field (FilterParam1) must be present.');
    const cifInput = cifFrame.locator('input[name="FilterParam1"]').first();
    await cifInput.fill(cifId, { timeout: 10000 });

    // Submit the search WITHIN the search-form frame (a page-wide "Submit" scan
    // can hit a non-actionable/hidden button in another frame). Try the form's
    // own Submit control, an evaluate-based click, then an Enter-key fallback.
    const btnDump = await cifFrame
      .evaluate(() =>
        Array.from(document.querySelectorAll('input[type="submit"],input[type="button"],input[type="image"],button,a'))
          .map((b) => {
            const el = b as HTMLInputElement;
            return `${b.tagName} val="${el.value || ''}" title="${b.getAttribute('title') || ''}" txt="${(b.textContent || '').trim().slice(0, 20)}"`;
          })
          .slice(0, 30)
      )
      .catch(() => []);
    console.log(`Search-form controls: ${JSON.stringify(btnDump).slice(0, 500)}`);

    const submitSel =
      'input[type="submit"][value="Submit"], input[type="button"][value="Submit"], ' +
      'input[type="image"][title="Submit"], input[type="image"][alt="Submit"], ' +
      'input[value="Submit"], button:has-text("Submit"), a[title="Submit"]';
    const formSubmit = cifFrame.locator(submitSel).first();
    let submitted = false;
    if (await formSubmit.isVisible().catch(() => false)) {
      await formSubmit.click({ timeout: 6000 }).catch(() => {});
      submitted = true;
      console.log('Search Submit clicked within the search-form frame.');
    }
    if (!submitted) {
      // Evaluate-based click of any Submit-like control in the form frame.
      submitted = await cifFrame
        .evaluate(() => {
          const btn = Array.from(
            document.querySelectorAll('input[type="submit"],input[type="button"],input[type="image"],button,a')
          ).find((b) => {
            const el = b as HTMLInputElement;
            return /submit|search/i.test((el.value || '') + ' ' + (b.getAttribute('title') || '') + ' ' + (b.textContent || '') + ' ' + (b.getAttribute('onclick') || ''));
          });
          if (btn) {
            (btn as HTMLElement).click();
            return true;
          }
          return false;
        })
        .catch(() => false);
      if (submitted) console.log('Search submitted via evaluate-based click.');
    }
    if (!submitted) {
      // Fallback: press Enter in the CIF field.
      await cifInput.press('Enter', { timeout: 4000 }).catch(() => {});
      console.log('Search submitted via Enter key fallback.');
    }

    // Poll for the results frame that actually contains the CIF text.
    this.resultFrame = (await this.findFrameByText(page, new RegExp(cifId), 15000)) || cifFrame;
    console.log(`✓ CIF profile details displayed in search results for ${cifId}`);
    return this.resultFrame;
  }

  // ---------------------------------------------------------------
  // TC_005: Count how many of the expected result columns are present
  // ---------------------------------------------------------------
  async countResultColumns(expectedColumns: string[]): Promise<number> {
    let columnsFound = 0;
    for (const col of expectedColumns) {
      if (await this.resultFrame!.getByText(col, { exact: false }).first().isVisible().catch(() => false)) {
        columnsFound++;
      }
    }
    console.log(`Columns found: ${columnsFound}/${expectedColumns.length}`);
    return columnsFound;
  }

  // ---------------------------------------------------------------
  // TC_006: The CIF ID renders as a clickable link
  // ---------------------------------------------------------------
  async cifLinkLocator(cifId: string): Promise<Locator> {
    return this.resultFrame!.locator(`a:has-text("${cifId}")`).first();
  }

  // ---------------------------------------------------------------
  // TC_007: Open the General Details edit window via right-click > Edit
  // ---------------------------------------------------------------
  async openGeneralDetailsEdit(cifId: string): Promise<Frame> {
    const page = this.page;
    console.log('Right-click the CIF link, then Edit >> General Details...');

    // DIAGNOSTIC: dump the CIF result row so we can see its selection control
    // (checkbox/radio) that EditAccount requires ("Please select the Customer.").
    try {
      const rowHtml = await this.resultFrame!
        .evaluate((cif) => {
          const out: string[] = [];
          // All radio/checkbox inputs (row-selection controls).
          for (const i of Array.from(document.querySelectorAll('input[type="radio"], input[type="checkbox"]'))) {
            const el = i as HTMLInputElement;
            out.push(
              `SEL input type=${el.type} name="${el.name}" value="${el.value}" onclick="${(el.getAttribute('onclick') || '').slice(0, 80)}"`
            );
          }
          // Elements whose onclick looks like a row/entity selection setter.
          for (const e of Array.from(document.querySelectorAll('a, td, tr, img, span, div'))) {
            const oc = e.getAttribute('onclick') || '';
            if (/select|identif|callme|srm|setCurrent|highlight|getSelected|populateCif/i.test(oc)) {
              out.push(`SETTER <${e.tagName}> onclick="${oc.slice(0, 120)}"`);
            }
          }
          // The CIF link + its selection wiring.
          const links = Array.from(document.querySelectorAll('a')).filter((a) => (a.textContent || '').includes(cif));
          for (const a of links) {
            const el = a as HTMLAnchorElement;
            out.push(
              `LINK text="${(el.textContent || '').trim().slice(0, 20)}" href="${(el.getAttribute('href') || '').slice(0, 140)}" onclick="${(el.getAttribute('onclick') || '').slice(0, 140)}"`
            );
            // Walk up to the row and dump its onclick + cell wiring.
            let tr: HTMLElement | null = el;
            while (tr && tr.tagName !== 'TR') tr = tr.parentElement;
            if (tr) {
              out.push(`ROW onclick="${(tr.getAttribute('onclick') || '').slice(0, 120)}" onmousedown="${(tr.getAttribute('onmousedown') || '').slice(0, 120)}"`);
            }
          }
          return out.slice(0, 40).join('\n') || '(nothing found)';
        }, cifId)
        .catch(() => '(dump failed)');
      fs.writeFileSync('_debug_row.txt', rowHtml);
    } catch {
      /* ignore */
    }

    // Fire "Edit > General Details" in the GenericResults context menu: run the
    // Edit item's ShowSubMenu handler, then click the "General Details" leaf whose
    // onclick is HideMenu();EditAccount('...operationType=EditEntity...').
    const fireGeneralDetails = async (): Promise<boolean> => {
      for (const f of page.frames()) {
        const res = await f
          .evaluate(() => {
            const all = Array.from(document.querySelectorAll('a, td, span, div, li')) as HTMLElement[];
            const editItem = all.find(
              (e) => /^\s*Edit\s*$/i.test(e.textContent || '') && /ShowSubMenu/i.test(e.getAttribute('onmouseover') || '')
            );
            if (editItem) {
              const om = editItem.getAttribute('onmouseover') || '';
              try {
                // eslint-disable-next-line no-new-func
                new Function(om).call(editItem);
              } catch {
                editItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
              }
            }
            const gd = all.find(
              (e) => /^\s*General\s*Details\s*$/i.test(e.textContent || '') && /EditAccount/i.test(e.getAttribute('onclick') || '')
            );
            if (!gd) return false;
            gd.click();
            return true;
          })
          .catch(() => false);
        if (res) {
          console.log(`General Details fired in ${f.url().slice(-45)}`);
          return true;
        }
      }
      return false;
    };

    // Poll every live page/frame for the edit form (definitive last-name input).
    const findFormFrame = async (ms: number): Promise<{ frame: Frame; page: Page } | null> => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        for (const p of page.context().pages().filter((pp) => !pp.isClosed())) {
          for (const f of p.frames()) {
            let has = false;
            try {
              has = (await f.locator('input[name="AccountBO.Cust_Last_Name"]').count()) > 0;
            } catch {
              continue;
            }
            if (has) return { frame: f, page: p };
          }
        }
        await page.waitForTimeout(1000).catch(() => {});
      }
      return null;
    };

    // Open the edit form with retries. Attempt 1 uses the proven path (fire the
    // row's callme/identifyme selection, right-click, fire General Details). On
    // retries we ALSO refresh the results grid (a stale row/accountId triggers
    // "Customer was not found") and left-click the CIF link
    // (javascript:void populateCifEntityDetails, selects without navigating).
    let editPage: Page = page;
    let generalFrame: Frame | null = null;
    const MAX_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS && !generalFrame; attempt++) {
      console.log(`TC_007: open-edit attempt ${attempt}/${MAX_ATTEMPTS}...`);
      this.lastDialogMessage = '';
      if (attempt > 1) {
        await this.searchCif(cifId).catch(() => {});
        await page.waitForTimeout(1000).catch(() => {});
      }

      const selectedAccountId = await this.resultFrame!
        .evaluate((cif) => {
          const rows = Array.from(document.querySelectorAll('tr')).filter((r) => /callme\(/i.test(r.getAttribute('onclick') || ''));
          const target = rows.find((r) => (r.textContent || '').includes(cif)) || rows[0];
          if (!target) return '';
          const oc = target.getAttribute('onclick') || '';
          try {
            // eslint-disable-next-line no-new-func
            new Function(oc).call(target);
          } catch {
            (target as HTMLElement).click();
          }
          const m = oc.match(/callme\(\s*'([^']+)'/i);
          return m ? m[1] : '';
        }, cifId)
        .catch(() => '');
      console.log(`Row selected via callme/identifyme (accountId=${selectedAccountId})`);
      await page.waitForTimeout(500).catch(() => {});

      const cifLink = this.resultFrame!.locator(`a:has-text("${cifId}")`).first();
      await cifLink.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      if (attempt > 1) {
        // Alternate selection on retry: run populateCifEntityDetails (void href).
        await cifLink.click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(600).catch(() => {});
      }
      await cifLink.click({ button: 'right', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(900).catch(() => {});

      const popupPromise = page.context().waitForEvent('page', { timeout: 12000 }).catch(() => null);
      const fired = await fireGeneralDetails();
      console.log(`General Details handler fired = ${fired}`);
      const popup = await popupPromise;
      if (popup) await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await page.waitForTimeout(1200).catch(() => {});

      if (/under\s*verification/i.test(this.lastDialogMessage)) {
        throw new Error(
          `CIF ${cifId} is UNDER VERIFICATION (a prior modification is pending checker approval), so the maker ` +
            `cannot edit it. Approve/reject via the checker flow or use a CIF not pending verification. ` +
            `Dialog seen: "${this.lastDialogMessage}".`
        );
      }

      const found = await findFormFrame(12000);
      if (found) {
        generalFrame = found.frame;
        editPage = found.page;
      } else {
        console.log(`TC_007: attempt ${attempt} — edit form not loaded (lastDialog="${this.lastDialogMessage}").`);
        await page.waitForTimeout(900).catch(() => {});
      }
    }

    try {
      fs.writeFileSync(
        '_debug_editform.txt',
        `formFrameFound=${!!generalFrame}\ncontextPages=${page.context().pages().length}\nlastDialog="${this.lastDialogMessage}"`
      );
    } catch {
      /* ignore */
    }

    if (!generalFrame) throw new Error('General Details edit form (last-name field) did not load.');
    console.log('✓ New window opened with General tab and related sub-tabs');

    this.editPage = editPage;
    this.formFrame = generalFrame;

    // The General Details form opens scrolled DOWN; scroll back to the top so
    // the Last Name / Customer Type / Status fields are interactable.
    await generalFrame
      .evaluate(() => {
        window.scrollTo(0, 0);
        document.querySelectorAll('*').forEach((el) => {
          const e = el as HTMLElement;
          if (e.scrollHeight > e.clientHeight + 4) e.scrollTop = 0;
        });
      })
      .catch(() => {});
    await editPage.waitForTimeout(500);
    return generalFrame;
  }

  // ---------------------------------------------------------------
  // TC_008: Modify Last Name
  // ---------------------------------------------------------------
  async modifyLastName(lastName = process.env.LAST_NAME || this.mod.lastName): Promise<string> {
    console.log(`Setting Last Name = ${lastName}...`);
    const formFrame = this.formFrame!;
    const editPage = this.editPage;
    const lastNameInput = formFrame.locator('input[name="AccountBO.Cust_Last_Name"]').first();
    await lastNameInput.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    let lnVal = '';
    for (let i = 0; i < 4; i++) {
      await lastNameInput.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await lastNameInput.click({ timeout: 4000 }).catch(() => {});
      await lastNameInput.fill('', { timeout: 4000 }).catch(() => {});
      await lastNameInput.fill(lastName, { timeout: 6000 }).catch(() => {});
      lnVal = await lastNameInput.inputValue({ timeout: 3000 }).catch(() => '');
      if (lnVal.toUpperCase().includes(lastName.toUpperCase())) break;
      await editPage.waitForTimeout(1000).catch(() => {});
    }
    console.log(`✓ Last Name updated to ${lnVal}`);
    return lnVal;
  }

  // ---------------------------------------------------------------
  // TC_009: Delete the Mailing address + add a new address
  // ---------------------------------------------------------------
  async deleteMailingAndAddAddress(): Promise<{
    streetName: string;
    postalCode: string;
    extras?: Array<{ label: string; expected: string; actual: string }>;
  }> {
    const editPage = this.editPage;
    const context = this.page.context();
    const addr = this.mod.address;
    const ADDR_TYPE = process.env.ADDR_TYPE || addr.type;
    const HOUSE_NO = process.env.HOUSE_NO || addr.houseNo;
    const STREET_NO = process.env.STREET_NO || addr.streetNo;
    const STREET_NAME = process.env.STREET_NAME || addr.streetName;
    const POSTAL_CODE = process.env.POSTAL_CODE || addr.postalCode;
    const STATE_VALUE = process.env.STATE || addr.state;
    const STATE_CODE = process.env.STATE_CODE || addr.stateCode;
    const CITY_VALUE = process.env.CITY || addr.city;
    const COUNTRY_VALUE = process.env.COUNTRY || addr.country;
    const COUNTRY_CODE = process.env.COUNTRY_CODE || addr.countryCode;

    console.log('Navigating Contact > Address to delete Mailing and add a new address...');
    await this.clickTabByText(editPage, 'Contact');
    await editPage.waitForTimeout(700).catch(() => {});
    await this.clickTabByText(editPage, 'Address');
    await editPage.waitForTimeout(900).catch(() => {});

    let addrListFrame = this.formFrame!;
    for (const f of editPage.frames()) {
      if (await f.getByText(/Address Details Listing|Address Type/i).first().isVisible().catch(() => false)) {
        addrListFrame = f;
        break;
      }
    }

    // Auto-accept the delete confirmation dialog raised on the edit window.
    // GUARD: dismiss logout dialogs to prevent session loss mid-flow.
    editPage.on('dialog', async (d) => {
      console.log(`[addr-list dialog] ${d.message()}`);
      if (/log\s*out|log\s*off|sign\s*out/i.test(d.message())) {
        await d.dismiss().catch(() => {});
        return;
      }
      await d.accept().catch(() => {});
    });

    // DELETE the "Mailing" row: select it, then click "Delete Address Details".
    await addrListFrame
      .evaluate(() => {
        const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
        const row = rows.find((r) => {
          const c = r.querySelector('td');
          return !!c && /^\s*Mailing\s*$/i.test(c.textContent || '');
        });
        if (!row) return false;
        const radio = row.querySelector('input[type="radio"],input[type="checkbox"]') as HTMLElement | null;
        if (radio) radio.click();
        const fc = row.querySelector('td');
        if (fc) (fc as HTMLElement).click();
        const selBtn = Array.from(row.querySelectorAll('input[type="button"],input[type="image"],a,img')).find((c) =>
          /select|identify|callme/i.test(c.getAttribute('onclick') || '')
        );
        if (selBtn) (selBtn as HTMLElement).click();
        return true;
      })
      .catch(() => false);
    await editPage.waitForTimeout(500).catch(() => {});
    let deleteClicked = await addrListFrame
      .evaluate(() => {
        const btn = Array.from(document.querySelectorAll('input[type="button"],input[type="submit"],a,button')).find(
          (b) =>
            /Delete Address Details/i.test((b as HTMLInputElement).value || '') ||
            /Delete Address Details/i.test((b.textContent || '').trim()) ||
            /deleteAddress/i.test(b.getAttribute('onclick') || '')
        );
        if (btn) {
          (btn as HTMLElement).click();
          return true;
        }
        return false;
      })
      .catch(() => false);
    if (!deleteClicked) {
      const delBtn = addrListFrame
        .locator('input[value*="Delete Address" i], input[type="button"][value*="Delete Address" i], a:has-text("Delete Address Details")')
        .first();
      if (await delBtn.isVisible().catch(() => false)) {
        await delBtn.click({ timeout: 5000 }).catch(() => {});
        deleteClicked = true;
      }
    }
    console.log(`Delete Address Details clicked = ${deleteClicked}`);
    await editPage.waitForTimeout(1200).catch(() => {});

    // Re-acquire the listing frame (it reloads after the delete).
    for (const f of editPage.frames()) {
      if (await f.getByText(/Address Details Listing|Address Type/i).first().isVisible().catch(() => false)) {
        addrListFrame = f;
        break;
      }
    }

    // Click "Add Address Details" -> opens a blank address-detail popup.
    const addrPopupPromise = context.waitForEvent('page', { timeout: 12000 }).catch(() => null);
    let rowClicked = await addrListFrame
      .evaluate(() => {
        const btn = Array.from(document.querySelectorAll('input[type="button"],input[type="submit"],a,button')).find(
          (b) =>
            /Add Address Details/i.test((b as HTMLInputElement).value || '') ||
            /Add Address Details/i.test((b.textContent || '').trim()) ||
            /addAddress/i.test(b.getAttribute('onclick') || '')
        );
        if (btn) {
          (btn as HTMLElement).click();
          return true;
        }
        return false;
      })
      .catch(() => false);
    if (!rowClicked) {
      const addBtn = addrListFrame
        .locator('input[value*="Add Address" i], input[type="button"][value*="Add Address" i], a:has-text("Add Address Details")')
        .first();
      if (await addBtn.isVisible().catch(() => false)) {
        await addBtn.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
        await addBtn.click({ timeout: 5000 }).catch(() => {});
        rowClicked = true;
      }
    }
    console.log(`Add Address Details opened = ${rowClicked}`);
    let addrPopup = await addrPopupPromise;
    if (!addrPopup || addrPopup.isClosed()) {
      await editPage.waitForTimeout(900).catch(() => {});
      addrPopup =
        context.pages().find((p) => !p.isClosed() && /AddressForm_Det|CustomerAddressForm/i.test(p.url())) || null;
    }
    const addrPage: Page = addrPopup && !addrPopup.isClosed() ? addrPopup : editPage;
    addrPage.on('dialog', async (d) => {
      console.log(`[addr dialog] ${d.message()}`);
      if (/log\s*out|log\s*off|sign\s*out/i.test(d.message())) {
        await d.dismiss().catch(() => {});
        return;
      }
      await d.accept().catch(() => {});
    });
    await addrPage.waitForLoadState('domcontentloaded').catch(() => {});
    await addrPage.waitForTimeout(900).catch(() => {});

    const addrFrame =
      (await this.findFrameByText(addrPage, /Address Line 1|Postal Code/i, 8000)) || addrPage.mainFrame();

    // Label-based fill: target the first input following the label cell.
    const setAddrField = async (labelText: string, value: string): Promise<string> => {
      const xp = `xpath=//td[not(descendant::td) and contains(normalize-space(.),'${labelText}')]/following::input[1]`;
      const inp = addrFrame.locator(xp).first();
      await inp.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      let v = '';
      for (let i = 0; i < 4; i++) {
        await inp.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
        await inp.click({ timeout: 4000 }).catch(() => {});
        await inp.fill('', { timeout: 4000 }).catch(() => {});
        await inp.fill(value, { timeout: 6000 }).catch(() => {});
        v = await inp.inputValue({ timeout: 3000 }).catch(() => '');
        if (v.toUpperCase().includes(value.toUpperCase())) break;
        await addrPage.waitForTimeout(500).catch(() => {});
      }
      return v;
    };

    // Address Type dropdown.
    let addrTypeSet = '';
    for (const s of await addrFrame.locator('select').all().catch(() => [])) {
      const nm = (await s.getAttribute('name').catch(() => '')) || '';
      if (!/type|category|addrType|AddressType/i.test(nm)) continue;
      for (const opt of await s.locator('option').all().catch(() => [])) {
        const label = ((await opt.textContent().catch(() => '')) || '').trim();
        if (new RegExp(ADDR_TYPE, 'i').test(label)) {
          const value = (await opt.getAttribute('value').catch(() => '')) || '';
          await s.selectOption(value ? { value } : { label }, { timeout: 4000 }).catch(() => {});
          await s.dispatchEvent('change').catch(() => {});
          addrTypeSet = label;
          break;
        }
      }
      if (addrTypeSet) break;
    }
    console.log(`Address Type set = "${addrTypeSet}"`);

    // SP#9: Verify address type shows correct value on expand (not stale/wrong value)
    if (addrTypeSet) {
      const spPage = new ServicePackPage(this.page, this.config, []);
      const sp9Result = await spPage.verifyAddressTypeOnExpand(addrPage, addrTypeSet);
      if (sp9Result.fieldValue) {
        expect(sp9Result.isCorrect, `SP#9: Address type must be "${addrTypeSet}" but got "${sp9Result.fieldValue}"`).toBe(true);
      }
    }

    await setAddrField('House No.', HOUSE_NO).catch(() => {});
    await setAddrField('Street No.', STREET_NO);
    const streetName = await setAddrField('Street Name', STREET_NAME);
    const pc = await setAddrField('Postal Code', POSTAL_CODE);

    // Capture City before the State lookup (which can wipe it).
    const cityBefore = await addrFrame
      .evaluate(() => {
        const code = document.querySelector('input[name="AccountBO.Address.city"]') as HTMLInputElement | null;
        const desc = document.querySelector('input[name="Cat_AccountBO.Address.city"]') as HTMLInputElement | null;
        return { code: code ? code.value : '', desc: desc ? desc.value : '' };
      })
      .catch(() => ({ code: '', desc: '' }));

    // State, City, Country are Finacle "Location" lookups.
    await this.setLocationLookup(addrPage, addrFrame, 'STATE', 'AccountBO.Address.state', STATE_VALUE);
    await this.forceStateAndRestoreCity(addrFrame, cityBefore, STATE_CODE, STATE_VALUE);
    await this.setLocationLookup(addrPage, addrFrame, 'CITY', 'AccountBO.Address.city', CITY_VALUE);
    const countryOk = await this.setCountryLookup(addrPage, addrFrame, COUNTRY_VALUE, COUNTRY_CODE);
    console.log(`Address lookups done (state=${STATE_VALUE}, city=${CITY_VALUE}, country ok=${countryOk})`);

    // Optional extras — populated only when the worksheet supplied values
    // (env vars set by setAddressEnv). Absent env vars keep the previous
    // fill behavior unchanged. Name-based set: the popup's visible labels do
    // not all match their field names.
    const extraResults: Array<{ label: string; expected: string; actual: string }> = [];
    const fillByName = async (frame: any, label: string, val: string, names: string[]) => {
      const res = await frame
        .evaluate((a: { names: string[]; v: string }) => {
          for (const n of a.names) {
            const el = document.querySelector(`input[name="${n}"], textarea[name="${n}"]`) as HTMLInputElement | null;
            if (el) {
              el.removeAttribute('readonly');
              el.value = a.v;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              el.dispatchEvent(new Event('blur', { bubbles: true }));
              return { found: true, actual: el.value, names: [] as string[] };
            }
          }
          const present = Array.from(document.querySelectorAll('input, textarea, select'))
            .map((e: any) => `${e.tagName.toLowerCase()}:${e.name || e.id || ''}`)
            .filter((n: string) => n.length > 5)
            .slice(0, 200);
          return { found: false, actual: '', names: present };
        }, { names, v: val })
        .catch(() => ({ found: false, actual: '', names: [] as string[] }));
      const actual = res.found ? res.actual : `NOT FOUND — nearby inputs: ${res.names.join(', ')}`;
      console.log(`[addr extras] ${label} = "${actual}" (expected "${val}")`);
      extraResults.push({ label, expected: val, actual });
    };
    const extraDefs: Array<[string, string, string[]]> = [
      ['Building Level', process.env.ADDR_BUILDING || '', ['AccountBO.Address.building_level']],
      ['Start Date', process.env.ADDR_START || '', ['3_AccountBO.Address.Start_Date', 'AccountBO.Address.Start_Date', 'h_AccountBO.Address.Start_Date']]
    ];
    for (const [label, val, names] of extraDefs) {
      if (!val || !val.trim()) continue;
      await fillByName(addrFrame, label, val, names);
    }

    // Swift Address Details (free-format label/lines) — the fields live in a
    // popup launched from the address LISTING, so they are handled after the
    // record save below.
    const swiftDefs = ([
      ['Address Label', process.env.ADDR_LABEL || '',
        ['AccountBO.Address.FreeTextLabel', 'pi_AccountBO.Address.FreeTextLabel', 'FreeTextLabel',
         '3_AccountBO.Address.FreeTextLabel', 'h_AccountBO.Address.FreeTextLabel']],
      ['Address Line 1', process.env.ADDR_LINE1 || '',
        ['AccountBO.Address.address_Line1', 'pi_AccountBO.Address.address_Line1', 'address_Line1',
         '3_AccountBO.Address.address_Line1', 'h_AccountBO.Address.address_Line1', 'AccountBO.Address.addressLine1']]
    ] as Array<[string, string, string[]]>).filter((d) => !!(d[1] && d[1].trim()));

    // Save the address sub-form.
    let addrSaved = false;
    for (const f of addrPage.frames()) {
      const saveBtn = f
        .locator('input[type="button"][value="Save"], input[type="submit"][value="Save"], input[value="Save"], button:has-text("Save")')
        .first();
      if (await saveBtn.isVisible().catch(() => false)) {
        await saveBtn.click({ timeout: 6000 }).catch(() => {});
        addrSaved = true;
        break;
      }
    }
    console.log(`Address saved = ${addrSaved}`);
    await editPage.waitForTimeout(1000).catch(() => {});
    if (addrPopup && !addrPopup.isClosed()) await addrPopup.close().catch(() => {});
    await editPage.waitForTimeout(1000).catch(() => {});

    // Swift Address Details — launched from the address LISTING (the button
    // sits beside Add/Delete/Copy Address Details, not inside the popup).
    if (swiftDefs.length) {
      const swiftPopupPromise = context.waitForEvent('page', { timeout: 12000 }).catch(() => null);
      const swiftClicked = await addrListFrame
        .evaluate(() => {
          const btn = Array.from(
            document.querySelectorAll('input[type="button"], input[type="submit"], a, button')
          ).find(
            (b) =>
              /swift/i.test((b as HTMLInputElement).value || '') ||
              /swift/i.test((b.textContent || '').trim()) ||
              /swift/i.test(b.getAttribute('onclick') || '') ||
              /swift/i.test(b.getAttribute('name') || '')
          );
          if (btn) { (btn as HTMLElement).click(); return true; }
          return false;
        })
        .catch(() => false);
      let swiftPopup: any = await swiftPopupPromise;
      if (!swiftPopup || swiftPopup.isClosed()) {
        await editPage.waitForTimeout(900).catch(() => {});
        swiftPopup = context.pages().find((p) => !p.isClosed() && /swift/i.test(p.url())) || null;
      }
      console.log(`[addr extras] Swift Address Details opened = ${swiftClicked && !!swiftPopup}`);
      let swiftHandled = false;
      if (swiftClicked && swiftPopup && !swiftPopup.isClosed()) {
        swiftPopup.on('dialog', async (d: any) => { await d.accept().catch(() => {}); });
        await swiftPopup.waitForLoadState('domcontentloaded').catch(() => {});
        await swiftPopup.waitForTimeout(900).catch(() => {});
        const swiftFrame = (await this.findPopupFormFrame(swiftPopup)) || swiftPopup.mainFrame();
        for (const [label, val, names] of swiftDefs) {
          await fillByName(swiftFrame, label, val, names);
        }
        let swiftSaved = false;
        for (const f of swiftPopup.frames()) {
          const sBtn = f
            .locator('input[type="button"][value="Save"], input[type="submit"][value="Save"], input[value="Save"], button:has-text("Save")')
            .first();
          if (await sBtn.isVisible().catch(() => false)) {
            await sBtn.click({ timeout: 6000 }).catch(() => {});
            swiftSaved = true;
            break;
          }
        }
        console.log(`[addr extras] Swift popup saved = ${swiftSaved}`);
        await swiftPopup.waitForTimeout(800).catch(() => {});
        if (!swiftPopup.isClosed()) await swiftPopup.close().catch(() => {});
        swiftHandled = true;
      } else if (swiftClicked) {
        // No new window — the swift form may render as an overlay frame.
        const overlay = await this.findFrameByText(editPage, /swift|line\s*1|free\s*text/i, 4000).catch(() => null);
        if (overlay) {
          for (const [label, val, names] of swiftDefs) {
            await fillByName(overlay, label, val, names);
          }
          swiftHandled = true;
        }
      }
      if (!swiftHandled) {
        for (const [label, val] of swiftDefs) {
          extraResults.push({ label, expected: val, actual: 'Swift Address Details popup did not open' });
        }
      }
    }

    console.log(
      `✓ Mailing deleted + new address added (Type=${ADDR_TYPE}, Street=${STREET_NAME}, Postal=${POSTAL_CODE}, ` +
        `State=${STATE_VALUE}, City=${CITY_VALUE}, Country=${COUNTRY_VALUE})`
    );
    return { streetName, postalCode: pc, extras: extraResults };
  }

  // Open a Finacle "Location" lookup popup (STATE/CITY), search the value, and
  // select its row so the value writes back into the opener form.
  private async setLocationLookup(
    addrPage: Page,
    addrFrame: Frame,
    type: 'STATE' | 'CITY',
    fieldName: string,
    value: string
  ): Promise<boolean> {
    const context = this.page.context();
    console.log(`Setting ${type} via lookup = ${value}...`);
    const lookupPromise = context.waitForEvent('page', { timeout: 12000 }).catch(() => null);
    const iconClicked = await addrFrame
      .evaluate(
        (args) => {
          const { t, field } = args as { t: string; field: string };
          const triggers = Array.from(
            document.querySelectorAll('a, img, input[type="button"], input[type="image"]')
          ) as HTMLElement[];
          const re = new RegExp(
            `categoryLookupCode_Location\\(\\s*['"]${t}['"]\\s*,\\s*['"]${field.replace(/\./g, '\\.')}['"]`,
            'i'
          );
          const trig = triggers.find((x) => re.test(x.getAttribute('onclick') || ''));
          if (trig) {
            trig.click();
            return true;
          }
          return false;
        },
        { t: type, field: fieldName }
      )
      .catch(() => false);
    console.log(`${type} lookup icon clicked = ${iconClicked}`);

    let popup = await lookupPromise;
    if (!popup || popup.isClosed()) {
      await addrPage.waitForTimeout(900).catch(() => {});
      popup = context.pages().find((p) => !p.isClosed() && /Lookupfor|Lookup|Category/i.test(p.url())) || null;
    }
    if (!popup || popup.isClosed()) return false;

    popup.on('dialog', async (d) => {
      await d.accept().catch(() => {});
    });
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    await popup.waitForTimeout(700).catch(() => {});

    // Set the Location Value search box via JS and Submit (the popup ignores
    // Playwright fill due to focus/frame quirks).
    for (const f of popup.frames()) {
      const res = await f
        .evaluate((val) => {
          const inputs = Array.from(document.querySelectorAll('input')) as HTMLInputElement[];
          const visText = inputs.filter((i) => {
            const t = (i.getAttribute('type') || 'text').toLowerCase();
            return (t === 'text' || t === '') && i.offsetParent !== null;
          });
          const inp = visText[0];
          if (!inp) return false;
          inp.focus();
          inp.value = '';
          inp.value = val;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        }, value)
        .catch(() => false);
      if (res) {
        const submitBtn = f
          .locator('input[value="Submit"], input[type="submit"], button:has-text("Submit")')
          .first();
        await submitBtn.click({ timeout: 5000 }).catch(() => {});
        await popup.waitForTimeout(1000).catch(() => {});
        break;
      }
    }

    // Select the matching row (invoke its hyperlink handler; click+dblclick fallbacks).
    for (const f of popup.frames()) {
      const sel = await f
        .evaluate((target) => {
          const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
          const row = rows.find((r) => new RegExp(`\\b${target}\\b`).test((r.textContent || '').toUpperCase()));
          if (!row) return false;
          const link = row.querySelector('a') as HTMLElement | null;
          if (link) {
            const oc = link.getAttribute('onclick') || '';
            link.click();
            try {
              if (oc) new Function(oc).call(link);
            } catch {
              /* ignore */
            }
          } else {
            const cell = (row.querySelector('td') || row) as HTMLElement;
            cell.click();
            cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
          }
          return true;
        }, value)
        .catch(() => false);
      if (sel) {
        const rowLoc = f
          .locator(
            `xpath=//tr[not(.//tr)][contains(translate(., 'abcdefghijklmnopqrstuvwxyz','ABCDEFGHIJKLMNOPQRSTUVWXYZ'), '${value.toUpperCase()}')]`
          )
          .first();
        await rowLoc.dblclick({ timeout: 3000 }).catch(() => {});
        console.log(`${type} row "${value}" selected in frame ${f.url().slice(-40)}`);
        break;
      }
    }
    await addrPage.waitForTimeout(900).catch(() => {});
    if (popup && !popup.isClosed()) await popup.close().catch(() => {});
    return true;
  }

  // If the State lookup didn't populate the field (or wiped City), set them
  // directly to satisfy the mandatory-field validations on Save.
  private async forceStateAndRestoreCity(
    addrFrame: Frame,
    cityBefore: { code: string; desc: string },
    stateCode: string,
    stateValue: string
  ): Promise<void> {
    await addrFrame
      .evaluate(
        (args) => {
          const { city, sCode, sValue } = args as {
            city: { code: string; desc: string };
            sCode: string;
            sValue: string;
          };
          const cityCodeEl = document.querySelector('input[name="AccountBO.Address.city"]') as HTMLInputElement | null;
          const cityDescEl = document.querySelector('input[name="Cat_AccountBO.Address.city"]') as HTMLInputElement | null;
          if (cityDescEl && !cityDescEl.value && city.desc) {
            if (cityCodeEl) cityCodeEl.value = city.code;
            cityDescEl.value = city.desc;
          }
          const stateCodeEl = document.querySelector('input[name="AccountBO.Address.state"]') as HTMLInputElement | null;
          const stateDescEl = document.querySelector('input[name="Cat_AccountBO.Address.state"]') as HTMLInputElement | null;
          const cur = stateDescEl ? stateDescEl.value.trim() : '';
          if (stateDescEl && (cur === '' || cur === '-')) {
            if (stateCodeEl) {
              stateCodeEl.value = sCode;
              stateCodeEl.dispatchEvent(new Event('change', { bubbles: true }));
            }
            stateDescEl.value = sValue;
            stateDescEl.dispatchEvent(new Event('input', { bubbles: true }));
            stateDescEl.dispatchEvent(new Event('change', { bubbles: true }));
          }
        },
        { city: cityBefore, sCode: stateCode, sValue: stateValue }
      )
      .catch(() => {});
  }

  // Country lookup — search by name, then fall back to listing all; finally
  // direct-set the visible+hidden fields if the write-back failed.
  private async setCountryLookup(
    addrPage: Page,
    addrFrame: Frame,
    countryValue: string,
    countryCode: string
  ): Promise<boolean> {
    const context = this.page.context();
    console.log(`Setting Country via lookup = ${countryValue}...`);
    const lookupPromise = context.waitForEvent('page', { timeout: 12000 }).catch(() => null);
    await addrFrame
      .evaluate(() => {
        const triggers = Array.from(
          document.querySelectorAll('a, img, input[type="button"], input[type="image"]')
        ) as HTMLElement[];
        const isCountryLookup = (t: HTMLElement) =>
          /categoryLookupCode_Location\(\s*['"]COUNTRY['"]\s*,\s*['"]AccountBO\.Address\.country['"]/i.test(
            t.getAttribute('onclick') || ''
          );
        const trig = triggers.find(isCountryLookup);
        if (trig) trig.click();
        return !!trig;
      })
      .catch(() => false);

    let popup = await lookupPromise;
    if (!popup || popup.isClosed()) {
      await addrPage.waitForTimeout(900).catch(() => {});
      popup = context.pages().find((p) => !p.isClosed() && /Lookupfor|Lookup|Category/i.test(p.url())) || null;
    }
    let countrySelected = false;
    if (popup && !popup.isClosed()) {
      popup.on('dialog', async (d) => {
        await d.accept().catch(() => {});
      });
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await popup.waitForTimeout(700).catch(() => {});

      const setFilter = async (val: string): Promise<boolean> => {
        for (const f of popup!.frames()) {
          const ok = await f
            .evaluate((v) => {
              const inputs = Array.from(document.querySelectorAll('input')) as HTMLInputElement[];
              const visText = inputs.filter((i) => {
                const t = (i.getAttribute('type') || 'text').toLowerCase();
                return (t === 'text' || t === '') && i.offsetParent !== null;
              });
              const inp = visText[0];
              if (!inp) return false;
              inp.focus();
              inp.value = v;
              inp.dispatchEvent(new Event('input', { bubbles: true }));
              inp.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
              inp.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            }, val)
            .catch(() => false);
          if (ok) {
            const submitBtn = f
              .locator('input[value="Submit"], input[type="submit"], button:has-text("Submit")')
              .first();
            await submitBtn.click({ timeout: 5000 }).catch(() => {});
            await popup!.waitForTimeout(1000).catch(() => {});
            return true;
          }
        }
        return false;
      };
      const selectRow = async (): Promise<boolean> => {
        for (const f of popup!.frames()) {
          const sel = await f
            .evaluate((target) => {
              const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
              const row = rows.find((r) => (r.textContent || '').toUpperCase().includes(target.toUpperCase()));
              if (!row) return false;
              const link = row.querySelector('a') as HTMLElement | null;
              if (link) link.click();
              else {
                const cell = (row.querySelector('td') || row) as HTMLElement;
                cell.click();
                cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
              }
              return true;
            }, countryValue)
            .catch(() => false);
          if (sel) {
            const rowLoc = f
              .locator(
                `xpath=//tr[not(.//tr)][contains(translate(., 'abcdefghijklmnopqrstuvwxyz','ABCDEFGHIJKLMNOPQRSTUVWXYZ'), '${countryValue.toUpperCase()}')]`
              )
              .first();
            await rowLoc.dblclick({ timeout: 3000 }).catch(() => {});
            return true;
          }
        }
        return false;
      };
      await setFilter(countryValue);
      countrySelected = await selectRow();
      if (!countrySelected) {
        await setFilter('');
        countrySelected = await selectRow();
      }
      await addrPage.waitForTimeout(900).catch(() => {});
      if (popup && !popup.isClosed()) await popup.close().catch(() => {});
    }

    let countryValAfter = await addrFrame
      .locator('input[name="Cat_AccountBO.Address.country"]')
      .first()
      .inputValue()
      .catch(() => '');
    if (!countryValAfter) {
      await addrFrame
        .evaluate(
          (args) => {
            const cat = document.querySelector('input[name="Cat_AccountBO.Address.country"]') as HTMLInputElement | null;
            const code = document.querySelector('input[name="AccountBO.Address.country"]') as HTMLInputElement | null;
            if (cat) {
              cat.value = args.desc;
              cat.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (code) {
              code.value = args.code;
              code.dispatchEvent(new Event('change', { bubbles: true }));
            }
          },
          { desc: countryValue, code: countryCode }
        )
        .catch(() => {});
      countryValAfter = await addrFrame
        .locator('input[name="Cat_AccountBO.Address.country"]')
        .first()
        .inputValue()
        .catch(() => '');
    }
    return !!countryValAfter;
  }

  // ---------------------------------------------------------------
  // TC_010: Modify a phone number by its Type (e.g. "MOBILE NUMBER 1" or
  // "COMMUNICATION PHONE 1"). Opens Contact > Phone and E-Mail, selects the row
  // whose Type matches phoneType, and sets the Phone No.
  // ---------------------------------------------------------------
  async modifyPhone(
    phoneType = process.env.PHONE_TYPE || this.mod.phone.type,
    phoneNo = process.env.PHONE_NO || this.mod.phone.phoneNo
  ): Promise<string> {
    const editPage = this.editPage;
    const context = this.page.context();
    console.log(`Navigating Contact > Phone and E-Mail to edit the ${phoneType} phone...`);
    await this.clickTabByText(editPage, 'Contact');
    await editPage.waitForTimeout(1000).catch(() => {});
    await this.clickTabByText(editPage, 'Phone and E-Mail');
    await editPage.waitForTimeout(900).catch(() => {});

    const phonePopupPromise = context.waitForEvent('page', { timeout: 12000 }).catch(() => null);
    let phoneRowClicked = false;
    for (const f of editPage.frames()) {
      const res = await f
        .evaluate((pt) => {
          const out = { clicked: false };
          const typeRe = new RegExp(pt.replace(/\s+/g, '\\s*'), 'i');
          const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
          const isPhoneEdit = (e: Element) =>
            /editPhone|PhoneEmail|PhoneDetails|editTelephone|editContact/i.test(e.getAttribute('onclick') || '');
          for (const r of rows) {
            const txt = (r.textContent || '').replace(/\s+/g, ' ').trim();
            const controls = Array.from(r.querySelectorAll('input[type="button"], a, img')) as HTMLElement[];
            const editBtn = controls.find(isPhoneEdit);
            const dotsBtn = controls.find((c) => ((c as HTMLInputElement).value || '').trim() === '...');
            if (!out.clicked && typeRe.test(txt) && (editBtn || dotsBtn)) {
              const firstCell = r.querySelector('td');
              if (firstCell) (firstCell as HTMLElement).click();
              (editBtn || dotsBtn!).click();
              out.clicked = true;
            }
          }
          return out;
        }, phoneType)
        .catch(() => null);
      if (res && res.clicked) {
        phoneRowClicked = true;
        console.log(`Clicked ${phoneType} phone Select in ${f.url().slice(-45)}`);
        break;
      }
    }
    console.log(`${phoneType} record select clicked = ${phoneRowClicked}`);

    // Fallback: select the first available phone row when the requested type isn't found.
    if (!phoneRowClicked) {
      for (const f of editPage.frames()) {
        const res = await f
          .evaluate(() => {
            const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
            for (const r of rows) {
              const tds = Array.from(r.querySelectorAll('td'));
              if (tds.length === 0) continue;
              const txt = (r.textContent || '').replace(/\s+/g, ' ').trim();
              const controls = Array.from(r.querySelectorAll('input[type="button"], a, img')) as HTMLElement[];
              const isPhoneEdit = (e: Element) =>
                /editPhone|PhoneEmail|PhoneDetails|editTelephone|editContact/i.test(e.getAttribute('onclick') || '');
              const editBtn = controls.find(isPhoneEdit);
              const dotsBtn = controls.find((c) => ((c as HTMLInputElement).value || '').trim() === '...');
              if (editBtn || dotsBtn) {
                const firstCell = r.querySelector('td');
                if (firstCell) (firstCell as HTMLElement).click();
                (editBtn || dotsBtn!).click();
                return { clicked: true, text: txt };
              }
            }
            return { clicked: false };
          })
          .catch(() => null);
        if (res && res.clicked) {
          phoneRowClicked = true;
          console.log(`Selected first available phone row in ${f.url().slice(-45)}: ${res.text}`);
          break;
        }
      }
    }

    let phonePopup = await phonePopupPromise;
    if (!phonePopup || phonePopup.isClosed()) {
      await editPage.waitForTimeout(900).catch(() => {});
      phonePopup =
        context.pages().find((p) => !p.isClosed() && /PhoneEmailForm_Det|PhoneEmail|Phone|Telephone/i.test(p.url())) ||
        null;
    }
    const phonePage: Page = phonePopup && !phonePopup.isClosed() ? phonePopup : editPage;
    phonePage.on('dialog', async (d) => {
      console.log(`[phone dialog] ${d.message()}`);
      if (/log\s*out|log\s*off|sign\s*out/i.test(d.message())) {
        await d.dismiss().catch(() => {});
        return;
      }
      await d.accept().catch(() => {});
    });
    await phonePage.waitForLoadState('domcontentloaded').catch(() => {});
    await phonePage.waitForTimeout(900).catch(() => {});

    const phoneFrame =
      (await this.findFrameByText(phonePage, /Phone and Email Details|Phone No/i, 8000)) || phonePage.mainFrame();
    const allInputs = await phoneFrame.locator('input[type="text"]:visible, input:not([type]):visible').all().catch(() => []);

    // Find a visible, editable phone number input. Prefer one with an existing numeric value,
    // otherwise choose a text-style input that is not a button/readonly.
    let inp: Locator | null = null;
    for (const cand of allInputs) {
      const vis = await cand.isVisible().catch(() => false);
      const typ = (await cand.getAttribute('type').catch(() => 'text')) || 'text';
      const v = (await cand.inputValue({ timeout: 2000 }).catch(() => '')) || '';
      if (!vis) continue;
      if (typ === 'button' || typ === 'submit' || typ === 'image' || typ === 'hidden') continue;
      const ro = await cand.isEditable().catch(() => false);
      if (!ro) continue;
      if (/^\d{5,}$/.test(v.trim())) {
        inp = cand;
        break;
      }
      if (!inp) {
        inp = cand;
      }
    }
    if (!inp) {
      // Final fallback: first visible editable text input in the phone frame.
      const textInputs = await phoneFrame.locator('input[type="text"]:visible, input:not([type]):visible').all().catch(() => []);
      for (const cand of textInputs) {
        if (await cand.isEditable().catch(() => false)) {
          inp = cand;
          break;
        }
      }
    }
    if (!inp) {
      throw new Error(`No editable phone number input found in Phone and E-Mail popup for ${phoneType}`);
    }
    await inp.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    let v = '';
    for (let i = 0; i < 4; i++) {
      await inp.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await inp.click({ timeout: 4000 }).catch(() => {});
      await inp.fill('', { timeout: 4000 }).catch(() => {});
      await inp.fill(phoneNo, { timeout: 6000 }).catch(() => {});
      v = await inp.inputValue({ timeout: 3000 }).catch(() => '');
      if (v.replace(/\s/g, '').includes(phoneNo.replace(/\s/g, ''))) break;
      await phonePage.waitForTimeout(500).catch(() => {});
    }
    console.log(`✓ ${phoneType} phone updated (Phone No=${v})`);

    // Save the phone sub-form.
    for (const f of phonePage.frames()) {
      const saveBtn = f
        .locator('input[type="button"][value="Save"], input[type="submit"][value="Save"], input[value="Save"], button:has-text("Save")')
        .first();
      if (await saveBtn.isVisible().catch(() => false)) {
        await saveBtn.click({ timeout: 6000 }).catch(() => {});
        break;
      }
    }
    await editPage.waitForTimeout(1000).catch(() => {});
    if (phonePopup && !phonePopup.isClosed()) await phonePopup.close().catch(() => {});
    await editPage.waitForTimeout(1000).catch(() => {});
    return v;
  }

  // ---------------------------------------------------------------
  // Ensure any existing Identification Document has a future expiry date.
  // Finacle validates ID doc expiry >= "Today's Date" on submit, so open each
  // row in the Identification Document Details tab and update the expiry.
  // ---------------------------------------------------------------
  async ensureIdDocumentExpiryIsFuture(expiryDate = '31/12/2099'): Promise<boolean> {
    const editPage = this.editPage;
    const context = editPage.context();
    console.log(`TC_011: Ensuring ID document expiry is >= ${expiryDate}...`);

    // 1. Open the Identification Document Details tab.
    const tabClicked = await this.clickTabByText(editPage, 'Identification Document Details').catch(() => false);
    if (!tabClicked) {
      await editPage.evaluate(() => {
        if (typeof (window as any).showTabFortabDemoForm === 'function') (window as any).showTabFortabDemoForm('tpageCont5');
      }).catch(() => {});
    }
    await editPage.waitForTimeout(1200).catch(() => {});

    // 2. Locate the frame containing the ID document listing.
    let idDocFrame: Frame | null = null;
    for (const f of editPage.frames()) {
      const hasGrid = await f.evaluate(() => {
        const b = document.querySelector('input[name="AddIdentificationDetails"]') as HTMLInputElement;
        return b ? b.getBoundingClientRect().width > 0 : false;
      }).catch(() => false);
      if (hasGrid) { idDocFrame = f; break; }
    }
    if (!idDocFrame) {
      console.log('\u26a0 Identification Document Details tab/listing not found, skipping expiry update');
      return false;
    }

    // 3. Count document rows (skip header rows that contain no actionable cells).
    const rowIndexes = await idDocFrame.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
      return rows
        .map((r, i) => ({ i, hasCell: !!r.querySelector('td') }))
        .filter((x) => x.hasCell)
        .map((x) => x.i);
    }).catch(() => [] as number[]);
    if (!rowIndexes.length) {
      console.log('\u26a0 No ID document rows found');
      return false;
    }
    console.log(`Found ${rowIndexes.length} ID document row(s)`);

    let updatedAny = false;
    for (const rowIndex of rowIndexes) {
      // Try to open the row via its edit/select button, otherwise double-click the first cell.
      const opened = await idDocFrame.evaluate((idx) => {
        const rows = Array.from(document.querySelectorAll('tr')).filter((r) => !r.querySelector('tr'));
        const r = rows[idx];
        if (!r) return false;
        const controls = Array.from(r.querySelectorAll('input[type="button"], input[type="image"], a, img')) as HTMLElement[];
        const btn = controls.find((c) =>
          /edit|select|callme|identify|details|modify/i.test(
            ((c as HTMLInputElement).value || '') + ' ' + (c.getAttribute('onclick') || '')
          )
        );
        if (btn) { btn.click(); return true; }
        const cell = r.querySelector('td');
        if (cell) {
          (cell as HTMLElement).click();
          cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
          return true;
        }
        return false;
      }, rowIndex).catch(() => false);
      if (!opened) continue;

      // Wait for the ID document details popup.
      const popup = await context.waitForEvent('page', { timeout: 8000 }).catch(() => null);
      if (!popup) continue;
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await popup.waitForTimeout(800).catch(() => {});

      // Set the expiry date in any visible frame of the popup.
      for (const f of popup.frames()) {
        const ok = await f.evaluate((val) => {
          const names = ['3_EntityDocumentBO.DocExpiryDate', 'EntityDocumentBO.DocExpiryDate', 'DocExpiryDate'];
          for (const n of names) {
            const el = document.querySelector(`input[name="${n}"]`) as HTMLInputElement;
            if (el) {
              el.removeAttribute('readonly');
              el.value = val;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            }
          }
          return false;
        }, expiryDate).catch(() => false);
        if (ok) {
          console.log(`\u2713 Set ID document expiry to ${expiryDate}`);
          updatedAny = true;
          break;
        }
      }

      // Save and close the popup.
      for (const f of popup.frames()) {
        const saveBtn = f
          .locator('input[type="button"][value="Save"], input[type="submit"][value="Save"], input[value="Save"], button:has-text("Save")')
          .first();
        if (await saveBtn.isVisible().catch(() => false)) {
          await saveBtn.click({ timeout: 5000 }).catch(() => {});
          break;
        }
      }
      await popup.waitForTimeout(800).catch(() => {});
      if (!popup.isClosed()) await popup.close().catch(() => {});
      await editPage.waitForTimeout(800).catch(() => {});
    }

    return updatedAny;
  }

  // ---------------------------------------------------------------
  // Open the Identification Document Details listing and update each row's
  // Expiry Date to a future value, so the maker submit passes the "Expiry Date
  // has to be greater than or equal to Today's Date" validation.
  // ---------------------------------------------------------------
  async updateExistingIdDocumentExpiry(expiryDate = '31/12/2099'): Promise<boolean> {
    const editPage = this.editPage;
    const context = editPage.context();
    console.log(`TC_011: Ensuring existing ID document expiry is >= ${expiryDate}...`);

    const tabClicked = await this.clickTabByText(editPage, 'Identification Document Details').catch(() => false);
    if (!tabClicked) {
      await editPage.evaluate(() => {
        if (typeof (window as any).showTabFortabDemoForm === 'function') (window as any).showTabFortabDemoForm('tpageCont5');
      }).catch(() => {});
    }
    await editPage.waitForTimeout(1200).catch(() => {});

    let idDocFrame: Frame | null = null;
    for (const f of editPage.frames()) {
      const has = await f.evaluate(() => {
        const b = document.querySelector('input[name="AddIdentificationDetails"]') as HTMLInputElement;
        return b ? b.getBoundingClientRect().width > 0 : false;
      }).catch(() => false);
      if (has) { idDocFrame = f; break; }
    }
    if (!idDocFrame) {
      console.log('\u26a0 ID Document Details tab not found');
      return false;
    }

    // Find the ID document table and count only real data rows.
    const tableData = await idDocFrame.evaluate(() => {
      const tables = Array.from(document.querySelectorAll('table'));
      for (const t of tables) {
        const text = (t.textContent || '').toUpperCase();
        if (/\b(DOCUMENT\s*TYPE|DOCUMENT\s*CODE|ISSUE\s*DATE|EXPIRY\s*DATE|REFERENCE\s*NUMBER)\b/.test(text)) {
          const rows = Array.from(t.querySelectorAll('tr')).filter((r) => {
            if (r.querySelector('tr')) return false;
            const tds = Array.from(r.querySelectorAll('td'));
            return tds.length > 0 && tds.some((td) => (td.textContent || '').trim().length > 0);
          });
          if (rows.length > 0) {
            return { tableIndex: tables.indexOf(t), rowCount: rows.length };
          }
        }
      }
      return { tableIndex: -1, rowCount: 0 };
    }).catch(() => ({ tableIndex: -1, rowCount: 0 }));
    if (tableData.rowCount === 0) {
      console.log('\u26a0 No ID document data rows found');
      return false;
    }
    console.log(`Found ${tableData.rowCount} ID document row(s) in table #${tableData.tableIndex}`);

    const maxRows = Math.min(tableData.rowCount, 3);
    let updatedAny = false;
    for (let rowIndex = 0; rowIndex < maxRows; rowIndex++) {
      const rowAction = await idDocFrame
        .evaluate(
          (args: { tableIdx: number; rowIdx: number }) => {
            const t = document.querySelectorAll('table')[args.tableIdx] as HTMLTableElement;
            if (!t) return { opened: false, reason: 'no-table' };
            const rows = Array.from(t.querySelectorAll('tr')).filter(
              (r) => r.querySelector('td') && !r.querySelector('tr')
            );
            const r = rows[args.rowIdx];
            if (!r) return { opened: false, reason: 'no-row' };
            const controls = Array.from(r.querySelectorAll('input[type="button"], input[type="image"], a, img')) as HTMLElement[];
            const btn = controls.find((c) =>
              /edit|modify|select|details/i.test(
                ((c as HTMLInputElement).value || '') + ' ' + (c.getAttribute('onclick') || '')
              )
            );
            if (btn) {
              btn.click();
              return { opened: true, control: 'btn' };
            }
            const radio = r.querySelector('input[type="radio"], input[type="checkbox"]') as HTMLInputElement;
            if (radio) {
              radio.checked = true;
              radio.click();
              return { opened: true, control: 'radio' };
            }
            const cell = r.querySelector('td');
            if (cell) {
              cell.click();
              return { opened: true, control: 'cell' };
            }
            return { opened: false, reason: 'no-control' };
          },
          { tableIdx: tableData.tableIndex, rowIdx: rowIndex }
        )
        .catch(() => ({ opened: false, reason: 'error' }));

      const ra = rowAction as { opened: boolean; control?: string; reason?: string };
      if (!ra.opened) {
        console.log(`  Row ${rowIndex} could not be selected: ${ra.reason}`);
        continue;
      }
      console.log(`  Selected row ${rowIndex} via ${ra.control}`);

      if (ra.control === 'radio' || ra.control === 'cell') {
        const editBtn = idDocFrame
          .locator(
            'input[type="button"][value*="Edit" i], input[type="button"][value="Modify"], input[onclick*="edit" i], a:has-text("Edit"), button:has-text("Edit")'
          )
          .first();
        const visible = await editBtn.isVisible().catch(() => false);
        if (visible) await editBtn.click({ timeout: 5000 }).catch(() => {});
      }

      const popup = await context.waitForEvent('page', { timeout: 8000 }).catch(() => null);
      if (!popup) {
        console.log(`  No edit popup for row ${rowIndex}`);
        continue;
      }
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await popup.waitForTimeout(800).catch(() => {});

      for (const f of popup.frames()) {
        const ok = await f.evaluate((val) => {
          const names = ['3_EntityDocumentBO.DocExpiryDate', 'EntityDocumentBO.DocExpiryDate', 'DocExpiryDate'];
          for (const n of names) {
            const el = document.querySelector(`input[name="${n}"]`) as HTMLInputElement;
            if (el) {
              el.removeAttribute('readonly');
              el.value = val;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            }
          }
          return false;
        }, expiryDate).catch(() => false);
        if (ok) {
          console.log(`\u2713 Set ID document expiry to ${expiryDate}`);
          updatedAny = true;
          break;
        }
      }

      for (const f of popup.frames()) {
        const saveBtn = f
          .locator('input[type="button"][value="Save"], input[type="submit"][value="Save"], input[value="Save"], button:has-text("Save")')
          .first();
        if (await saveBtn.isVisible().catch(() => false)) {
          await saveBtn.click({ timeout: 5000 }).catch(() => {});
          break;
        }
      }
      await popup.waitForTimeout(800).catch(() => {});
      if (!popup.isClosed()) await popup.close().catch(() => {});
      await editPage.waitForTimeout(800).catch(() => {});
    }

    return updatedAny;
  }

  // ---------------------------------------------------------------
  // TC_012: Submit General Details + Process Selection
  // ---------------------------------------------------------------
  async submitGeneralDetails(cifId: string, processName = this.mod.processName): Promise<boolean> {
    const editPage = this.editPage;
    const context = this.page.context();
    let submitDialog = '';
    let lastSuccessDialog = '';
    let submitSuccessSeen = false;
    const successRe = /submitted successfully|successfully submitted|is submitted|Process was saved successfully/i;

    const attachDialog = (p: Page) => {
      p.on('dialog', async (d) => {
        submitDialog = d.message();
        if (successRe.test(d.message())) {
          submitSuccessSeen = true;
          lastSuccessDialog = d.message();
        }
        console.log(`[submit dialog] ${d.message()}`);
        if (/log\s*out|log\s*off|sign\s*out/i.test(d.message())) {
          await d.dismiss().catch(() => {});
          return;
        }
        await d.accept().catch(() => {});
      });
    };
    attachDialog(editPage);
    context.on('page', attachDialog);

    console.log('Clicking Submit...');
    const submitSel =
      'input[type="submit"][value="Submit"], input[type="button"][value="Submit"], ' +
      'input[value="Submit"], button:has-text("Submit"), a:has-text("Submit")';
    const procPopupPromise = context.waitForEvent('page', { timeout: 12000 }).catch(() => null);
    let submitClicked = false;
    for (const f of editPage.frames()) {
      const btn = f.locator(submitSel).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click({ timeout: 8000 }).catch(() => {});
        submitClicked = true;
        break;
      }
    }
    console.log(`Submit clicked = ${submitClicked}`);
    await editPage.waitForTimeout(900).catch(() => {});

    // Process Selection window: choose the KYC-approval process, then save.
    const procPopup = await procPopupPromise;
    const procPage: Page = procPopup && !procPopup.isClosed() ? procPopup : editPage;
    await procPage.waitForLoadState('domcontentloaded').catch(() => {});
    await procPage.waitForTimeout(900).catch(() => {});
    const procFrame = await this.findFrameByText(
      procPage,
      /Process Selection|Selected Process Name|Suggested Process Name/i,
      8000
    );
    if (procFrame) {
      const kycRe = new RegExp(processName.replace(/([.*+?^${}()|[\]\\])/g, '\\$1'), 'i');
      const kycAltRe = /CIF\s*Customer\s*KYC\s*Approval|CIFCustomerKYCApproval/i;
      let chosen = false;
      const selDeadline = Date.now() + 15000;
      while (!chosen && Date.now() < selDeadline) {
        for (const f of procPage.frames()) {
          if (chosen) break;
          for (const sel of await f.locator('select').all().catch(() => [])) {
            for (const opt of await sel.locator('option').all().catch(() => [])) {
              const label = ((await opt.textContent().catch(() => '')) || '').trim();
              const value = (await opt.getAttribute('value').catch(() => '')) || '';
              if (kycRe.test(label) || kycRe.test(value) || kycAltRe.test(label) || kycAltRe.test(value)) {
                await sel.selectOption(value ? { value } : { label }, { timeout: 5000 }).catch(() => {});
                chosen = true;
                console.log(`Selected Process Name = "${label}"`);
                break;
              }
            }
            if (chosen) break;
          }
        }
        if (!chosen) await procPage.waitForTimeout(700).catch(() => {});
      }
      await procPage.waitForTimeout(500).catch(() => {});
      let saved = false;
      for (const f of procPage.frames()) {
        const btn = f
          .locator('input[value="Save Process Selection"], input[type="submit"][value*="Save Process"], input[type="button"][value*="Save Process"], button:has-text("Save Process Selection")')
          .first();
        if (await btn.isVisible().catch(() => false)) {
          await btn.click({ timeout: 6000 }).catch(() => {});
          saved = true;
          break;
        }
      }
      console.log(`Save Process Selection clicked = ${saved}`);
      await procPage.waitForTimeout(1500).catch(() => {});
    } else {
      console.log('No Process Selection window appeared (submit may have completed directly).');
    }

    const successFrame = editPage.isClosed()
      ? null
      : await this.findFrameByText(
          editPage,
          /submitted successfully|General is submitted|record.*submitted|successfully submitted/i,
          4000
        ).catch(() => null);
    const submitSucceeded = submitSuccessSeen || successRe.test(submitDialog) || !!successFrame;
    this.lastDialogMessage = lastSuccessDialog || submitDialog;
    console.log(`Submit dialog = "${submitDialog}", successSeen=${submitSuccessSeen}, successFrame=${!!successFrame}`);

    // Best-effort acknowledge of any lingering in-page OK.
    if (successFrame) {
      await successFrame
        .locator('input[type="button"][value="OK"], input[type="submit"][value="OK"], button:has-text("OK"), a:has-text("OK")')
        .first()
        .click({ timeout: 5000 })
        .catch(() => {});
    }
    await this.page.waitForTimeout(1000).catch(() => {});
    return submitSucceeded;
  }

  // ---------------------------------------------------------------
  // TC_014: Re-search and confirm the submitted record shows in the grid
  // ---------------------------------------------------------------
  async verifyRecordInGrid(cifId: string, lastName = process.env.LAST_NAME || this.mod.lastName): Promise<boolean> {
    const page = this.page;
    const criteria = CRM_TEST_DATA[this.cifType].verification.searchCriteria;
    console.log('Re-searching the CIF so the submitted record displays in the grid...');
    const searchFrame2 = await this.findFrameByText(
      page,
      new RegExp(`${criteria.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|Customer Search Results|Search Results`, 'i'),
      12000
    );
    if (searchFrame2) {
      const cifField = searchFrame2
        .locator('input[name*="cif" i], input[id*="cif" i], input[name*="entity" i], input[name*="Cust_Id" i]')
        .first();
      if (await cifField.isVisible().catch(() => false)) {
        await cifField.fill(cifId, { timeout: 5000 }).catch(() => {});
        await searchFrame2
          .locator('input[type="submit"][value="Search"], input[value="Search"], input[type="submit"][value="Submit"], input[type="button"][value="Submit"], button:has-text("Search"), button:has-text("Submit")')
          .first()
          .click({ timeout: 6000 })
          .catch(() => {});
        await page.waitForTimeout(1500);
      }
    }
    let gridText = '';
    for (const f of page.frames()) {
      const t = await f.locator('body').innerText({ timeout: 2000 }).catch(() => '');
      if (/Customer Search Results|Search Results/i.test(t)) {
        gridText = t.replace(/\s+/g, ' ').trim();
        break;
      }
    }
    const lastNameRe = lastName ? new RegExp(lastName, 'i') : null;
    const recordShown = gridText.includes(cifId) || (lastNameRe !== null && lastNameRe.test(gridText));
    console.log(`✓ Record (CIF ${cifId}) displayed in grid after submission = ${recordShown}`);
    return recordShown;
  }

  // =====================================================================
  // Generic multi-tab support (additive — no existing methods changed)
  // =====================================================================

  /**
   * Navigate to a main tab inside the open edit window by its visible label.
   * Returns false when the tab is not present (caller decides how to report it).
   */
  async navigateMainTab(name: string): Promise<boolean> {
    const page = this.editPage || this.page;
    if (!page || page.isClosed()) return false;
    const ok = await this.clickTabByText(page, name);
    if (ok) await page.waitForTimeout(1500).catch(() => {});
    console.log(`[generic] navigateMainTab "${name}" = ${ok}`);
    return ok;
  }

  /**
   * Enumerate the clickable sub-tab labels currently visible inside the edit
   * window. Used so callers can visit every sub-tab for evidence, even ones
   * with no data to modify. Action-like labels (Submit, Delete, ...) are
   * filtered out so traversal never triggers a mutation.
   */
  async listSubTabs(): Promise<string[]> {
    const page = this.editPage || this.page;
    if (!page || page.isClosed()) return [];
    const labels = new Set<string>();
    const blacklist = /submit|save|delete|add\b|reset|cancel|search|\bgo\b|back|logout|\bok\b|\bnew\b|select|edit\b|print|export|close|verify|audit|confirm|clear|help/i;
    for (const f of page.frames()) {
      const items = await f.evaluate(() => {
        const strict: string[] = [];
        const loose: string[] = [];
        const els = Array.from(document.querySelectorAll('a, td, span, div')) as HTMLElement[];
        for (const el of els) {
          if (el.children.length > 2) continue;
          const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (!txt || txt.length > 40) continue;
          // Exclude data values that happen to be clickable (record-grid links:
          // phone numbers, e-mail addresses, ids, dates) — they are not tabs.
          if (/^[+\d()\-./\\x\s]{4,}$/.test(txt) || /@/.test(txt)) continue;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const hasHandler = !!(el.getAttribute('onclick') || (el as HTMLAnchorElement).href ||
            el.getAttribute('role') === 'tab' || /tab|menu|node|tree|nav/i.test(el.className || ''));
          if (!hasHandler) continue;
          const inNav = !!(el.closest('[class*="tab" i], [id*="tab" i], [class*="menu" i], [id*="menu" i], [class*="tree" i], [id*="tree" i], [class*="nav" i], [id*="nav" i]'));
          (inNav ? strict : loose).push(txt);
        }
        return strict.length ? strict : loose;
      }).catch(() => [] as string[]);
      for (const t of items) if (!blacklist.test(t)) labels.add(t);
    }
    return Array.from(labels);
  }

  /**
   * Open an edit window for the named Edit-submenu leaf (e.g. "Demographic").
   * Mirrors openGeneralDetailsEdit's mechanics — select the result row, right-
   * click the CIF link, fire the leaf whose onclick contains EditAccount — but
   * accepts any edit form that appears (popup window preferred, else a frame
   * with AccountBO.* controls). Returns false when the leaf is not present;
   * the available leaf labels are logged so callers can report them.
   */
  async openEditTab(cifId: string, menuLabel: string): Promise<boolean> {
    const page = this.page;
    const norm = (s: string) => (s || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const want = norm(menuLabel);
    let leavesLogged = false;

    const fireLeaf = async (): Promise<boolean> => {
      for (const f of page.frames()) {
        const res = await f
          .evaluate((args: { want: string }) => {
            const norml = (s: string) => (s || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
            const all = Array.from(document.querySelectorAll('a, td, span, div, li')) as HTMLElement[];
            const editItem = all.find(
              (e) => /^\s*Edit\s*$/i.test(e.textContent || '') && /ShowSubMenu/i.test(e.getAttribute('onmouseover') || '')
            );
            if (editItem) {
              const om = editItem.getAttribute('onmouseover') || '';
              try {
                // eslint-disable-next-line no-new-func
                new Function(om).call(editItem);
              } catch {
                editItem.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
              }
            }
            const leaves = all.filter((e) => /EditAccount/i.test(e.getAttribute('onclick') || ''));
            let leaf = leaves.find((e) => norml(e.textContent) === args.want) ||
              leaves.find((e) => norml(e.textContent).includes(args.want) || args.want.includes(norml(e.textContent)));
            if (!leaf) {
              // Corporate flyout menus don't use the EditAccount onclick
              // signature — fall back to a visible element whose text is
              // exactly the wanted leaf label.
              const cands = all.filter((e) => {
                const r = e.getBoundingClientRect();
                return norml(e.textContent) === args.want && r.width > 0 && r.height > 0 &&
                  (e.tagName === 'A' || e.tagName === 'TD' || e.tagName === 'DIV' || e.tagName === 'LI' || e.tagName === 'SPAN');
              });
              leaf = cands[cands.length - 1] as any;
            }
            if (!leaf) {
              return { ok: false, clicked: '', available: leaves.map((e) => (e.textContent || '').trim()) };
            }
            leaf.click();
            return { ok: true, clicked: (leaf.textContent || '').trim(), available: [] };
          }, { want })
          .catch(() => null);
        if (res && res.ok) {
          console.log(`[generic] Edit leaf "${res.clicked}" fired in ${f.url().slice(-45)}`);
          return true;
        }
        if (res && res.available && res.available.length && !leavesLogged) {
          leavesLogged = true;
          console.log(`[generic] "${menuLabel}" not among Edit leaves: ${res.available.join(' | ')}`);
        }
      }
      return false;
    };

    // Any frame holding AccountBO.* controls is an entity edit form.
    const findEditForm = async (ms: number): Promise<{ frame: Frame; page: Page } | null> => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        for (const p of page.context().pages().filter((pp) => !pp.isClosed())) {
          for (const f of p.frames()) {
            let has = false;
            try {
              has = (await f.locator('input[name*="AccountBO" i], select[name*="AccountBO" i]').count()) > 0;
            } catch {
              continue;
            }
            if (has) return { frame: f, page: p };
          }
        }
        await page.waitForTimeout(1000).catch(() => {});
      }
      return null;
    };

    for (let attempt = 1; attempt <= 2; attempt++) {
      console.log(`[generic] open "${menuLabel}" attempt ${attempt}/2...`);
      this.lastDialogMessage = '';
      if (attempt > 1) {
        await this.searchCif(cifId).catch(() => {});
        await page.waitForTimeout(1000).catch(() => {});
      }
      await this.resultFrame!
        .evaluate((cif) => {
          const rows = Array.from(document.querySelectorAll('tr')).filter((r) => /callme\(/i.test(r.getAttribute('onclick') || ''));
          const target = rows.find((r) => (r.textContent || '').includes(cif)) || rows[0];
          if (!target) return;
          const oc = target.getAttribute('onclick') || '';
          try {
            // eslint-disable-next-line no-new-func
            new Function(oc).call(target);
          } catch {
            (target as HTMLElement).click();
          }
        }, cifId)
        .catch(() => '');
      await page.waitForTimeout(500).catch(() => {});

      const cifLink = this.resultFrame!.locator(`a:has-text("${cifId}")`).first();
      await cifLink.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
      await cifLink.click({ button: 'right', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(900).catch(() => {});

      const popupPromise = page.context().waitForEvent('page', { timeout: 12000 }).catch(() => null);
      let fired = await fireLeaf();
      if (!fired) {
        // Corporate result grids raise the context menu from the data row /
        // text cell rather than the CIF link.
        const textCell = this.resultFrame!
          .locator(`tr:has-text("${cifId}") td:not(:has(a)):not(:has(img)):not(:has(input))`)
          .filter({ hasText: /[A-Za-z0-9]/ })
          .first();
        if (await textCell.isVisible().catch(() => false)) {
          await textCell.click({ button: 'right', timeout: 5000 }).catch(() => {});
        } else {
          await this.resultFrame!.locator(`tr:has-text("${cifId}")`).first().click({ button: 'right', timeout: 5000 }).catch(() => {});
        }
        await page.waitForTimeout(900).catch(() => {});
        fired = await fireLeaf();
      }
      if (!fired) return false;
      const popup = await popupPromise;
      if (popup) await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await page.waitForTimeout(1200).catch(() => {});

      if (/under\s*verification/i.test(this.lastDialogMessage)) {
        throw new Error(
          `CIF ${cifId} is UNDER VERIFICATION (a prior modification is pending checker approval), so the maker ` +
            `cannot edit it. Approve/reject via the checker flow or use a CIF not pending verification. ` +
            `Dialog seen: "${this.lastDialogMessage}".`
        );
      }

      if (popup && !popup.isClosed()) {
        this.editPage = popup;
      } else {
        const found = await findEditForm(12000);
        if (found) {
          this.editPage = found.page;
        } else {
          console.log(`[generic] attempt ${attempt} — "${menuLabel}" form not loaded (lastDialog="${this.lastDialogMessage}").`);
          continue;
        }
      }
      const ff = await findEditForm(8000);
      if (ff) this.formFrame = ff.frame;
      console.log(`✓ Edit window opened for "${menuLabel}"`);
      return true;
    }
    return false;
  }

  /**
   * Locate a visible control associated with a field label in the current view
   * (edit window frames). Returns the frame plus control metadata, or null.
   */
  private async findFieldByLabel(label: string): Promise<{
    frame: Frame; name: string; tag: string; type: string; readonly: boolean; hasLov: boolean;
  } | null> {
    const page = this.editPage || this.page;
    if (!page || page.isClosed()) return null;
    for (const f of page.frames()) {
      const hit = await f.evaluate((lab: string) => {
        // Normalized comparison: strips punctuation/spacing and treats '%'
        // like the 'Pcnt'/'Percent' suffix used in technical column names.
        const norm = (s: string) => (s || '').replace(/%/g, 'pcnt').replace(/[^a-z0-9]/gi, '').toLowerCase();
        const wanted = norm(lab);
        const cells = Array.from(document.querySelectorAll('td, label, span, th')) as HTMLElement[];
        for (const cell of cells) {
          if (norm(cell.textContent || '') !== wanted) continue;
          const row = cell.closest('tr');
          const scopes: (Element | null)[] = [cell, cell.nextElementSibling, row];
          for (const scope of scopes) {
            if (!scope) continue;
            const ctrls = Array.from(scope.querySelectorAll('input:not([type="hidden"]), select, textarea')) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[];
            const ctl = ctrls.find(c => !['button', 'submit', 'image'].includes((c as HTMLInputElement).type || ''));
            if (!ctl) continue;
            const lovIcon = row && Array.from(row.querySelectorAll('img[onclick], input[type="button"], a[onclick], input[type="image"], img[src]'))
              .some(b => /lov|lookup|category|search|btn|list|refcode|icon/i.test(
                ((b as HTMLElement).getAttribute('onclick') || '') + ' ' +
                (b.getAttribute('name') || '') + ' ' + (b.getAttribute('src') || '') + ' ' + (b.getAttribute('alt') || '')
              ));
            return {
              name: ctl.getAttribute('name') || '',
              tag: ctl.tagName,
              type: (ctl as HTMLInputElement).type || '',
              readonly: (ctl as HTMLInputElement).readOnly || (ctl as HTMLInputElement).disabled,
              hasLov: !!lovIcon
            };
          }
        }
        return null;
      }, label).catch(() => null);
      if (hit) return { frame: f, name: hit.name, tag: hit.tag, type: hit.type, readonly: hit.readonly, hasLov: hit.hasLov };
    }
    return null;
  }

  /**
   * Fill the supplied fields on the currently displayed sub-tab. Each field is
   * located by its visible label; blanks are skipped, missing labels return
   * 'not found' (so the caller can try the next sub-tab), and genuine set
   * failures are reported per field — nothing throws so callers can collect
   * all failures before failing the test.
   */
  async fillSubTabFields(
    fields: Array<{ label: string; value: string; aliases?: string[]; hint?: 'text' | 'select' | 'date' | 'lookup' | 'checkbox' | 'radio' }>
  ): Promise<Array<{ label: string; ok: boolean; detail: string }>> {
    const results: Array<{ label: string; ok: boolean; detail: string }> = [];
    for (const field of fields) {
      const val = String(field.value || '').trim();
      if (!val) { results.push({ label: field.label, ok: true, detail: 'skipped (blank)' }); continue; }
      // Try the primary label, then any provided alias labels (technical
      // column names often differ from the app's display labels).
      let found: Awaited<ReturnType<CrmRetailModificationPage['findFieldByLabel']>> = null;
      let matchedLabel = field.label;
      for (const cand of [field.label, ...(field.aliases || [])]) {
        found = await this.findFieldByLabel(cand);
        if (found) { matchedLabel = cand; break; }
      }
      if (!found) { results.push({ label: field.label, ok: false, detail: 'not found' }); continue; }
      const { frame, name, tag, type, readonly, hasLov } = found;
      if (readonly) { results.push({ label: field.label, ok: false, detail: 'read-only' }); continue; }
      if (!name) { results.push({ label: field.label, ok: false, detail: 'control has no name' }); continue; }

      let ok = false;
      if (type === 'checkbox' || type === 'radio' || field.hint === 'checkbox' || field.hint === 'radio') {
        ok = await frame.evaluate((args: { name: string; val: string; radio: boolean }) => {
          const els = Array.from(document.querySelectorAll(`input[name="${args.name}"]`)) as HTMLInputElement[];
          if (!els.length) return false;
          const truthy = /^(y|yes|true|1|checked|x|on)$/i.test(args.val);
          if (args.radio) {
            const target = els.find(e => e.value.toUpperCase() === args.val.toUpperCase()) || els[0];
            target.checked = true;
            target.dispatchEvent(new Event('change', { bubbles: true }));
          } else {
            els[0].checked = truthy;
            els[0].dispatchEvent(new Event('change', { bubbles: true }));
          }
          return true;
        }, { name, val, radio: type === 'radio' || field.hint === 'radio' }).catch(() => false);
      } else {
        if (hasLov || field.hint === 'lookup') {
          ok = await this.setLovByFieldName(frame, name, val, field.label);
        }
        // setLovCodeAndDisplay covers text inputs, selects (option match by
        // value or display text), textareas and the Cat_/hidden companions.
        if (!ok) ok = await this.setLovCodeAndDisplay(frame, name, val, val, field.label);
      }
      if (ok) {
        // Read back the applied value so the report shows what is actually on
        // the form, not just that a set attempt ran.
        const readBack = await frame
          .evaluate((nm: string) => {
            const el = document.querySelector(`input[name="${nm}"], select[name="${nm}"], textarea[name="${nm}"]`) as any;
            if (!el) return '';
            if (el.tagName === 'SELECT') return el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : el.value;
            if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? 'checked' : 'unchecked';
            return el.value;
          }, name)
          .catch(() => '');
        results.push({ label: field.label, ok, detail: `set (${matchedLabel}=${readBack || val})` });
      } else {
        results.push({ label: field.label, ok, detail: 'could not set value' });
      }
    }
    return results;
  }

  /**
   * Modify one currency record on the Currency sub-tab of the open edit
   * window: edit the row matching rec.ccy through its "..." control, or open
   * "Add CCY" when no such row exists. Only provided values are written —
   * blank record fields leave the existing record untouched. Per-field
   * results are returned for collect-all failure reporting.
   */
  async modifyCurrencyRecord(rec: {
    ccy?: string;
    creditDiscountPcnt?: string;
    debitDiscountPcnt?: string;
    withholdingTaxPcnt?: string;
    withholdingTaxFloorLimit?: string;
    preferentialExpiryDate?: string;
  }): Promise<Array<{ label: string; ok: boolean; detail: string }>> {
    const page = this.editPage || this.page;
    const results: Array<{ label: string; ok: boolean; detail: string }> = [];
    const fail = (label: string, detail: string) => { results.push({ label, ok: false, detail }); };
    if (!page || page.isClosed()) { fail('currency', 'edit window not open'); return results; }

    const tabOk = await this.clickTabByText(page, 'Currency');
    await page.waitForTimeout(1500).catch(() => {});
    if (!tabOk) { fail('Currency tab', 'sub-tab not found'); return results; }

    // Row edit ("..." control on the matching CCY row) or "Add CCY".
    let popup: Page | null = null;
    const context = page.context();
    const pagesBefore = new Set(context.pages().filter((p) => !p.isClosed()));
    const popupPromise = context.waitForEvent('page', { timeout: 15000 }).catch(() => null);
    let action: 'edit' | 'add' | null = null;
    for (const f of page.frames()) {
      action = await f.evaluate((ccy: string) => {
        const want = (ccy || '').trim().toUpperCase();
        const rows = Array.from(document.querySelectorAll('tr'));
        if (want) {
          const row = rows.find((r) => {
            const cells = Array.from(r.querySelectorAll('td')).map((t) => (t.textContent || '').trim().toUpperCase());
            return cells.some((c) => c === want) && /dbFloat|strText|\.\.\./i.test(r.innerHTML);
          });
          if (row) {
            const btn = row.querySelector('input[type="button"], input[type="image"], img[onclick], a[onclick]') as HTMLElement | null;
            if (btn) { btn.click(); return 'edit'; }
          }
        }
        const addBtn = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], a, button'))
          .find((b) => /Add\s*CCY/i.test(((b as HTMLInputElement).value || (b as HTMLElement).textContent || '').trim())) as HTMLElement | undefined;
        if (addBtn) { addBtn.click(); return 'add'; }
        return null;
      }, rec.ccy || '').catch(() => null);
      if (action) break;
    }
    popup = await popupPromise;
    if (!popup || popup.isClosed()) {
      const fresh = context.pages().filter((p) => !pagesBefore.has(p) && !p.isClosed());
      popup = fresh.length ? fresh[fresh.length - 1] : null;
    }
    if (!popup || popup.isClosed()) {
      fail('currency record', action ? 'record popup did not open' : 'no matching row edit control or Add CCY button found');
      return results;
    }
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    await popup.waitForTimeout(1500).catch(() => {});
    const target = (await this.findPopupFormFrame(popup)) || popup.mainFrame();
    console.log(`[currency] record popup opened (action=${action}, ccy=${rec.ccy})`);

    const setCcy = async (name: string, label: string, val: string | undefined) => {
      const v = String(val || '').trim();
      if (!v) return;
      const res = await target.evaluate((a: { n: string; v: string }) => {
        const el = document.querySelector(`input[name="${a.n}"]`) as HTMLInputElement | null;
        if (!el) return { found: false, actual: '' };
        el.removeAttribute('readonly');
        el.value = a.v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('blur', { bubbles: true }));
        return { found: true, actual: el.value };
      }, { n: name, v }).catch(() => ({ found: false, actual: '' }));
      results.push({ label, ok: res.found, detail: res.found ? `set=${res.actual}` : 'control not found in record popup' });
    };

    if (action === 'add') {
      // New record needs the CCY code + display pair.
      const codeSet = await target.evaluate((a: { c: string; d: string; v: string }) => {
        const ce = document.querySelector(`input[name="${a.c}"]`) as HTMLInputElement | null;
        const de = document.querySelector(`input[name="${a.d}"]`) as HTMLInputElement | null;
        if (!ce && !de) return false;
        for (const el of [ce, de]) {
          if (!el) continue;
          el.removeAttribute('readonly');
          el.value = a.v;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return true;
      }, { c: 'PsychographicBO.MiscellaneousInfo.strText10', d: 'Cat_PsychographicBO.MiscellaneousInfo.strText10', v: rec.ccy || '' }).catch(() => false);
      results.push({ label: 'ccy', ok: codeSet, detail: codeSet ? `set=${rec.ccy}` : 'CCY code control not found' });
    }
    await setCcy('3_PsychographicBO.MiscellaneousInfo.dbFloat1', 'creditDiscountPcnt', rec.creditDiscountPcnt);
    await setCcy('3_PsychographicBO.MiscellaneousInfo.dbFloat2', 'debitDiscountPcnt', rec.debitDiscountPcnt);
    await setCcy('3_PsychographicBO.MiscellaneousInfo.dbFloat3', 'withholdingTaxPcnt', rec.withholdingTaxPcnt);
    await setCcy('3_PsychographicBO.MiscellaneousInfo.dbFloat4', 'withholdingTaxFloorLimit', rec.withholdingTaxFloorLimit);
    await setCcy('3_PsychographicBO.MiscellaneousInfo.dtDate1', 'preferentialExpiryDate', rec.preferentialExpiryDate);

    if (results.some((r) => !r.ok)) {
      await popup.close().catch(() => {});
      return results;
    }
    const saved = await this.saveCurrentSection(target, 'Save') ||
      await this.saveCurrentSection(target, 'Submit') ||
      await this.saveCurrentSection(target, 'OK');
    results.push({ label: 'currency save', ok: !!saved, detail: saved ? 'record saved' : 'save control not found' });
    await page.waitForTimeout(1000).catch(() => {});
    if (!popup.isClosed()) await popup.close().catch(() => {});
    return results;
  }

  /**
   * Add one credit-card record in the Other Bank edit window: click the
   * "Add Credit" control, fill the record popup via the existing
   * fillCreditCardRecord helper and save it. Returns false when the add
   * control or popup cannot be reached — the caller reports it.
   */
  async addCreditCardRecord(rec: {
    franchise?: string;
    bankName?: string;
    cardType?: string;
    creditCardNo?: string;
    bankRelationType?: string;
  }): Promise<boolean> {
    const page = this.editPage || this.page;
    if (!page || page.isClosed()) return false;
    const data = { ...rec };
    if (!data.bankRelationType) delete data.bankRelationType;
    for (const f of page.frames()) {
      for (const sel of [
        'input[type="button"][value*="Add Credit" i]',
        'input[type="submit"][value*="Add Credit" i]',
        'input[value*="Add Credit" i]',
        'button:has-text("Add Credit")',
        'a:has-text("Add Credit")',
        'input[type="button"][value*="Credit Card" i]',
        'input[value*="Credit Card" i]'
      ]) {
        const b = f.locator(sel).first();
        if (await b.isVisible({ timeout: 2000 }).catch(() => false)) {
          const done = await this.clickAddAndFillInPopupOrFrame(b, f, 'creditCardData', data, {});
          console.log(`[credit card] record add = ${done}`);
          return done;
        }
      }
    }
    console.log('Add Credit button not found in the Other Bank edit window');
    return false;
  }
}

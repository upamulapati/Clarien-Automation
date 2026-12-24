import { Page, Dialog, Frame, Locator } from '@playwright/test';
import { expect } from '@playwright/test';
import { AppConfig, VerificationOptions } from '../../config/crmTestData';
import { CrmBasePage } from './crmBasePage';
import { HomePage } from '../HomePages/HomePage';
import { readSharedState } from '../../helpers/sharedState';

// =====================================================================
// CrmVerificationPage — Entity Queue approval + 360° search assertion
// =====================================================================

export class CrmVerificationPage extends CrmBasePage {

  constructor(page: Page, config: AppConfig, lastDialogMessages: string[]) {
    super(page, config, lastDialogMessages);
  }

  async performVerification(options: VerificationOptions): Promise<void> {
    const page = this.page;
    const config = this.config;
    const lastDialogMessages = this.lastDialogMessages;
    let approvalConfirmed = false;
    let approvalSaved = false;
    let approveSelected = false;
    let saveClicked = false;
    let recordSelected = false;
    await page.waitForTimeout(config.timeouts.short);

    // Resolve CIF ID from options first, then shared-state.json (current run only).
    const state = readSharedState();
    const cifIdToApprove = options.cifId || state.cifId || state.cifs?.retail?.cifId || '';
    if (!cifIdToApprove) {
      throw new Error('No CIF ID available for verification');
    }

    // ================================================================
    // Step 1: Select CRM Solution
    // ================================================================
    console.log('=== Step 1: Select CRM Solution ===');
    await this.captureEvidence('V01 BEFORE verification CRM selection').catch(() => {});
    const homePage = new HomePage(page);
    await homePage.selectCRM();

    // ================================================================
    // Step 2: Wait for CRM to load
    // ================================================================
    console.log('=== Step 2: Wait for CRM to load ===');
    await this.waitForCRMLoad(page, config);
    await page.waitForTimeout(config.timeouts.medium);
    await this.captureEvidence(
      'V02 AFTER CRM load - BEFORE Entity Queue navigation'
    ).catch(() => {});

    // ================================================================
    // Step 3: Navigate to section > Entity Queue
    // ================================================================
    console.log(`=== Step 3: Navigate to ${options.sectionLabel} > Entity Queue ===`);

    const functionMainFrame = page.frame({ name: 'Functionmain' });
    if (functionMainFrame) {
      if (options.screenId === 'screen2') {
        const clicked = await functionMainFrame.evaluate((sid: string) => {
          const el = document.getElementById(sid);
          if (el) { el.click(); return sid; }
          const allEls = document.querySelectorAll('a, span, div, td');
          for (const e of allEls) {
            const text = (e as HTMLElement).innerText?.trim() || '';
            if (text === 'CIF Corporate' || text.includes('CIF Corporate')) {
              (e as HTMLElement).click(); return text;
            }
          }
          return '';
        }, options.screenId);
        console.log(`✓ Clicked ${options.sectionLabel}: ${clicked}`);
      } else {
        await functionMainFrame.evaluate((sid: string) => {
          const el = document.getElementById(sid);
          if (el) el.click();
        }, options.screenId);
        console.log(`✓ Clicked ${options.sectionLabel}`);
      }
      await page.waitForTimeout(config.timeouts.medium);
    }

    // Find menu frame and click Entity Queue
    let menuFrame: any = null;
    if (options.menuFrameName) {
      menuFrame = page.frame({ name: options.menuFrameName });
      if (menuFrame) {
        const topItems = await menuFrame.locator('span.submenuout').allInnerTexts().catch(() => []);
        console.log('Menu items: ' + topItems.map((t: string) => `"${t.trim()}"`).join(', '));

        const eqClicked = await menuFrame.evaluate(() => {
          // Search all view elements for "Entity Queue"
          for (const el of document.querySelectorAll('[id^="view"]')) {
            const text = (el as HTMLElement).innerText?.trim() || '';
            if (text === 'Entity Queue') {
              (el as HTMLElement).click(); return `${el.id}="${text}"`;
            }
          }
          const spans = document.querySelectorAll('span.submenuout, span, a, div');
          for (const span of spans) {
            const text = (span as HTMLElement).innerText?.trim() || '';
            if (text === 'Entity Queue' || text.includes('Entity Queue')) {
              (span as HTMLElement).click(); return `text: "${text}"`;
            }
          }
          return '';
        }).catch(() => '');

        if (eqClicked) {
          console.log(`✓ Clicked Entity Queue in frame "${options.menuFrameName}": ${eqClicked}`);
          await page.waitForTimeout(5000);
        } else {
          await this.clickMenuItem(menuFrame, page, 'Entity Queue', 5000);
        }
      }
    }

    if (!menuFrame) {
      menuFrame = await this.findMenuFrame(page, options.menuKeywords);
      if (menuFrame) {
        const topItems = await menuFrame.locator('span.submenuout').allInnerTexts().catch(() => []);
        console.log('Menu items: ' + topItems.map((t: string) => `"${t.trim()}"`).join(', '));
        await this.clickMenuItem(menuFrame, page, 'Entity Queue', 5000);
        console.log('✓ Clicked Entity Queue');
      } else {
        throw new Error('Menu frame not found — cannot navigate to Entity Queue');
      }
    }

    // ================================================================
    // Step 4: Find Entity Queue form and fill Entity ID
    // ================================================================
    console.log('=== Step 4: Find Entity Queue form and fill Entity ID ===');
    await page.waitForTimeout(config.timeouts.medium);
    await this.captureEvidence(
      'V03 AFTER Entity Queue navigation - BEFORE Entity ID entry'
    ).catch(() => {});

    console.log(`Filling Entity ID with CIF ID: ${cifIdToApprove}`);
    let cifFilled = '';

    for (const f of page.frames()) {
      if (cifFilled) break;
      try {
        const result = await f.evaluate((cifId: string) => {
          const selectors = [
            'input[name*="EntityId"]', 'input[name*="entityId"]', 'input[name*="Entity_Id"]',
            'input[name*="ENTITY_ID"]', 'input[name*="entityID"]', 'input[name*="entid"]',
            'input[name*="FilterParam"]'
          ];
          for (const sel of selectors) {
            const el = document.querySelector(sel) as HTMLInputElement;
            if (el && el.getBoundingClientRect().width > 0) {
              el.value = cifId;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              el.dispatchEvent(new Event('blur', { bubbles: true }));
              return `filled via ${sel} (name=${el.name})`;
            }
          }
          const tds = Array.from(document.querySelectorAll('td'));
          for (const td of tds) {
            const txt = td.innerText?.trim();
            if (txt && (txt === 'Entity ID' || txt.includes('Entity ID'))) {
              let nextTd = td.nextElementSibling;
              while (nextTd) {
                const inp = nextTd.querySelector('input') as HTMLInputElement;
                if (inp) {
                  inp.value = cifId;
                  inp.dispatchEvent(new Event('change', { bubbles: true }));
                  inp.dispatchEvent(new Event('blur', { bubbles: true }));
                  return `filled via label proximity (name=${inp.name})`;
                }
                nextTd = nextTd.nextElementSibling;
              }
              const row = td.closest('tr');
              if (row) {
                const inp = row.querySelector('input[type="text"], input:not([type])') as HTMLInputElement;
                if (inp && !inp.readOnly && !inp.disabled) {
                  inp.value = cifId;
                  inp.dispatchEvent(new Event('change', { bubbles: true }));
                  inp.dispatchEvent(new Event('blur', { bubbles: true }));
                  return `filled via row proximity (name=${inp.name})`;
                }
              }
            }
          }
          return '';
        }, cifIdToApprove).catch(() => '');
        if (result) { cifFilled = result; console.log(`✓ Entity ID filled in frame "${f.name()}": ${result}`); }
      } catch (_) {}
    }

    // Last resort fallback
    if (!cifFilled) {
      for (const f of page.frames()) {
        if (cifFilled) break;
        const u = f.url();
        if (!u.includes('EntityModFilter') && f.name() !== 'userArea' && f.name() !== 'process') continue;
        try {
          const result = await f.evaluate((cifId: string) => {
            const allInputs = document.querySelectorAll('input[type="text"], input:not([type])');
            for (const inp of allInputs) {
              const el = inp as HTMLInputElement;
              if (el.getBoundingClientRect().width > 0 && !el.value && !el.readOnly && !el.disabled) {
                el.value = cifId;
                el.dispatchEvent(new Event('change', { bubbles: true }));
                el.dispatchEvent(new Event('blur', { bubbles: true }));
                return `filled last-resort input (name=${el.name})`;
              }
            }
            return '';
          }, cifIdToApprove).catch(() => '');
          if (result) { cifFilled = result; console.log(`✓ Entity ID filled (last-resort) in frame "${f.name()}": ${result}`); }
        } catch (_) {}
      }
    }

    if (!cifFilled) console.log('⚠ Could not fill Entity ID field in any frame');
    if (cifFilled) {
      await this.captureEvidence(
        'V04 AFTER Entity ID entry - BEFORE Get',
        { cifId: cifIdToApprove },
        page
      ).catch(() => {});
    }

    // ================================================================
    // Step 5: Click the Get button
    // ================================================================
    console.log('=== Step 5: Click Get button ===');
    let getClicked = false;
    for (const f of page.frames()) {
      if (getClicked) break;
      try {
        const clicked = await f.evaluate(() => {
          const btns = document.querySelectorAll('input[type="button"], input[type="submit"], button, input[value="Get"]');
          for (const btn of btns) {
            const val = (btn as HTMLInputElement).value || btn.textContent || '';
            if (val.trim() === 'Get' || val.trim() === 'Get ') {
              const r = (btn as HTMLElement).getBoundingClientRect();
              if (r.width > 0 && r.height > 0) { (btn as HTMLElement).click(); return true; }
            }
          }
          return false;
        }).catch(() => false);
        if (clicked) { console.log(`✓ Get button clicked in frame "${f.name()}"`); getClicked = true; }
      } catch (_) {}
    }
    if (!getClicked) console.log('⚠ Get button not found in any frame');
    if (getClicked) {
      await this.captureEvidence(
        'V05 AFTER Get - pending queue record displayed',
        undefined,
        page
      ).catch(() => {});
    }
    await page.waitForTimeout(config.timeouts.medium);

    // Check if Entity ID was invalid — retry with empty search to get all pending items
    const entityInvalid = lastDialogMessages.slice(-5).some(m => /entity.*(id|ID).*(invalid|not found)/i.test(m));
    if (entityInvalid) {
      console.log('⚠ Entity ID invalid — retrying Get without CIF ID to list all pending items...');
      // Clear the CIF ID field and retry Get
      for (const f of page.frames()) {
        try {
          await f.evaluate(() => {
            document.querySelectorAll('input[type="text"], input:not([type])').forEach(el => {
              const inp = el as HTMLInputElement;
              if (inp.name && (inp.name.includes('cif') || inp.name.includes('entity') || inp.name.includes('Entity') || inp.name.includes('CIF') || inp.name.includes('FilterParam'))) {
                if (!inp.readOnly && !inp.disabled && inp.getBoundingClientRect().width > 0) {
                  inp.value = '';
                  inp.dispatchEvent(new Event('change', { bubbles: true }));
                }
              }
            });
          }).catch(() => {});
        } catch (_) {}
      }
      // Click Get again
      for (const f of page.frames()) {
        try {
          const clicked = await f.evaluate(() => {
            const btns = document.querySelectorAll('input[type="button"], input[type="submit"], button, input[value="Get"]');
            for (const btn of btns) {
              const val = (btn as HTMLInputElement).value || btn.textContent || '';
              if (val.trim() === 'Get' || val.trim() === 'Get ') {
                const r = (btn as HTMLElement).getBoundingClientRect();
                if (r.width > 0 && r.height > 0) { (btn as HTMLElement).click(); return true; }
              }
            }
            return false;
          }).catch(() => false);
          if (clicked) { console.log('✓ Get button clicked (empty search)'); break; }
        } catch (_) {}
      }
      await page.waitForTimeout(config.timeouts.medium);

      // List all pending records to find the CIF
      for (const f of page.frames()) {
        try {
          const content = await f.content();
          if (!content || !content.includes(cifIdToApprove)) continue;
          const links = await f.evaluate((cifId: string) => {
            const result: string[] = [];
            document.querySelectorAll('a, td').forEach(el => {
              const text = (el as HTMLElement).textContent?.trim() || '';
              if (text.includes(cifId)) result.push(`${el.tagName}: "${text.substring(0, 100)}"`);
            });
            return result;
          }, cifIdToApprove).catch(() => []);
          if (links.length > 0) console.log(`  Found CIF in pending records (frame "${f.name()}"): ${links.slice(0, 3).join(', ')}`);
        } catch (_) {}
      }
    }

    // ================================================================
    // Step 6: Multi-step KYC + Approval verification in Entity Queue
    // ================================================================
    console.log('=== Step 6: Multi-step KYC + Approval verification ===');
    const approvalOutcome = await this.approveViaEntityQueue(cifIdToApprove, options);
    recordSelected = approvalOutcome.recordSelected;
    approveSelected = approvalOutcome.approveSelected;
    saveClicked = approvalOutcome.saveClicked;
    approvalSaved = approvalOutcome.approvalSaved;
    approvalConfirmed = approvalOutcome.approvalSaved && approvalOutcome.approvalConfirmed;
    if (approvalOutcome.stepDetails.length) {
      console.log('Approval step details:');
      for (const detail of approvalOutcome.stepDetails) console.log(`  - ${detail}`);
    }

    expect(
      approvalSaved,
      'Approval form must be saved before 360-degree verification. Steps: ' + approvalOutcome.stepDetails.join(' | ')
    ).toBe(true);

    // ================================================================
    // Step 10: Navigate to 360 Degrees View > Search Entity
    // ================================================================
    console.log(`=== Step 10: Navigate to 360 Degrees View > ${options.searchMenuItem} ===`);
    await this.captureEvidence(
      `V11 BEFORE 360 navigation to ${options.searchMenuItem}`
    ).catch(() => {});

    let funcMainFrame = page.frame({ name: 'Functionmain' });
    if (!funcMainFrame) {
      // Wait for main page frame structure to reestablish after popup
      for (let attempt = 0; attempt < 5 && !funcMainFrame; attempt++) {
        await page.waitForTimeout(3000);
        funcMainFrame = page.frame({ name: 'Functionmain' });
      }
    }
    if (funcMainFrame) {
      await funcMainFrame.evaluate(() => { const el = document.getElementById('screen0'); if (el) el.click(); });
      console.log('✓ Clicked 360 Degrees View');
      await page.waitForTimeout(config.timeouts.medium);
    } else {
      console.log('⚠ Functionmain frame not found for 360 Degrees View navigation');
    }

    let menuFrame360: any = null;
    for (const f of page.frames()) {
      try {
        const spans = await f.locator('span.submenuout').all();
        if (spans.length === 0) continue;
        const content = await f.content();
        if (content && (content.includes(options.searchMenuItem) || content.includes('360'))) {
          menuFrame360 = f;
          console.log(`✓ Found 360° menu frame: "${f.name()}" (${spans.length} menu spans)`);
          break;
        }
      } catch (_) {}
    }
    if (!menuFrame360) menuFrame360 = await this.findMenuFrame(page);

    if (menuFrame360) {
      const menuItems360 = await menuFrame360.locator('span.submenuout').allInnerTexts();
      console.log('360° Menu items: ' + menuItems360.map((t: string) => `"${t.trim()}"`).join(', '));
      await this.clickMenuItem(menuFrame360, page, options.searchMenuItem, 5000);
      console.log(`✓ Clicked ${options.searchMenuItem}`);
    } else {
      console.log(`⚠ Menu frame not found for ${options.searchMenuItem}`);
    }
    await page.waitForTimeout(config.timeouts.long);

    // ================================================================
    // Step 11: Fill CIF ID and Submit in Search Entity
    // ================================================================
    console.log(`=== Step 11: Fill CIF ID and Submit in ${options.searchMenuItem} ===`);
    await this.captureEvidence(
      `V12 AFTER 360 navigation - BEFORE CIF ID entry in ${options.searchMenuItem}`
    ).catch(() => {});

    let searchFormFrame: any = null;
    const dataAreaFrame = page.frame({ name: 'DataAreaFrm' });
    if (dataAreaFrame) {
      try {
        const content = await dataAreaFrame.content();
        if (content && (content.includes(options.searchCriteria) || content.includes('Search Criteria'))) {
          searchFormFrame = dataAreaFrame;
          console.log(`✓ Found ${options.searchCriteria} in DataAreaFrm`);
        }
      } catch (_) {}
    }
    if (!searchFormFrame) {
      for (const f of page.frames()) {
        try {
          const content = await f.content();
          if (content && (content.includes(options.searchCriteria) || content.includes('Search Criteria'))) {
            searchFormFrame = f;
            console.log(`✓ Found ${options.searchCriteria} in frame "${f.name()}"`);
            break;
          }
        } catch (_) {}
      }
    }

    let searchFormFilled = false;
    if (searchFormFrame) {
      const fillResult = await searchFormFrame.evaluate((cifId: string) => {
        const nameSelectors = [
          'input[name="cifID"]', 'input[name="cifId"]', 'input[name="CIF_ID"]',
          'input[name="CIFID"]', 'input[name="cif_id"]',
          'input[name="AccountBO.cifID"]', 'input[name="AccountBO.CIF_ID"]',
          'input[name="CorporateBO.cifID"]', 'input[name="CorporateModBO.cifID"]'
        ];
        for (const sel of nameSelectors) {
          const el = document.querySelector(sel) as HTMLInputElement;
          if (el && el.getBoundingClientRect().width > 0) {
            el.value = cifId;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.dispatchEvent(new Event('blur', { bubbles: true }));
            return `filled via ${sel} (name=${el.name})`;
          }
        }
        const allCells = document.querySelectorAll('td, th, span, label');
        for (const cell of allCells) {
          const text = cell.textContent?.trim();
          if (text !== 'CIF ID' && text !== 'CIF ID.') continue;
          let sibling = cell.nextElementSibling;
          while (sibling) {
            const inp = sibling.querySelector('input[type="text"], input:not([type])') as HTMLInputElement;
            if (inp && inp.getBoundingClientRect().width > 0 && !inp.readOnly && !inp.disabled) {
              inp.value = cifId;
              inp.dispatchEvent(new Event('change', { bubbles: true }));
              inp.dispatchEvent(new Event('blur', { bubbles: true }));
              return `filled via CIF ID label proximity (name=${inp.name})`;
            }
            sibling = sibling.nextElementSibling;
          }
          const row = cell.closest('tr');
          if (row) {
            const rowInputs = row.querySelectorAll('input[type="text"], input:not([type])');
            for (const ri of rowInputs) {
              const inp = ri as HTMLInputElement;
              if (inp.getBoundingClientRect().width > 0 && !inp.readOnly && !inp.disabled) {
                inp.value = cifId;
                inp.dispatchEvent(new Event('change', { bubbles: true }));
                inp.dispatchEvent(new Event('blur', { bubbles: true }));
                return `filled via CIF ID row proximity (name=${inp.name})`;
              }
            }
          }
        }
        return '';
      }, cifIdToApprove).catch(() => '');

      if (fillResult) {
        console.log(`✓ CIF ID filled: ${fillResult}`);
        searchFormFilled = true;
        await this.captureEvidence(
          'V13 AFTER 360 CIF ID entry - BEFORE search submit',
          { cifId: cifIdToApprove },
          page
        ).catch(() => {});
      } else {
        console.log('⚠ Could not find CIF ID field in the search form');
      }

      // Click Submit button — search ALL frames
      let submitClicked = '';
      for (const f of page.frames()) {
        if (submitClicked) break;
        try {
          const result = await f.evaluate(() => {
            const allBtns = document.querySelectorAll('input[type="button"], input[type="submit"], input[name="Submit"], button');
            for (const btn of allBtns) {
              const val = ((btn as HTMLInputElement).value || btn.textContent || '').trim();
              if (val === 'Submit') {
                (btn as HTMLElement).click();
                return `clicked "${val}" (name=${(btn as HTMLInputElement).name}, type=${(btn as HTMLInputElement).type})`;
              }
            }
            return '';
          }).catch(() => '');
          if (result) {
            submitClicked = result;
            console.log(`✓ Submit clicked in frame "${f.name()}": ${result}`);
          }
        } catch (_) {}
      }
      if (!submitClicked) console.log('⚠ Submit button not found in any frame');
    } else {
      console.log(`⚠ Could not find ${options.searchCriteria} form in any frame`);
    }

    await page.waitForTimeout(config.timeouts.long);

    // ================================================================
    // Step 12: Assert CIF record is present with status indicator
    // ================================================================
    console.log(`=== Step 12: Assert CIF record present with ${options.statusLabel} status ===`);

    for (const f of page.frames()) {
      try {
        const content = await f.content();
        if (!content) continue;
        const hasCifId = content.includes(cifIdToApprove);
        const hasResults = content.includes('Search Results') || content.includes('search results');
        if (hasCifId || hasResults) {
          console.log(`  Frame "${f.name()}" -> hasCifId: ${hasCifId}, hasResults: ${hasResults}, url: ${f.url().substring(0, 80)}`);
        }
      } catch (_) {}
    }

    let cifRecordFound = false;
    let statusTickFound = false;

    const allFrames = page.frames();
    for (const f of allFrames) {
      try {
        const content = await f.content();
        if (!content || !content.includes(cifIdToApprove)) continue;
        const hasResultsFrame = content.includes('Search Results') || content.includes('Customer Search') || content.includes('Corporate Search') || content.includes('search result');
        if (!hasResultsFrame) continue;

        cifRecordFound = true;
        console.log(`✓ CIF record found in search results (frame "${f.name()}")`);
        await this.dumpFrameHtml(f, `${options.screenshotPrefix || 'verify'}-360-search-result-frame-${f.name()}`).catch(() => {});

        const statusResult = await f.evaluate((args: { cifId: string; statusLabel: string }) => {
          const { cifId, statusLabel } = args;
          const statusNorm = (statusLabel || '').toLowerCase();

          const basePositive = ['tick','check','green','approved','approve','yes','true','success','ok','selected','select','complete','completed','checked','tick_mark','authorized','authorise','authorize','accepted','accept'];
          const baseNegative = ['cross','red','inactive','block','blocked','frozen','denied','deny','reject','rejected','failed','failure','false','no','unauthorized','unauthorise','unauthorize','declined','decline','cancel','fatal','error','invalid'];
          const positive: string[] = [...basePositive];
          const negative: string[] = [...baseNegative];

          if (statusNorm.includes('suspend')) {
            positive.push('suspended','suspend_flag="y"','record_status="s"','record_status="suspended"','alt="suspended"','title="suspended"');
            negative.push('approved','active','unsuspended','un-suspended','suspend_flag="n"','record_status="a"','record_status="approved"','alt="approved"','title="approved"','alt="active"','title="active"');
          } else {
            positive.push('active','approved','unsuspended','un-suspended','record_status="a"','record_status="approved"','suspend_flag="n"','alt="approved"','title="approved"','alt="active"','title="active"');
            negative.push('suspended','suspend_flag="y"','record_status="s"','record_status="suspended"','alt="suspended"','title="suspended"');
          }

          const isMatch = (haystack: string, words: string[]) => {
            for (const word of words) {
              const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const re = new RegExp('\\b' + escaped + '\\b', 'i');
              if (re.test(haystack)) return true;
            }
            return false;
          };

          const findInDom = (onlyVisible: boolean) => {
            const allEls = Array.from(document.querySelectorAll('td, th, a, span, div, li, label, p, input, button'));
            return allEls.filter(el => {
              if (onlyVisible) {
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0) return false;
              }
              const text = (el.textContent || '').trim();
              const title = (el.getAttribute('title') || '').trim();
              if (text.includes(cifId) || title.includes(cifId)) return true;
              const href = (el.getAttribute('href') || '').trim();
              const onclick = (el.getAttribute('onclick') || '').trim();
              const value = ((el as HTMLInputElement).value || '').trim();
              return href.includes(cifId) || onclick.includes(cifId) || value.includes(cifId);
            });
          };

          const getRow = (el: Element) => {
            let row = el.closest('tr') || el.closest('li');
            if (row) return row;
            const cell = el.closest('td') || el.closest('th');
            if (cell && cell.parentElement) return cell.parentElement;
            if (el.parentElement) return el.parentElement;
            return null;
          };

          const analyzeRows = (matches: Element[]) => {
            const rows = new Set<Element>();
            for (const el of matches) {
              const row = getRow(el);
              if (row) rows.add(row);
            }
            if (rows.size === 0) {
              return { found: false, negative: false, detail: `CIF id matched ${matches.length} element(s) but no row container` };
            }

            let debugRow: string[] = [];
            for (const row of Array.from(rows)) {
              const cells = row.tagName === 'TR' || row.tagName === 'LI'
                ? Array.from(row.querySelectorAll('td, th'))
                : Array.from(row.children);
              const positives: string[] = [];
              const rowTextPreview = (row.textContent || '').replace(/\s+/g, ' ').trim().substring(0, 160);
              const rowClass = ((row as HTMLElement).className || '').trim();
              debugRow.push(`row class="${rowClass}" text="${rowTextPreview}"`);

              const rowMeta = `${row.tagName} ${rowClass} ${(row as HTMLElement).style?.backgroundColor || ''}`.toLowerCase();
              if (isMatch(rowMeta, positive)) positives.push(`rowClass[${rowClass}]`);
              if (isMatch(rowMeta, negative)) return { found: false, negative: true, detail: `negative status found in row class: "${rowClass}"`, debug: debugRow.join('\\n') };

              for (let idx = 0; idx < cells.length; idx++) {
                const cell = cells[idx] as HTMLElement;
                const cellText = (cell.textContent || '').trim().toLowerCase();
                debugRow.push(`  cell[${idx}]="${(cell.textContent || '').replace(/\s+/g, ' ').trim().substring(0, 80)}"`);
                if (cellText) {
                  if (isMatch(cellText, positive)) {
                    positives.push(`text[${idx}]="${cellText}"`);
                  } else if (isMatch(cellText, negative)) {
                    return { found: false, negative: true, detail: `negative status text in row: "${cellText}"`, debug: debugRow.join('\\n') };
                  }
                }
                const icons = Array.from(cell.querySelectorAll('img, i, svg, span, input[type="image"], input[type="checkbox"]'));
                for (const icon of icons) {
                  const he = icon as HTMLElement;
                  const checked = (icon as HTMLInputElement).checked ? 'checked' : '';
                  const combined = `${icon.tagName} ${he.className || ''} ${icon.getAttribute('src') || ''} ${icon.getAttribute('alt') || ''} ${icon.getAttribute('title') || ''} ${checked} ${icon.getAttribute('data-state') || ''}`.toLowerCase();
                  if (isMatch(combined, positive)) {
                    positives.push(`icon[${idx}]="${combined.substring(0, 80)}"`);
                  } else if (isMatch(combined, negative)) {
                    return { found: false, negative: true, detail: `negative status icon in row: "${combined.substring(0, 80)}"`, debug: debugRow.join('\\n') };
                  }
                }
              }
              if (positives.length > 0) {
                return { found: true, negative: false, detail: `positive status found in row: ${positives.join(', ')}` };
              }
            }
            return { found: false, negative: false, detail: `CIF id matched ${matches.length} element(s) and ${rows.size} row(s) but no positive status indicator`, debug: debugRow.join('\\n') };
          };

          const matches = findInDom(true);
          if (matches.length > 0) return analyzeRows(matches);

          // Fallback: parse the frame HTML to locate the result table row
          const html = (document.documentElement && document.documentElement.innerHTML) || '';
          const rowRegex = /<tr\b[\s\S]*?<\/tr>/gi;
          const lowerCif = cifId.toLowerCase();
          let fallbackDetail = 'CIF id not found in any table row';
          let rowMatch: RegExpExecArray | null;
          while ((rowMatch = rowRegex.exec(html)) !== null) {
            const rowHtml = rowMatch[0];
            const lowerRow = rowHtml.toLowerCase();
            if (!lowerRow.includes(lowerCif)) continue;
            if (lowerRow.includes('<script')) continue; // skip script/header rows

            const posTokens = statusNorm.includes('suspend')
              ? ['suspended','suspend_flag="y"','record_status="s"','record_status="suspended"','alt="suspended"','title="suspended"']
              : ['approved','active','record_status="a"','record_status="approved"','suspend_flag="n"','unsuspended','un-suspended','alt="approved"','title="approved"','alt="active"','title="active"'];
            const negTokens = statusNorm.includes('suspend')
              ? ['unsuspended','un-suspended','suspend_flag="n"','record_status="a"','record_status="approved"','alt="approved"','title="approved"','alt="active"','title="active"']
              : ['suspended','suspend_flag="y"','record_status="s"','record_status="suspended"','alt="suspended"','title="suspended"'];

            for (const t of posTokens) {
              if (lowerRow.includes(t)) return { found: true, negative: false, detail: `status token "${t}" found in row HTML` };
            }
            for (const t of negTokens) {
              if (lowerRow.includes(t)) return { found: false, negative: true, detail: `negative status token "${t}" found in row HTML` };
            }
            fallbackDetail = 'table row found but no clear status token';
          }
          return { found: false, negative: false, detail: fallbackDetail };
        }, { cifId: cifIdToApprove, statusLabel: options.statusLabel }).catch((e: any) => ({ found: false, negative: false, detail: `evaluate error: ${e?.message || e}` }));

        if (statusResult.found) {
          statusTickFound = true;
          console.log(`✓ Status confirmed: ${statusResult.detail}`);
          break;
        } else if (statusResult.negative) {
          console.log(`✗ Status check negative: ${statusResult.detail}`);
        } else {
          console.log(`⚠ Status check: ${statusResult.detail}`);
          if ((statusResult as any).debug) console.log(`  DOM debug:\n${(statusResult as any).debug}`);
        }
      } catch (_) {}
    }

    await this.captureEvidence(
      `V14 AFTER search submit - ${options.statusLabel} status confirmed`,
      { cifId: cifIdToApprove, status: options.statusLabel }
    );
    console.log('📸 360° Search Results evidence captured');

    expect(cifRecordFound, `CIF record ${cifIdToApprove} should be present in Customer Search Results`).toBe(true);
    expect(statusTickFound, `CIF record ${cifIdToApprove} status should show ${options.statusLabel} indicator`).toBe(true);

    console.log(`✅ ${options.summaryTitle} completed successfully`);

    console.log(`\n=== ${options.summaryTitle} Summary ===`);
    console.log(`  CIF ID: ${cifIdToApprove}`);
    console.log(`  User: ${config.username}`);
    console.log(`  ${recordSelected ? '✓' : '✗'} Entity Queue record selected`);
    console.log(`  ${approveSelected ? '✓' : '✗'} Approve/Authorize decision selected`);
    console.log(`  ${saveClicked ? '✓' : '✗'} Approval save button clicked`);
    console.log(`  ${approvalSaved ? '✓' : '✗'} Approval workflow completed`);
    console.log(`  ${cifRecordFound ? '✓' : '✗'} CIF record found in 360° search results`);
    console.log(`  ${statusTickFound ? '✓' : '✗'} CIF status shows ${options.statusLabel} indicator`);
    console.log(`=== ${options.summaryTitle} ${statusTickFound ? 'completed' : 'FAILED'} ===`);

    await new HomePage(page).logout();
  }

  // =====================================================================
  // approveViaEntityQueue — robust multi-step approval (KYC + Approval)
  // =====================================================================
  private async approveViaEntityQueue(
    cifId: string,
    options: VerificationOptions
  ): Promise<{
    pendingRecordExists: boolean;
    recordSelected: boolean;
    currentProcessStepOpened: boolean;
    approveSelected: boolean;
    saveClicked: boolean;
    approvalSaved: boolean;
    approvalConfirmed: boolean;
    stepDetails: string[];
  }> {
    const page = this.page;
    const config = this.config;
    const lastDialogMessages = this.lastDialogMessages;
    const CIF_NOZERO = cifId.replace(/^0+/, '');
    const getLastDialog = () => (lastDialogMessages.length ? lastDialogMessages[lastDialogMessages.length - 1] : '');

    const outcome = {
      pendingRecordExists: false,
      recordSelected: false,
      currentProcessStepOpened: false,
      approveSelected: false,
      saveClicked: false,
      approvalSaved: false,
      approvalConfirmed: false,
      stepDetails: [] as string[]
    };

    const ctx = page.context();
    const allPages = (): Page[] => ctx.pages().filter((p) => !p.isClosed());
    const allFrames = (): Frame[] => allPages().flatMap((p) => p.frames()).filter((f) => !f.isDetached());
    const mainFrames = (): Frame[] => page.frames().filter((f) => !f.isDetached());

    // ----- Queue helpers (main page only) -----
    const findSelect = async (re: RegExp): Promise<Locator | null> => {
      for (const f of page.frames()) {
        let selects: Locator[] = [];
        try { selects = await f.locator('select:visible').all(); } catch { continue; }
        for (const s of selects) {
          const opts = (await s.locator('option').allTextContents().catch(() => [])).map((o) => o.trim());
          if (opts.some((o) => re.test(o))) return s;
        }
      }
      return null;
    };
    const selectBy = async (re: RegExp, label: string): Promise<boolean> => {
      const sel = await findSelect(re);
      if (sel) await sel.selectOption({ label }, { timeout: 5000 }).catch(() => {});
      return !!sel;
    };
    const isQueueFormFrame = async (f: Frame): Promise<boolean> => {
      let sels: Locator[] = [];
      try { sels = await f.locator('select:visible').all(); } catch { return false; }
      for (const s of sels) {
        const opts = (await s.locator('option').allTextContents().catch(() => [])).map((o) => o.trim());
        if (opts.some((o) => /^Self$/i.test(o))) return true;
      }
      return false;
    };
    const clickToolbarBtn = async (value: string): Promise<boolean> => {
      const re = new RegExp(`^\\s*${value}\\s*$`, 'i');
      for (const f of page.frames()) {
        const btns = await f.locator('input[type="submit"], input[type="button"], button').all().catch(() => []);
        for (const btn of btns) {
          if (!(await btn.isVisible().catch(() => false))) continue;
          const label =
            ((await btn.getAttribute('value').catch(() => '')) || (await btn.innerText().catch(() => '')) || '').trim();
          if (re.test(label)) {
            await btn.scrollIntoViewIfNeeded().catch(() => {});
            await btn.click({ timeout: 5000 }).catch(() => {});
            console.log(`[toolbar] clicked "${label}" in ${f.url().slice(-45)}`);
            return true;
          }
        }
      }
      return false;
    };
    const recordRowFrame = async (): Promise<Frame | null> => {
      for (const f of page.frames()) {
        for (const id of [cifId, CIF_NOZERO]) {
          const cell = f.locator(`a:has-text("${id}"), td:has-text("${id}")`).first();
          if (await cell.isVisible().catch(() => false)) return f;
        }
      }
      return null;
    };
    const fillEntityId = async (): Promise<boolean> => {
      for (const f of page.frames()) {
        if (!(await isQueueFormFrame(f))) continue;
        const candidates = await f.locator('input[type="text"]:visible, input:not([type]):visible').all().catch(() => []);
        let inp = f.locator('xpath=//*[normalize-space()="Entity ID"]/following::input[not(@type) or @type="text"][1]').first();
        if (!(await inp.isVisible().catch(() => false)) && candidates.length) {
          inp = candidates[candidates.length - 1];
        }
        if (await inp.isVisible().catch(() => false)) {
          await inp.click({ timeout: 3000 }).catch(() => {});
          await inp.fill('', { timeout: 3000 }).catch(() => {});
          await inp.fill(cifId, { timeout: 5000 }).catch(() => {});
          const v = await inp.inputValue().catch(() => '');
          console.log(`[entityId] filled = "${v}"`);
          return v.includes(cifId);
        }
      }
      console.log('[entityId] WARNING - Entity ID field not found');
      return false;
    };
    const selectFirstGroup = async (): Promise<boolean> => {
      for (const f of page.frames()) {
        if (!(await isQueueFormFrame(f))) continue;
        for (const s of await f.locator('select').all().catch(() => [])) {
          const opts = (await s.locator('option').allTextContents().catch(() => [])).map((o) => o.trim());
          if (opts.some((o) => /\[\s*Group\s*\]/i.test(o))) {
            const real = opts.find((o) => o && !/\[\s*Group\s*\]|select/i.test(o));
            if (real) {
              await s.selectOption({ label: real }, { timeout: 5000 }).catch(() => {});
              console.log(`[group] selected "${real}"`);
              return true;
            }
          }
        }
      }
      return false;
    };
    const runSearch = async (tray: string, withId: boolean, withAction = false): Promise<Frame | null> => {
      await selectBy(new RegExp(`^${tray}$`, 'i'), tray);
      await page.waitForTimeout(1000);
      await selectBy(/^Customer$/i, 'Customer');
      if (withAction) await selectBy(/Submitted For Approval/i, 'Submitted For Approval');
      if (/Business Center Group/i.test(tray)) {
        await selectFirstGroup();
        await page.waitForTimeout(800);
      }
      if (withId) {
        const filled = await fillEntityId();
        console.log(`[search] Entity ID filled = ${filled}`);
      }
      let got = await clickToolbarBtn('Get');
      if (!got) {
        await page.waitForTimeout(800);
        got = await clickToolbarBtn('Get');
      }
      console.log(`[search] ${tray} Get clicked = ${got}`);
      await page.waitForTimeout(2500);
      return recordRowFrame();
    };

    // ----- Approval-form helpers (search main page + popups) -----
    const clickControl = async (p: Page, re: RegExp): Promise<string | null> => {
      for (const f of p.frames()) {
        const loc = f.locator('input[type="button"], input[type="submit"], button, a').filter({ hasText: re }).first();
        if (await loc.isVisible().catch(() => false)) {
          const v =
            (await loc.getAttribute('value').catch(() => '')) || (await loc.innerText().catch(() => '')) || re.source;
          await loc.scrollIntoViewIfNeeded().catch(() => {});
          await loc.click({ timeout: 5000 }).catch(() => {});
          return v.trim();
        }
      }
      for (const f of p.frames()) {
        const inputs = await f.locator('input[type="button"], input[type="submit"]').all().catch(() => []);
        for (const inp of inputs) {
          const v = (await inp.getAttribute('value').catch(() => '')) || '';
          if (re.test(v) && (await inp.isVisible().catch(() => false))) {
            await inp.scrollIntoViewIfNeeded().catch(() => {});
            await inp.click({ timeout: 5000 }).catch(() => {});
            return v.trim();
          }
        }
      }
      return null;
    };
    const clickAcrossPages = async (re: RegExp): Promise<string | null> => {
      for (const p of allPages()) {
        const r = await clickControl(p, re).catch(() => null);
        if (r) return r;
      }
      return null;
    };
    const decisionSelect = async (label: RegExp): Promise<boolean> => {
      for (const f of allFrames()) {
        let sels: Locator[] = [];
        try { sels = await f.locator('select:visible').all(); } catch { continue; }
        for (const s of sels) {
          for (const opt of await s.locator('option').all().catch(() => [])) {
            const text = ((await opt.textContent().catch(() => '')) || '').trim();
            const value = (await opt.getAttribute('value').catch(() => '')) || '';
            if (label.test(text)) {
              await s.selectOption(value ? { value } : { label: text }, { timeout: 5000 }).catch(() => {});
              console.log(`[decision] selected "${text.slice(-20)}" value="${value}"`);
              return true;
            }
          }
        }
      }
      return false;
    };
    const fillApprovalRemarks = async (remarks: string): Promise<boolean> => {
      for (const f of allFrames()) {
        const field = f.locator('textarea[name="Remarks"]:visible').first();
        if (!(await field.isVisible().catch(() => false))) continue;
        await field.fill(remarks);
        await field.dispatchEvent('change').catch(() => {});
        await field.dispatchEvent('blur').catch(() => {});
        console.log(`[approval] Remarks populated: "${remarks}"`);
        return true;
      }
      return false;
    };
    const findApprovalFormPage = async (): Promise<Page | null> => {
      for (const approvalPage of allPages()) {
        for (const frame of approvalPage.frames()) {
          const decision = frame.locator('select[name="Decision"]:visible').first();
          if (await decision.isVisible().catch(() => false)) return approvalPage;
        }
      }
      return null;
    };
    const clickKyc = async (): Promise<string | null> => {
      for (const f of allFrames()) {
        const link = f
          .locator('a:has-text("Process Time"), a:has-text("KYCDecision"), a:has-text("Approval")')
          .first();
        if (await link.isVisible().catch(() => false)) {
          const t = ((await link.innerText().catch(() => '')) || '').trim();
          await link.scrollIntoViewIfNeeded().catch(() => {});
          await link.click({ timeout: 5000 }).catch(() => {});
          console.log(`[process-step] process-step link "${t.slice(0, 30)}" clicked in ${f.url().slice(-45)}`);
          return t;
        }
      }
      return null;
    };
    const openProcessStepWindow = async (approvalStep: number): Promise<Page | null> => {
      for (const f of allFrames()) {
        const tab = f
          .locator('a:has-text("Current Process Step"), td:has-text("Current Process Step"), span:has-text("Current Process Step")')
          .last();
        if (await tab.isVisible().catch(() => false)) {
          await this.captureEvidence(
            `V08.${approvalStep} BEFORE opening Current Process Step`,
            undefined,
            page
          ).catch(() => {});
          await tab.scrollIntoViewIfNeeded().catch(() => {});
          await tab.click({ timeout: 5000 }).catch(() => {});
          outcome.currentProcessStepOpened = true;
          await this.captureEvidence(
            `V09.${approvalStep} AFTER opening Current Process Step`,
            undefined,
            page
          ).catch(() => {});
          console.log(`[process-step] Current Process Step tab clicked in ${f.url().slice(-45)}`);
          break;
        }
      }
      await page.waitForTimeout(1500).catch(() => {});
      const winPromise = ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null);
      for (const f of allFrames()) {
        const icon = f
          .locator('a[title*="Window" i], img[title*="Window" i], a[title*="New" i], img[title*="New" i], [onclick*="window.open" i], [onclick*="NewWindow" i], [onclick*="newWindow" i]')
          .first();
        if (await icon.isVisible().catch(() => false)) {
          await icon.scrollIntoViewIfNeeded().catch(() => {});
          await icon.click({ timeout: 4000 }).catch(() => {});
          break;
        }
      }
      const win = await winPromise;
      if (win && !win.isClosed()) await win.waitForLoadState('domcontentloaded').catch(() => {});
      await page.waitForTimeout(1500).catch(() => {});
      return win;
    };
    const reselectAndOpenStepWindow = async (approvalStep: number): Promise<Page | null> => {
      if (page.isClosed()) return null;
      let rf = await recordRowFrame();
      for (let attempt = 0; attempt < 5 && !rf; attempt++) {
        console.log(`[process-step] re-searching queue for next step (attempt ${attempt})...`);
        rf = await runSearch('Self', true, true).catch(() => null);
        if (rf) break;
        if (/already approved/i.test(getLastDialog())) break;
        await page.waitForTimeout(3000).catch(() => {});
      }
      if (!rf) {
        outcome.stepDetails.push('Record not found on re-search; next step unavailable');
        console.log('[process-step] record not found on re-search');
        return null;
      }
      let cb = rf.locator('input[type="checkbox"][onclick*="AddSelectedRowToList"]').first();
      if (!(await cb.isVisible().catch(() => false))) {
        cb = rf.locator('tr', { hasText: CIF_NOZERO }).first().locator('input[type="checkbox"]').first();
      }
      if (await cb.isVisible().catch(() => false)) {
        await cb.scrollIntoViewIfNeeded().catch(() => {});
        await cb.click({ timeout: 3000 }).catch(() => {});
      }
      await page.waitForTimeout(2500).catch(() => {});
      return openProcessStepWindow(approvalStep);
    };
    const closeWindowByButton = async (win: Page | null, label: string): Promise<void> => {
      if (!win || win === page || win.isClosed()) return;
      win.on('dialog', async (d) => { await d.accept().catch(() => {}); });
      for (const f of win.frames()) {
        if (win.isClosed()) break;
        const clicked = await f
          .evaluate(() => {
            const norm = (s: string | null) => (s || '').replace(/\s+/g, ' ').trim();
            const controls = Array.from(
              document.querySelectorAll('input[type="button"], input[type="submit"], input[type="image"], button, a')
            ) as HTMLElement[];
            const matches = (e: HTMLElement) => {
              const cand: (string | null)[] = [
                (e as HTMLInputElement).value,
                e.textContent,
                e.getAttribute('title'),
                e.getAttribute('alt')
              ];
              const img = e.querySelector('img');
              if (img) cand.push(img.getAttribute('alt'), img.getAttribute('title'));
              return cand.some((c) => /^close$/i.test(norm(c)));
            };
            const target = controls.find(matches);
            if (target) { target.click(); return true; }
            return false;
          })
          .catch(() => false);
        if (clicked) break;
      }
      await page.waitForTimeout(400).catch(() => {});
      if (!win.isClosed()) await win.close().catch(() => {});
      console.log(`[process-step] ${label} closed (${win.isClosed()}).`);
    };
    const viewAuditTrailDuringApproval = async (popup: Page | null, step: number): Promise<void> => {
      if (!popup || popup.isClosed()) return;
      const beforeAudit = new Set(ctx.pages());
      const auditP = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
      let auditLinkClicked = false;
      const auditSearchPages = [
        ...(popup && !popup.isClosed() ? [popup] : []),
        ...ctx.pages().filter((pp) => !pp.isClosed() && pp !== popup && pp !== page)
      ];
      for (const p of auditSearchPages) {
        for (const f of p.frames()) {
          const link = f.getByText(/View\s*Audit\s*Trail/i).first();
          if (await link.isVisible().catch(() => false)) {
            await link.scrollIntoViewIfNeeded().catch(() => {});
            await link.click({ timeout: 4000 }).catch(() => {});
            auditLinkClicked = true;
            console.log(`[audit] clicked "View Audit Trail" on step ${step}`);
            break;
          }
        }
        if (auditLinkClicked) break;
      }
      if (!auditLinkClicked) return;
      await page.waitForTimeout(2500).catch(() => {});
      await auditP;
      const isAuditPage = (p: Page) => /AuditTrail/i.test(p.url()) || p.frames().some((ff) => /AuditTrail/i.test(ff.url()));
      let audit: Page | null = null;
      for (let i = 0; i < 10 && !audit; i++) {
        audit = ctx.pages().filter((p) => !p.isClosed() && !beforeAudit.has(p)).find(isAuditPage) || null;
        if (!audit) await page.waitForTimeout(800).catch(() => {});
      }
      if (!audit || audit.isClosed()) return;
      const ap = audit;
      ap.on('dialog', async (d) => { await d.accept().catch(() => {}); });
      await ap.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
      await ap.waitForTimeout(1500).catch(() => {});
      for (const re of [/^Submit$/i, /^Go$/i, /^Search$/i, /^View$/i]) {
        let done = false;
        for (const f of ap.frames()) {
          for (const b of await f.locator('input[type="button"], input[type="submit"], button').all().catch(() => [])) {
            const v = ((await b.getAttribute('value').catch(() => '')) || (await b.innerText().catch(() => '')) || '').trim();
            if (!re.test(v)) continue;
            await b.scrollIntoViewIfNeeded().catch(() => {});
            if (!(await b.isVisible().catch(() => false))) continue;
            await b.click({ timeout: 4000 }).catch(() => {});
            done = true;
            break;
          }
          if (done) break;
        }
        if (done) break;
      }
      await ap.waitForTimeout(1000).catch(() => {});
      console.log('[audit] Approval history viewed via View Audit Trail');
      if (!ap.isClosed()) await ap.close().catch(() => {});
    };

    // ----- Locate the pending record -----
    console.log(`[approve] Locating pending CIF ${cifId} in Entity Queue...`);
    let recFrame: Frame | null = null;
    for (let attempt = 0; attempt < 4 && !recFrame; attempt++) {
      if (page.isClosed()) break;
      recFrame = await recordRowFrame();
      if (!recFrame) recFrame = await runSearch('Self', true, true).catch(() => null);
      if (!recFrame && /already approved/i.test(getLastDialog())) {
        outcome.stepDetails.push('Record already approved (dialog)');
        console.log("[approve] 'already approved' detected — stopping search retries.");
        break;
      }
      if (!recFrame) await page.waitForTimeout(1500).catch(() => {});
    }
    outcome.pendingRecordExists = !!recFrame;
    if (!recFrame) {
      console.log(`⚠ Pending CIF ${cifId} not found in Entity Queue (last dialog: "${getLastDialog()}").`);
      return outcome;
    }
    console.log(`✓ Pending record ${cifId} located in frame "${recFrame.name()}"`);

    // ----- Select the record row -----
    const recRow = recFrame.locator('tr', { hasText: CIF_NOZERO }).first();
    let rowCheckbox = recFrame.locator('input[type="checkbox"][onclick*="AddSelectedRowToList"]').first();
    if (!(await rowCheckbox.isVisible().catch(() => false))) {
      rowCheckbox = recRow.locator('input[type="checkbox"]:not([name="Select All"])').first();
    }
    if (!(await rowCheckbox.isVisible().catch(() => false))) {
      rowCheckbox = recFrame.locator('input[type="checkbox"]').last();
    }
    if (await rowCheckbox.isVisible().catch(() => false)) {
      await rowCheckbox.scrollIntoViewIfNeeded().catch(() => {});
      await this.captureEvidence(
        'V06 BEFORE selecting Entity Queue record',
        undefined,
        page
      ).catch(() => {});
      await rowCheckbox.click({ timeout: 3000 }).catch(() => {});
      if (!(await rowCheckbox.isChecked().catch(() => false))) await rowCheckbox.check({ timeout: 3000 }).catch(() => {});
      outcome.recordSelected = true;
      await this.captureEvidence(
        'V07 AFTER selecting Entity Queue record',
        undefined,
        page
      ).catch(() => {});
      console.log('✓ Entity Queue record checkbox selected');
    } else {
      console.log('⚠ Could not find record checkbox');
    }

    // Wait for the detail pane to appear; if it doesn't, click the first cell of the record row.
    const paneRe = /Current Process Step|Entity Information Summary/i;
    const paneVisible = async (): Promise<boolean> => {
      for (const f of allFrames()) {
        if (await f.getByText(paneRe).first().isVisible().catch(() => false)) return true;
      }
      return false;
    };
    let paneUp = false;
    for (let i = 0; i < 6 && !paneUp; i++) {
      await page.waitForTimeout(1000);
      paneUp = await paneVisible();
    }
    if (!paneUp) {
      const firstCell = recRow.locator('td').first();
      if (await firstCell.isVisible().catch(() => false)) {
        await firstCell.click({ timeout: 4000 }).catch(() => {});
        console.log('[process-step] detail pane not up after checkbox; clicked row first cell');
        await page.waitForTimeout(2000);
      }
    }
    console.log(`[process-step] detail pane visible = ${paneUp || (await paneVisible())}`);

    // ----- Multi-step approve loop -----
    const saveRegexes = [/Save\s*KYCForm/i, /Save\s*\w*\s*Form/i, /^Authorize$/i, /^Submit$/i, /^Save\b/i];
    const savedButtons: string[] = [];
    for (let step = 0; step < 4; step++) {
      if (page.isClosed()) break;
      const approvalStep = step + 1;
      const popup = step === 0
        ? await openProcessStepWindow(approvalStep)
        : await reselectAndOpenStepWindow(approvalStep);

      if (!popup) {
        outcome.stepDetails.push(`Step ${step + 1}: process-step window not opened`);
        console.log(`⚠ Step ${step + 1}: process-step window not opened`);
        break;
      }
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await page.waitForTimeout(config.timeouts.medium);
      for (const frame of popup.frames()) {
        await this.listVisibleFields(
          frame,
          `Approval Form step ${approvalStep} frame "${frame.name()}"`
        );
      }

      await this.captureEvidence(
        `V10.${approvalStep}.1 BEFORE approval decision`,
        undefined,
        popup
      ).catch(() => {});

      let stepSelected = false;
      let processStepName = '';
      for (let attempt = 0; attempt < 6 && !stepSelected; attempt++) {
        const clickedName = await clickKyc();
        if (clickedName) processStepName = clickedName;
        await page.waitForTimeout(1500).catch(() => {});
        if (clickedName) {
          for (const approvalPage of allPages()) {
            for (const frame of approvalPage.frames()) {
              await this.listVisibleFields(
                frame,
                `Approval Decision step ${approvalStep} frame "${frame.name()}"`
              );
            }
          }
        }
        const decisionPattern = options.decision
          ? new RegExp(
              `^${options.decision.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
              'i'
            )
          : /Approve|Authorize|Authorise/i;
        stepSelected = await decisionSelect(decisionPattern);
        if (!stepSelected) await page.waitForTimeout(1000).catch(() => {});
      }
      if (!stepSelected) {
        outcome.stepDetails.push(`Step ${step + 1}: approval decision not found`);
        console.log(`⚠ Step ${step + 1}: Approve/Authorize/Authorise option not found`);
        await closeWindowByButton(popup, `step ${step + 1} no decision`);
        break;
      }
      outcome.approveSelected = true;
      if (options.remarks) {
        const remarksFilled = await fillApprovalRemarks(options.remarks);
        if (!remarksFilled) {
          throw new Error('Approval Remarks field was not found');
        }
      }
      outcome.stepDetails.push(
        `Step ${step + 1}: selected ${options.decision || 'Approve/Authorize'}${processStepName ? ` (${processStepName})` : ''}`
      );
      const approvalFormPage = await findApprovalFormPage();
      await this.captureEvidence(
        `V10.${approvalStep}.2 AFTER approval decision - BEFORE audit review`,
        undefined,
        approvalFormPage || popup
      ).catch(() => {});
      console.log(`✓ Step ${step + 1}: selected approval decision${processStepName ? ` (${processStepName})` : ''}`);

      await viewAuditTrailDuringApproval(popup, step);

      const beforeSaveDialogCount = lastDialogMessages.length;
      let stepSaved: string | null = null;
      await this.captureEvidence(
        `V10.${approvalStep}.3 AFTER audit review - BEFORE approval save`,
        undefined,
        approvalFormPage && !approvalFormPage.isClosed() ? approvalFormPage : popup
      ).catch(() => {});
      for (const re of saveRegexes) {
        stepSaved = await clickAcrossPages(re);
        if (stepSaved) break;
      }
      if (!stepSaved) {
        outcome.stepDetails.push(`Step ${step + 1}: save button not found`);
        console.log(`⚠ Step ${step + 1}: Save/Submit/Authorize button not found`);
        await closeWindowByButton(popup, `step ${step + 1} no save`);
        break;
      }
      outcome.saveClicked = true;
      savedButtons.push(stepSaved);
      outcome.stepDetails.push(`Step ${step + 1}: clicked "${stepSaved}"`);
      await this.captureEvidence(
        `V10.${approvalStep}.4 AFTER approval save`,
        undefined,
        popup && !popup.isClosed() ? popup : page
      ).catch(() => {});
      console.log(`✓ Step ${step + 1}: clicked "${stepSaved}"`);

      await page.waitForTimeout(config.timeouts.medium).catch(() => {});
      for (let i = beforeSaveDialogCount; i < lastDialogMessages.length; i++) {
        const msg = lastDialogMessages[i].toLowerCase();
        if (
          msg.includes('saved successfully') ||
          msg.includes('approved') ||
          msg.includes('record saved') ||
          (msg.includes('saved') && msg.includes('success'))
        ) {
          outcome.approvalConfirmed = true;
          outcome.stepDetails.push(`Step ${step + 1}: confirmation dialog: "${lastDialogMessages[i]}"`);
          console.log(`✓ Step ${step + 1} confirmation: "${lastDialogMessages[i]}"`);
          break;
        }
      }

      await closeWindowByButton(popup, `approval step ${step + 1}`);

      // A non-KYC save is treated as the final approval step. KYCForm saves are
      // intermediate, so we keep iterating.
      if (!/KYCForm/i.test(stepSaved)) {
        outcome.approvalSaved = true;
        console.log(`✓ Final approval step saved via "${stepSaved}"`);
        break;
      }
      console.log(`✓ KYC step saved via "${stepSaved}" — continuing to next approval step`);
      await page.waitForTimeout(2000).catch(() => {});
    }

    // Close leftover workflow popups
    for (const p of allPages()) {
      if (p !== page && !p.isClosed()) await p.close({ runBeforeUnload: false }).catch(() => {});
    }

    return outcome;
  }
}

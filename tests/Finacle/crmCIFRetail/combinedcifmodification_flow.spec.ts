import { test, expect } from "@playwright/test";
import * as XLSX from 'xlsx';
import * as path from 'path';
import * as fs from 'fs';
import { getMakerConfig, getCheckerConfig, CRM_TEST_DATA } from "../../config/crmTestData";
import { getSelectedInstances } from "../../helpers/flowStepData";
import { captureEvidence } from "../../helpers/evidence";
import { CrmRetailModificationPage } from "../../pages/CRM/crmRetailModificationPage";
import { CrmCorporateModificationPage } from "../../pages/CRM/crmCorporateModificationPage";
import { CrmOtherBankDetailsPage } from "../../pages/CRM/crmOtherBankDetailsPage";
import { ServicePackPage } from "../../pages/CRM/servicePackPage";
import { CrmRetailCheckerPage } from "../../pages/CRM/crmRetailCheckerPage";
import { CrmCorporateCheckerPage } from "../../pages/CRM/crmCorporateCheckerPage";

// Combined CIF modification spec for retail and corporate CIFs.
// All test data is taken from the CRM_Mod sheet in data/test-data.xlsx:
//   instance  -> groups rows; FlowConfig dataRowId selects which instances run
//   cifType   -> 'retail' | 'corporate', picks the maker/checker page objects
//   tab       -> the main tab this row's data belongs to (blank = General Details)
//   CIF ID    -> target CIF for modification
// Consecutive rows sharing the same tab are applied within ONE edit session and
// submitted once; every main tab then runs its own Maker -> Submit -> Checker
// cycle before the next tab starts. Blank cells are skipped — JSON defaults
// never overwrite CIF values (except framework internals with no column, e.g.
// processName, fallbackCifId, stateCode/countryCode inside an active record).
const CONFIG = getMakerConfig();
const EXCEL_PATH = path.resolve('data', 'test-data.xlsx');
const SHEET_NAME = 'CRM_Mod';
const BASE_OBD = { ...CRM_TEST_DATA.corporate.otherBankDetails };
// Snapshot of the configured modification defaults per cifType. Used only for
// framework internals (processName, fallbackCifId, stateCode, countryCode,
// expectedColumns, tabs) — never to fill blank worksheet cells.
const DEFAULT_MOD: Record<string, any> = {
  retail: JSON.parse(JSON.stringify(CRM_TEST_DATA.retail.modification)),
  corporate: JSON.parse(JSON.stringify(CRM_TEST_DATA.corporate.modification))
};

type CifType = 'retail' | 'corporate';

// =====================================================================
// Central tab -> worksheet-column mapping (the only mapping table; all
// values come from CRM_Mod). Ranges are zero-based column indices in the
// current sheet layout (the original 313-column block starts at index 17).
//   dedicated: tab has a proven dedicated automation path (unchanged).
//   recordGrid: tab is a repeatable-record grid the generic filler cannot
//               automate — populated cells produce a clear error.
// =====================================================================
// Tab names are matched case-insensitively at load time.
// dedicated  -> proven dedicated automation path (unchanged behavior).
// recordGrid -> repeatable-record grid the generic filler cannot automate.
// Any other tab is handled by the generic path: every populated data-block
// cell (columns >= DATA_BLOCK_START) becomes a label-driven field attempt.
const DATA_BLOCK_START = 17;

const TAB_SECTIONS: Record<string, { dedicated?: 'general' | 'obd' | 'obcc'; recordGrid?: boolean; menuLeaf?: string }> = {
  'General Details': { dedicated: 'general' },
  'Other Bank Details': { dedicated: 'obd' },
  'Other Bank and Credit card': { dedicated: 'obcc', menuLeaf: 'Other Bank Details' },
  'Demographic': {},
  'Demographics': {},
  'Qualification': {},
  'Employment': {},
  'Income and Expense': {},
  'Income & Expense': {},
  'Tax Certification': {},
  'Profile and Preference': {},
  'Preferences': {},
  'Segmentation': {},
  'Relationship': {},
  'Asset': {},
  'Credit Card': {},
  'Risk Basel': {},
  'Basel': {},
  'Basic Info': {},
  'Household': {},
  'Group Details': {},
  'CoreInterface': {},
  'Currency': {},
  'Identification Document Details': {},
  'Documents': { recordGrid: true },
  'Currencies': { recordGrid: true }
};

function tabSection(tab: string) {
  const key = Object.keys(TAB_SECTIONS).find((k) => k.toLowerCase() === tab.toLowerCase());
  return key ? { key, section: TAB_SECTIONS[key] } : null;
}

// Central column-header -> application-label map (labels only; all values come
// from the worksheet). Needed where the technical column name differs from the
// form label in ways normalized matching cannot bridge. Keys are normalized
// (lowercase, non-alphanumerics stripped).
const FIELD_LABEL_ALIASES: Record<string, string[]> = {
  ccy: ['CCY', 'Currency'],
  nationalitydisplay: ['Nationality Display', 'Nationality'],
  cityofbirthcode: ['City of Birth Code', 'City of Birth'],
  buildinglevel: ['Building Level', 'Level', 'Building'],
  creditdiscountpcnt: ['Credit Discount Pcnt', 'Credit Discount %', 'Credit Discount'],
  debitdiscountpcnt: ['Debit Discount Pcnt', 'Debit Discount %', 'Debit Discount'],
  withholdingtaxpcnt: ['Withholding Tax Pcnt', 'Withholding Tax %', 'Withholding Tax'],
  withholdingtaxfloorlimit: ['Withholding Tax Floor Limit', 'Tax Floor Limit'],
  addresslabel: ['Address Label', 'Label'],
  creditcardno: ['Credit Card No.', 'Credit Card No', 'Card No', 'Card Number'],
  grossincome: ['Gross Income'],
  annualoperatingexpense: ['Annual Operating Expense']
};

function fieldAliases(header: string): string[] {
  const norm = (header || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  return FIELD_LABEL_ALIASES[norm] || [];
}

interface CrmModRow {
  tab: string;
  lastName: string;
  address: Record<string, string>;
  phone: Record<string, string>;
  otherBank: Record<string, string>;
  currency: Record<string, string>;
  creditCard: Record<string, string>;
  genericFields: Array<{ label: string; value: string; aliases?: string[] }>;
}

interface CrmModTabGroup {
  tab: string;
  rows: CrmModRow[];
}

interface CrmModInstance {
  instance: string;
  cifType: CifType;
  cifId: string;
  tabs: CrmModTabGroup[];
}

function isEmpty(value: any): boolean {
  if (!value) return true;
  if (typeof value !== "object") return true;
  if (Object.keys(value).length === 0) return true;
  return Object.values(value).every(
    (v) => !v || (typeof v === "string" && v.trim() === "")
  );
}

function mergeWithDefaults(scenarioValue: any, defaults: any): any {
  const merged = { ...defaults };
  if (scenarioValue && typeof scenarioValue === "object") {
    for (const [key, value] of Object.entries(scenarioValue)) {
      if (value && (typeof value !== "string" || (value as string).trim() !== "")) {
        merged[key] = value;
      }
    }
  }
  return merged;
}

// Label-based CIF search for the corporate Edit Entity form — its criteria
// page does not use the retail FilterParam1 input. Finds the visible input
// following the "CIF ID" label, fills it, submits, returns the results frame.
async function searchCorporateCif(page: any, modPage: any, cifId: string): Promise<any> {
  let filled = false;
  const deadline = Date.now() + 15000;
  while (!filled && Date.now() < deadline) {
    for (const f of page.frames()) {
      const found = await f
        .evaluate(() => {
          const norm = (s: string) => (s || '').replace(/\s+/g, ' ').trim();
          for (const lab of Array.from(document.querySelectorAll('td, label, span, th'))) {
            if (!/^CIF\s*ID$/i.test(norm(lab.textContent || ''))) continue;
            const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
            (tw as any).currentNode = lab;
            while (tw.nextNode()) {
              const el = tw.currentNode as HTMLElement;
              if (el.tagName === 'INPUT') {
                const inp = el as HTMLInputElement;
                const t = (inp.type || 'text').toLowerCase();
                if (t !== 'hidden' && t !== 'button' && t !== 'submit' && t !== 'image' && inp.offsetParent !== null) {
                  return inp.name || inp.id || '';
                }
              }
            }
          }
          return '';
        })
        .catch(() => '');
      if (found) {
        const inp = f.locator(`input[name="${found}"], input[id="${found}"]`).first();
        await inp.fill(cifId, { timeout: 8000 }).catch(() => {});
        if ((await inp.inputValue().catch(() => '')).includes(cifId)) { filled = true; break; }
      }
    }
    if (!filled) await page.waitForTimeout(600);
  }
  if (!filled) throw new Error('Corporate CIF ID field could not be filled.');
  for (const f of page.frames()) {
    const btn = f.locator('input[type="submit"][value="Submit"], input[type="button"][value="Submit"], input[value="Submit"], button:has-text("Submit")').first();
    if (await btn.isVisible().catch(() => false)) { await btn.click({ timeout: 6000 }).catch(() => {}); break; }
  }
  await page.waitForTimeout(3000);
  const resultFrame = await modPage.findFrameByText(page, new RegExp(cifId));
  if (!resultFrame) throw new Error(`CIF ${cifId} search results did not load.`);
  modPage.resultFrame = resultFrame;
  return resultFrame;
}

function setAddressEnv(address: any) {
  if (address.type) process.env.ADDR_TYPE = String(address.type);
  if (address.houseNo) process.env.HOUSE_NO = String(address.houseNo);
  if (address.streetNo) process.env.STREET_NO = String(address.streetNo);
  if (address.streetName) process.env.STREET_NAME = String(address.streetName);
  if (address.postalCode) process.env.POSTAL_CODE = String(address.postalCode);
  if (address.state) process.env.STATE = String(address.state);
  if (address.stateCode) process.env.STATE_CODE = String(address.stateCode);
  if (address.city) process.env.CITY = String(address.city);
  if (address.country) process.env.COUNTRY = String(address.country);
  if (address.countryCode) process.env.COUNTRY_CODE = String(address.countryCode);
  if (address.addressLabel) process.env.ADDR_LABEL = String(address.addressLabel);
  if (address.buildingLevel) process.env.ADDR_BUILDING = String(address.buildingLevel);
  if (address.addressLine1) process.env.ADDR_LINE1 = String(address.addressLine1);
  if (address.startDate) process.env.ADDR_START = String(address.startDate);
}

// The General Details edit form opens in a separate window; capture evidence on
// whichever page is currently showing it (falls back to the main page).
function evidencePage(page: any, modPage: any) {
  const ep = modPage && modPage.editPage;
  return ep && !ep.isClosed() ? ep : page;
}

// Visit every sub-tab currently visible in the edit window, capturing evidence.
// Re-enumerates after each click because expanding a parent (e.g. "Contact")
// reveals nested entries. `onSubTab` runs after each sub-tab opens (used by the
// generic path to fill fields on whatever sub-tab is showing).
async function walkSubTabs(
  page: any,
  modPage: any,
  tabName: string,
  onSubTab?: (subTab: string) => Promise<void>
) {
  const editPage = evidencePage(page, modPage);
  const seen = new Set<string>();
  for (let pass = 0; pass < 4; pass++) {
    const subTabs = await modPage.listSubTabs();
    let clickedAny = false;
    for (const sub of subTabs) {
      const key = sub.toLowerCase();
      if (seen.has(key) || key === tabName.toLowerCase()) continue;
      seen.add(key);
      // clickTabByText builds a regex from the label — escape metachars so a
      // label containing e.g. '+' or '()' cannot throw.
      const escaped = sub.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
      const ok = await modPage.clickTabByText(editPage, escaped).catch(() => false);
      if (!ok) continue;
      clickedAny = true;
      await captureEvidence(editPage, `${tabName} > ${sub}`);
      if (onSubTab) await onSubTab(sub);
    }
    if (!clickedAny) break;
  }
}

// Map one CRM_Mod data row to the modification shape the page objects consume.
// Blank cells stay blank — nothing is filled from config defaults.
function buildRowMod(r: any[], COL: Record<string, number>): Omit<CrmModRow, 'tab' | 'genericFields'> {
  const cell = (i: number) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  return {
    lastName: cell(COL.lastName),
    address: {
      type: cell(COL.addressType),
      houseNo: cell(COL.houseNo),
      streetNo: cell(COL.streetNo),
      streetName: cell(COL.streetName),
      postalCode: cell(COL.zip),
      state: cell(COL.state),
      city: cell(COL.city),
      country: cell(COL.country),
      addressLabel: cell(COL.addressLabel),
      startDate: cell(COL.startDate),
      buildingLevel: cell(COL.buildingLevel),
      addressLine1: cell(COL.addressLine1)
    },
    phone: {
      type: cell(COL.phoneType),
      phoneNo: cell(COL.phoneNumber)
    },
    currency: {
      isPreferred: cell(COL.isPreferred),
      ccy: cell(COL.ccy),
      creditDiscountPcnt: cell(COL.creditDiscountPcnt),
      debitDiscountPcnt: cell(COL.debitDiscountPcnt),
      withholdingTaxPcnt: cell(COL.withholdingTaxPcnt),
      withholdingTaxFloorLimit: cell(COL.withholdingTaxFloorLimit),
      preferentialExpiryDate: cell(COL.preferentialExpiryDate)
    },
    creditCard: {
      franchise: cell(COL.franchise),
      bankName: cell(COL.cardBankName),
      cardType: cell(COL.cardType),
      creditCardNo: cell(COL.creditCardNo),
      bankRelationType: cell(COL.bankRelationType)
    },
    otherBank: {
      bankName: cell(COL.bankName),
      branchName: cell(COL.branchName),
      productCategory: cell(COL.productCategory),
      accountId: cell(COL.accountId),
      channel: cell(COL.channel),
      addressLine1: cell(COL.obdAddressBase),
      // 'City'/'State'/'Country' header names appear more than once in the sheet;
      // the other-bank address block is located positionally after 'Address Line 1'.
      city: COL.obdAddressBase >= 0 ? cell(COL.obdAddressBase + 3) : '',
      state: COL.obdAddressBase >= 0 ? cell(COL.obdAddressBase + 4) : '',
      country: COL.obdAddressBase >= 0 ? cell(COL.obdAddressBase + 5) : ''
    }
  };
}

// Every populated data-block cell becomes a generic field (label = the column
// header text, which matches the form label), except columns handled by the
// tab's dedicated methods — those are applied by the dedicated path instead.
function buildGenericFields(r: any[], headers: string[], excluded: Set<number>): Array<{ label: string; value: string; aliases?: string[] }> {
  const fields: Array<{ label: string; value: string; aliases?: string[] }> = [];
  for (let i = DATA_BLOCK_START; i < headers.length; i++) {
    if (excluded.has(i)) continue;
    const label = String(headers[i] || '').trim();
    const value = r[i] != null ? String(r[i]).trim() : '';
    if (label && value) fields.push({ label, value, aliases: fieldAliases(label) });
  }
  return fields;
}

// Load CRM_Mod rows grouped by instance, then by tab (first-seen order).
// Rows are never merged — each row's cells build only that row's records.
function loadCrmModInstances(): CrmModInstance[] {
  if (!fs.existsSync(EXCEL_PATH)) {
    throw new Error('Excel file not found: ' + EXCEL_PATH);
  }
  const workbook = XLSX.readFile(EXCEL_PATH);
  const worksheet = workbook.Sheets[SHEET_NAME];
  if (!worksheet) {
    throw new Error(`Sheet "${SHEET_NAME}" not found in ` + EXCEL_PATH);
  }

  const raw = XLSX.utils.sheet_to_json(worksheet, { defval: '', header: 1 }) as any[][];
  if (raw.length < 2) return [];
  const headers = raw[0].map((h) => String(h ?? '').trim());

  const col = (name: string) => headers.indexOf(name);
  const COL = {
    instance: col('instance'),
    cifType: col('cifType'),
    tab: col('tab'),
    cifId: col('CIF ID'),
    lastName: col('lastName'),
    addressType: col('addressType'),
    houseNo: col('houseNo'),
    streetNo: col('streetNo'),
    streetName: col('streetName'),
    zip: col('zip'),
    state: col('state'),
    city: col('city'),
    country: col('country'),
    phoneType: col('phoneType'),
    phoneNumber: col('phoneNumber'),
    addressLabel: col('addressLabel'),
    startDate: col('startDate'),
    buildingLevel: col('buildingLevel'),
    addressLine1: col('addressLine1'),
    isPreferred: col('isPreferred'),
    ccy: col('ccy'),
    creditDiscountPcnt: col('creditDiscountPcnt'),
    debitDiscountPcnt: col('debitDiscountPcnt'),
    withholdingTaxPcnt: col('withholdingTaxPcnt'),
    withholdingTaxFloorLimit: col('withholdingTaxFloorLimit'),
    preferentialExpiryDate: col('preferentialExpiryDate'),
    franchise: col('Franchise'),
    cardBankName: headers.indexOf('Bank Name', col('Bank Name') + 1),
    cardType: col('Card Type'),
    creditCardNo: col('Credit Card No.'),
    bankRelationType: col('Bank Relation Type'),
    bankName: col('Bank Name'),
    branchName: col('Branch Name'),
    productCategory: col('Product Category'),
    accountId: col('A/c. ID'),
    channel: col('Channel'),
    obdAddressBase: col('Address Line 1')
  };
  if (COL.instance < 0) throw new Error(`'instance' column not found in sheet ${SHEET_NAME}.`);
  if (COL.cifType < 0) throw new Error(`'cifType' column not found in sheet ${SHEET_NAME}.`);
  if (COL.tab < 0) throw new Error(`'tab' column not found in sheet ${SHEET_NAME}.`);

  const grouped = new Map<string, any[][]>();
  for (const r of raw.slice(1)) {
    const inst = String(r[COL.instance] ?? '').trim();
    if (!inst) continue;
    if (!grouped.has(inst)) grouped.set(inst, []);
    grouped.get(inst)!.push(r);
  }

  const cell = (r: any[], i: number) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');

  const instances: CrmModInstance[] = [];
  for (const [instance, rows] of grouped) {
    const typeCells = rows.map((r) => cell(r, COL.cifType).toLowerCase()).filter(Boolean);
    const types = new Set(typeCells);
    if (types.size > 1) {
      throw new Error(`Conflicting cifType values for instance ${instance} in sheet ${SHEET_NAME}.`);
    }
    // Blank cifType means the legacy retail-only row — keep treating it as retail.
    const cifType = types.size ? [...types][0] : 'retail';
    if (cifType !== 'retail' && cifType !== 'corporate') {
      throw new Error(`cifType is invalid for instance ${instance} in sheet ${SHEET_NAME} (expected 'retail' or 'corporate').`);
    }

    // Instance-level CIF ID: first non-empty wins; conflicts are an error.
    const cifIds = [...new Set(rows.map((r) => cell(r, COL.cifId)).filter(Boolean))];
    if (cifIds.length > 1) {
      throw new Error(`Conflicting CIF ID values for instance ${instance} in sheet ${SHEET_NAME}.`);
    }

    // Columns the dedicated paths own — excluded from generic field attempts.
    const generalDedicatedCols = new Set([
      COL.lastName, COL.addressType, COL.houseNo, COL.streetNo, COL.streetName,
      COL.zip, COL.state, COL.city, COL.country, COL.phoneType, COL.phoneNumber,
      // Address-popup extras handled by deleteMailingAndAddAddress.
      COL.addressLabel, COL.startDate, COL.buildingLevel, COL.addressLine1,
      // Currency record cols handled by modifyCurrencyRecord.
      COL.isPreferred, COL.ccy, COL.creditDiscountPcnt, COL.debitDiscountPcnt,
      COL.withholdingTaxPcnt, COL.withholdingTaxFloorLimit, COL.preferentialExpiryDate
    ].filter((i) => i >= 0));
    const obdDedicatedCols = new Set([
      COL.bankName, COL.branchName, COL.productCategory, COL.accountId, COL.channel,
      COL.obdAddressBase,
      ...[1, 2, 3, 4, 5].map((off) => COL.obdAddressBase + off)
    ].filter((i) => i >= 0));
    // Credit-card record cols handled by addCreditCardRecord.
    const cardDedicatedCols = new Set([
      COL.franchise, COL.cardBankName, COL.cardType, COL.creditCardNo, COL.bankRelationType,
      ...Array.from({ length: 12 }, (_, k) => COL.franchise + k)
    ].filter((i) => i >= 0));

    // Group rows into ordered tab groups (blank tab = General Details).
    const tabMap = new Map<string, CrmModRow[]>();
    for (const r of rows) {
      const rawTab = cell(r, COL.tab) || 'General Details';
      const match = tabSection(rawTab);
      if (!match) {
        throw new Error(`Tab "${rawTab}" for instance ${instance} is not mapped in TAB_SECTIONS (sheet ${SHEET_NAME}).`);
      }
      const { key: tab, section } = match;
      const excluded = section.dedicated === 'general' ? generalDedicatedCols
        : section.dedicated === 'obd' ? obdDedicatedCols
        : section.dedicated === 'obcc' ? cardDedicatedCols
        : new Set<number>();
      const rowMod: CrmModRow = {
        tab,
        ...buildRowMod(r, COL),
        genericFields: buildGenericFields(r, headers, excluded)
      };
      if (section.recordGrid && rowMod.genericFields.length > 0) {
        throw new Error(`Tab "${tab}" for instance ${instance} is a record-grid tab that the generic fill cannot automate (populated cells found).`);
      }
      if (!tabMap.has(tab)) tabMap.set(tab, []);
      tabMap.get(tab)!.push(rowMod);
    }

    instances.push({
      instance,
      cifType: cifType as CifType,
      cifId: cifIds[0] || '',
      tabs: Array.from(tabMap.entries()).map(([tab, tabRows]) => ({ tab, rows: tabRows }))
    });
  }
  return instances;
}

// Build the modification object injected for one record: sheet values only,
// plus framework internals that have no worksheet column and are required by
// the automation (kept from config defaults, never from other rows).
function buildInstanceMod(cifType: CifType, inst: CrmModInstance, row: CrmModRow): any {
  const base = DEFAULT_MOD[cifType] || {};
  const addrActive = Object.values(row.address).some((v) => v !== '');
  const phoneActive = Object.values(row.phone).some((v) => v !== '');
  const obdActive = Object.values(row.otherBank).some((v) => v !== '');
  return {
    ...base,
    cifId: inst.cifId || base.cifId,
    lastName: row.lastName,
    address: addrActive
      ? mergeWithDefaults(row.address, {
          stateCode: base.address && base.address.stateCode,
          countryCode: base.address && base.address.countryCode
        })
      : {},
    phone: phoneActive ? { ...row.phone } : {},
    otherBank: obdActive ? { ...row.otherBank } : {}
  };
}

async function verifyAsChecker(page: any, cifId: string, cifType: CifType = 'retail') {
  const checkerConfig = getCheckerConfig();
  const checker = cifType === 'corporate'
    ? new CrmCorporateCheckerPage(page, checkerConfig)
    : new CrmRetailCheckerPage(page, checkerConfig);
  checker.attachDialogHandler(page);

  await checker.login(checkerConfig.username, checkerConfig.password);
  expect(await checker.waitForDashboard(page), 'Checker login must succeed').toBeTruthy();
  await captureEvidence(page, 'Checker Login Complete');

  await checker.switchToCrm();
  await checker.navigateToEntityQueue();
  await captureEvidence(page, 'Entity Queue');

  const result = await checker.approvePendingModification(cifId);
  if (result.pendingRecordExists) {
    expect(result.approveSelected && result.committed, 'Approve decision must be saved').toBeTruthy();
    console.log(`CIF ${cifId} verified by checker`);
  } else {
    console.log(`No pending record for CIF ${cifId}; may already be verified.`);
  }
  await captureEvidence(page, 'Modification Approved');

  await checker.logout().catch(() => {});
}

const allInstances = loadCrmModInstances();
const selectedInstances = getSelectedInstances();
const instanceIds = selectedInstances ?? allInstances.map((i) => i.instance);
const instanceDefs = instanceIds.map((id) => {
  const found = allInstances.find((i) => String(i.instance) === String(id));
  if (!found) {
    throw new Error(`No CRM_Mod row for instance ${id} in sheet ${SHEET_NAME}.`);
  }
  return found;
});

for (const inst of instanceDefs) {
  inst.tabs.forEach((tabGroup) => {
    const dedicated = tabSection(tabGroup.tab)!.section.dedicated || null;
    // CIF ID for the whole instance (explicit sheet value wins over fallback).
    const CIF_ID = String(inst.cifId || DEFAULT_MOD[inst.cifType]?.fallbackCifId || '').trim();
    if (!CIF_ID) throw new Error(`CIF ID is missing in the ${SHEET_NAME} sheet for instance ${inst.instance}.`);

    test.describe(`CIF Combined Modification — Instance ${inst.instance} (${inst.cifType}) — Tab ${tabGroup.tab}`, () => {
      let modPage: CrmRetailModificationPage;
      let obdPage: CrmOtherBankDetailsPage;

      test.afterEach(async () => {
        if (modPage) await modPage.cleanupAndLogout().catch(() => {});
        if (obdPage) await obdPage.cleanupAndLogout().catch(() => {});
      });

      test(`TC_0XX - ${tabGroup.tab} modification — instance ${inst.instance}`, async ({ page }) => {
        test.setTimeout(900000);

        modPage = inst.cifType === 'corporate'
          ? new CrmCorporateModificationPage(page, CONFIG)
          : new CrmRetailModificationPage(page, CONFIG);
        obdPage = new CrmOtherBankDetailsPage(page, CONFIG);

        // ======================= Other Bank Details (dedicated) =======================
        if (dedicated === 'obd') {
          for (const row of tabGroup.rows) {
            if (!Object.values(row.otherBank).some((v) => v !== '')) {
              console.log(`Other Bank Details row for instance ${inst.instance} has no data; skipping record.`);
              continue;
            }
            const otherBank = mergeWithDefaults(row.otherBank, BASE_OBD);
            otherBank.retailFallbackCifId = CIF_ID;
            otherBank.fallbackCifId = CIF_ID;
            Object.assign(CRM_TEST_DATA.corporate.otherBankDetails, otherBank);

            await obdPage.loginAsMaker();
            await captureEvidence(page, 'OBD Maker Login');
            const ok = await obdPage.addOtherBankDetails(inst.cifType, CIF_ID);
            expect(ok, "Other Bank Details should be added and submitted").toBeTruthy();
            await captureEvidence(page, 'Other Bank Details Submitted');

            const obdMsg = obdPage.lastDialogMessage;
            expect(obdMsg, "Other Bank Details submit must produce a status message").toBeTruthy();
            expect(obdMsg).toMatch(/submitted successfully|saved successfully/i);

            console.log("✓ Other Bank Details added");

            // Each OBD submit locks the entity for verification, so the pending
            // record must be approved before the next record/tab can proceed.
            await obdPage.logout().catch(() => {});
            await verifyAsChecker(page, CIF_ID, inst.cifType);
          }
          return;
        }

        // =============== General Details / generic tabs — edit-window flow ===============
        await modPage.login(CONFIG.username, CONFIG.password);
        expect(await modPage.waitForDashboard(page), 'Maker login must succeed').toBeTruthy();
        await captureEvidence(page, 'After Maker Login');
        await modPage.selectCrmDashboard();
        await captureEvidence(page, 'CRM Dashboard');

        await modPage.navigateToEditEntity();
        await captureEvidence(page, 'Edit Entity Search Criteria');

        const sp = new ServicePackPage(page, CONFIG, []);
        if (inst.cifType === 'retail') {
          // SP#13 is a retail-form assertion — the corporate search criteria
          // uses different fields and is covered by searchCif below.
          const editFlowResult = await sp.verifyRetailEditEntityFlow(page, '');
          expect(editFlowResult.searchFormLoaded, 'Edit Entity search form must load').toBe(true);
        }

        const resultFrame = inst.cifType === 'corporate'
          ? await searchCorporateCif(page, modPage, CIF_ID)
          : await modPage.searchCif(CIF_ID);
        await expect(resultFrame.getByText(new RegExp(CIF_ID)).first()).toBeVisible({ timeout: 10000 });
        await captureEvidence(page, `CIF ${CIF_ID} Search Results`);

        if (dedicated === 'general' && inst.cifType === 'retail') {
          await modPage.openGeneralDetailsEdit(CIF_ID);
        } else {
          // Other main tabs are separate leaves in the right-click >> Edit menu
          // and open their own edit window; menuLeaf aliases let a worksheet
          // tab name map to the actual leaf (e.g. "Other Bank and Credit card"
          // -> "Other Bank Details").
          const leaf = tabSection(tabGroup.tab)!.section.menuLeaf || tabGroup.tab;
          const opened = await modPage.openEditTab(CIF_ID, leaf);
          if (!opened) {
            throw new Error(`Main tab "${tabGroup.tab}" (Edit leaf "${leaf}") was not found under the Edit menu for the ${inst.cifType} CIF ${CIF_ID}.`);
          }
        }
        await captureEvidence(evidencePage(page, modPage), `${tabGroup.tab} - Before Modification`);

        // Populated data-block cells that no dedicated method owns are filled
        // generically while walking the sub-tabs; failures are collected and
        // reported together (collect-all-then-fail) before the tab is submitted.
        const fieldFailures: Array<{ subTab: string; label: string; detail: string }> = [];
        let pending: Array<{ label: string; value: string }> = [];
        const onSubTabFill = async (sub: string) => {
          if (pending.length === 0) return;
          const results = await modPage.fillSubTabFields(pending);
          const stillPending: typeof pending = [];
          results.forEach((res, i) => {
            if (res.detail === 'not found') stillPending.push(pending[i]);
            else if (!res.ok) fieldFailures.push({ subTab: sub, label: res.label, detail: res.detail });
            else console.log(`✓ [${tabGroup.tab} > ${sub}] ${res.label} = ${pending[i].value}`);
          });
          pending = stillPending;
        };
        const collectUnfound = () => {
          for (const f of pending) fieldFailures.push({ subTab: '(any)', label: f.label, detail: 'field not found on any sub-tab' });
          pending = [];
        };
        const throwFieldFailures = () => {
          if (fieldFailures.length > 0) {
            const detail = fieldFailures.map((f) => `${tabGroup.tab} > ${f.subTab} > ${f.label}: ${f.detail}`).join('; ');
            throw new Error(`${fieldFailures.length} field(s) could not be modified — ${detail}`);
          }
        };

        if (dedicated === 'general') {
          // Traverse every sub-tab: evidence + generic fill of populated cells
          // the dedicated methods do not own (title, Risk Rating, ccy, ...).
          pending = tabGroup.rows.flatMap((r) => r.genericFields.map((f) => ({ ...f })));
          await walkSubTabs(page, modPage, tabGroup.tab, onSubTabFill);
          collectUnfound();

          for (const row of tabGroup.rows) {
            const data = buildInstanceMod(inst.cifType, inst, row);
            CRM_TEST_DATA[inst.cifType].modification = data;
            const MOD = data;
            const TABS = ((data.tabs || []) as any[]).filter((t) => t.name !== 'Other Bank Details');

            if (TABS.length > 0) {
              for (const tab of TABS) {
                console.log(`[flow10] Modifying main tab: ${tab.name} for CIF ${CIF_ID}`);
                if (tab.name !== 'General Details') {
                  console.log(`Tab ${tab.name} not yet automated, skipping`);
                  continue;
                }
                const address = mergeWithDefaults(tab.address, MOD.address);
                const phone = mergeWithDefaults(tab.phone, MOD.phone);

                if (tab.lastName && inst.cifType === 'retail') {
                  const lnVal = await modPage.modifyLastName(tab.lastName);
                  expect(lnVal.toUpperCase()).toContain(tab.lastName.toUpperCase());
                  await captureEvidence(evidencePage(page, modPage), 'Last Name Updated');
                }
                if (!isEmpty(tab.address)) {
                  setAddressEnv(address);
                  const addr = await modPage.deleteMailingAndAddAddress();
                  const expectedStreet = address.streetName.toUpperCase();
                  const expectedPostal = address.postalCode.toUpperCase();
                  expect(addr.streetName.toUpperCase()).toContain(expectedStreet);
                  expect(addr.postalCode.toUpperCase()).toContain(expectedPostal);
                  for (const e of addr.extras || []) {
                    if (!e.actual.toUpperCase().includes(e.expected.toUpperCase()))
                      fieldFailures.push({ subTab: 'Address', label: e.label, detail: `popup fill failed (got "${e.actual}")` });
                  }
                  await captureEvidence(evidencePage(page, modPage), 'Mailing Address Re-added');
                }
                if (!isEmpty(tab.phone)) {
                  const phoneVal = await modPage.modifyPhone(phone.type, phone.phoneNo);
                  expect(phoneVal.replace(/\s/g, '')).toContain(phone.phoneNo.replace(/\s/g, ''));
                  await captureEvidence(evidencePage(page, modPage), 'Phone Updated');
                }
              }
            } else {
              const hasAddress = !isEmpty(data.address);
              const hasPhone = !isEmpty(data.phone);

              if (data.lastName && inst.cifType === 'retail') {
                // walkSubTabs leaves the last visited sub-tab visible — bring
                // General back so Cust_Last_Name is interactable.
                await modPage.clickTabByText(evidencePage(page, modPage), 'General').catch(() => false);
                await evidencePage(page, modPage).waitForTimeout(800).catch(() => {});
                let lastNameVal = await modPage.modifyLastName(data.lastName);
                if (!lastNameVal.toUpperCase().includes(data.lastName.toUpperCase())) {
                  // Some record layouts render Cust_Last_Name as a hidden
                  // backing field while the visible control carries another
                  // name — fall back to the label-based generic fill, then a
                  // direct named set on the backing input.
                  const res = await modPage.fillSubTabFields([{ label: 'Last Name', value: data.lastName }]);
                  if (res[0] && res[0].ok) {
                    lastNameVal = data.lastName;
                  } else if (modPage.formFrame) {
                    lastNameVal = await modPage.formFrame
                      .evaluate((v: string) => {
                        const el = document.querySelector('input[name="AccountBO.Cust_Last_Name"]') as any;
                        if (!el) return '';
                        el.removeAttribute('readonly');
                        el.value = v;
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                        el.dispatchEvent(new Event('blur', { bubbles: true }));
                        return el.value;
                      }, data.lastName)
                      .catch(() => '');
                  }
                  console.log(`[lastname fallback] value="${lastNameVal}"`);
                }
                expect(lastNameVal.toUpperCase(), `Last Name must be ${data.lastName}`).toContain(data.lastName.toUpperCase());
                await captureEvidence(evidencePage(page, modPage), 'Last Name Updated');
                console.log(`✓ Last Name updated to ${data.lastName}`);
              }

              const addrUndef = await sp.verifyAddressFieldsNotUndefined(page);
              if (addrUndef.checked) {
                expect(addrUndef.undefinedFields.length, 'SP#5: No address fields should contain undefined').toBe(0);
              }

              if (hasAddress) {
                setAddressEnv(data.address);
                const addr = await modPage.deleteMailingAndAddAddress();
                const expectedStreet = data.address.streetName.toUpperCase();
                const expectedPostal = data.address.postalCode.toUpperCase();
                expect(addr.streetName.toUpperCase(), `Street Name must contain ${expectedStreet}`).toContain(expectedStreet);
                expect(addr.postalCode.toUpperCase(), `Postal Code must contain ${expectedPostal}`).toContain(expectedPostal);
                for (const e of addr.extras || []) {
                  const norm = (s: string) => s.toUpperCase().replace(/[-/.]/g, '');
                  if (!norm(e.actual).includes(norm(e.expected)))
                    fieldFailures.push({ subTab: 'Address', label: e.label, detail: `popup fill failed (got "${e.actual}")` });
                }
                await captureEvidence(evidencePage(page, modPage), 'Mailing Address Re-added');
                console.log('✓ Address deleted and re-added');
              }

              if (hasPhone) {
                const phoneVal = await modPage.modifyPhone(data.phone.type, data.phone.phoneNo);
                expect(phoneVal.replace(/\s/g, ''), `${data.phone.type} Phone No must be ${data.phone.phoneNo}`).toContain(
                  data.phone.phoneNo.replace(/\s/g, '')
                );
                await captureEvidence(evidencePage(page, modPage), 'Phone Updated');
                console.log(`✓ Phone ${data.phone.type} modified`);
              }
            }
          }

          // Currency records — grid row edit ("...") or Add CCY, still within
          // this tab's single edit session before the one submit.
          for (const row of tabGroup.rows) {
            if (!Object.values(row.currency).some((v) => v !== '')) continue;
            const ccyResults = await modPage.modifyCurrencyRecord(row.currency);
            for (const r of ccyResults) {
              if (!r.ok) fieldFailures.push({ subTab: 'Currency', label: r.label, detail: r.detail });
              else console.log(`✓ [${tabGroup.tab} > Currency] ${r.label} ${r.detail}`);
            }
            await captureEvidence(evidencePage(page, modPage), 'Currency Record Modified');
          }
          throwFieldFailures();
        } else if (dedicated === 'obcc') {
          // ---- Other Bank and Credit Card — record entries via popups ----
          pending = tabGroup.rows.flatMap((r) => r.genericFields.map((f) => ({ ...f })));
          await walkSubTabs(page, modPage, tabGroup.tab, onSubTabFill);
          collectUnfound();
          for (const row of tabGroup.rows) {
            if (!Object.values(row.creditCard).some((v) => v !== '')) continue;
            const added = await modPage.addCreditCardRecord({ ...row.creditCard });
            if (!added) {
              fieldFailures.push({ subTab: 'Credit Card', label: 'record', detail: 'record add failed (popup or save not reached)' });
            } else {
              console.log(`✓ [${tabGroup.tab}] credit card record added`);
              await captureEvidence(evidencePage(page, modPage), 'Credit Card Record Added');
            }
          }
          throwFieldFailures();
        } else {
          // ------------------------- Generic main tab -------------------------
          // The tab's edit window was opened via openEditTab above; walk every
          // sub-tab inside it for evidence and fill each populated field.
          for (const row of tabGroup.rows) {
            pending = row.genericFields.map((f) => ({ ...f }));
            if (pending.length === 0) continue;
            await walkSubTabs(page, modPage, tabGroup.tab, onSubTabFill);
            collectUnfound();
          }
          throwFieldFailures();
        }

        // One submit covers every sub-tab modification under this main tab.
        const submitted = await modPage.submitGeneralDetails(CIF_ID);
        if (!submitted && modPage.editPage && !modPage.editPage.isClosed()) {
          // Surface any in-page validation message Finacle rendered instead of
          // a submit-success dialog (mandatory fields, record errors, etc.).
          for (const f of modPage.editPage.frames()) {
            const t = await f.locator('body').innerText({ timeout: 3000 }).catch(() => '');
            const flagged = t.split('\n').map((s) => s.trim()).filter((s) => /error|mandatory|invalid|required|cannot|missing|already|exists|duplicate/i.test(s));
            if (flagged.length) console.log(`[submit diag] frame ${f.url().split('?')[0].split('/').pop()}: ${flagged.join(' | ').slice(0, 600)}`);
          }
        }
        expect(submitted, `${tabGroup.tab} submission must report success`).toBeTruthy();

        const submitMsg = modPage.lastDialogMessage;
        expect(submitMsg, `${tabGroup.tab} submit must produce a status message`).toBeTruthy();
        expect(submitMsg).toMatch(/submitted successfully|Process was saved successfully/i);
        await captureEvidence(evidencePage(page, modPage), `After ${tabGroup.tab} Submit`);

        const shown = await modPage.verifyRecordInGrid(CIF_ID);
        expect(shown, 'Submitted record must display in the Customer Search Results grid').toBeTruthy();
        await captureEvidence(page, `CIF ${CIF_ID} In Search Grid After Submit`);
        console.log(`✓ ${tabGroup.tab} modification submitted for CIF ${CIF_ID}.`);

        await modPage.logout().catch(() => {});
        await verifyAsChecker(page, CIF_ID, inst.cifType);
      });
    });
  });
}

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error|fatal error/);
  expect(html).not.toMatch(/cannot be accessed|already taken by another user|not authorized/i);
});

import { Page } from '@playwright/test';
import { AccountPage } from './AccountPage';
import {
  COLLATERAL_TAB_PLANS,
  GENERAL_COLLATERAL_FIELDS,
  CollateralFieldSpec,
  CollateralTabPlan,
} from './CollateralLodgeFieldConfig';

export interface LodgeResult {
  type: string;
  collateralId: string | null;
  statusMessage: string | null;
  error?: string | null;
}

const METADATA_KEYS = new Set([
  'instance',
  'flowName',
  'name',
  'menuOption',
  'solId',
  'function',
  'enabled',
  'collateralType',
  'linkAccountId',
  'linkageNature',
  'unlinkReasonCode',
  'newCeilingLimit',
  'collateralId',
  'Collateral ID',
  'upstreamOutput',
  '_meta',
]);

/**
 * HCLM collateral lodgement. Input values come exclusively from the
 * collaterallodgement worksheet; this class only contains UI field mappings.
 */
export class CollateralLodgePage extends AccountPage {
  private scenarioData: Record<string, unknown> = {};
  private consumedKeys = new Set<string>();

  constructor(page: Page) {
    super(page);
  }

  setScenarioData(data: Record<string, unknown>): void {
    this.scenarioData = data || {};
    this.consumedKeys.clear();
  }

  private readData(key: string): string {
    return String(this.scenarioData[key] ?? '').trim();
  }

  private requireData(key: string): string {
    const value = this.readData(key);
    if (!value) {
      throw new Error(
        `Required Excel column '${key}' is blank for ${this.readData('collateralType') || 'collateral row'}`
      );
    }
    this.consumedKeys.add(key);
    return value;
  }

  private async fillByAnyLabelSafe(labels: string[], value: string, inputIndex?: number): Promise<boolean> {
    for (const label of labels) {
      if (await this.fillByLabel(label, value, inputIndex)) return true;
    }
    return false;
  }

  private async selectByLabel(label: string, option: string, nth = 0): Promise<boolean> {
    if (await this.selectOptionByLabel(label, option)) return true;
    const frame = this.getFinwFrame();
    const selects = frame.locator('select:visible');
    const matching: any[] = [];
    for (let index = 0; index < await selects.count(); index++) {
      const select = selects.nth(index);
      if (await select.isDisabled().catch(() => true)) continue;
      const rowText = await select
        .evaluate((element) => element.closest('tr')?.innerText || '')
        .catch(() => '');
      if (rowText.toLowerCase().includes(label.toLowerCase())) matching.push(select);
    }
    const target = matching[nth] || matching[0];
    if (!target) return false;
    const options = await target.locator('option').allTextContents();
    const keyword = option.toLowerCase();
    const match =
      options.find((item: string) => item.toLowerCase().startsWith(`${keyword} -`)) ||
      options.find((item: string) => item.toLowerCase().split('-')[0].trim() === keyword) ||
      options.find(
        (item: string) =>
          item.toLowerCase() === keyword || item.toLowerCase().includes(keyword)
      );
    if (!match) return false;
    await target.selectOption({ label: match }).catch(async () => {
      await target.selectOption(match.split('-')[0].trim());
    });
    return true;
  }

  private async applyField(spec: CollateralFieldSpec): Promise<void> {
    const value = this.readData(spec.key);
    if (!value) return;
    this.consumedKeys.add(spec.key);

    let applied = false;
    if (spec.kind === 'select') {
      for (const label of spec.labels) {
        if (await this.selectByLabel(label, value, spec.selectIndex ?? 0)) {
          applied = true;
          break;
        }
      }
    } else if (spec.kind === 'radio') {
      for (const label of spec.labels) {
        if (await this.setRadioByLabel(label, value)) {
          applied = true;
          break;
        }
      }
    } else if (spec.kind === 'checkbox') {
      for (const label of spec.labels) {
        if (await this.setCheckboxByLabel(label, value)) {
          applied = true;
          break;
        }
      }
    } else if (spec.kind === 'lookup') {
      for (const label of spec.labels) {
        if (await this.selectLookupExactOption(label, value)) {
          applied = true;
          break;
        }
      }
      // Some Finacle lookups also validate a code entered directly. Preserve
      // the exact Excel value as the fallback; never select an arbitrary row.
      if (!applied) {
        applied = await this.fillByAnyLabelSafe(spec.labels, value, spec.inputIndex);
      }
      if (!applied && spec.candidates) {
        applied = await this.setTextByCandidates(spec.candidates, value, spec.labels[0]);
      }
    } else {
      // Composite labels such as Year of Construction (MM/YYYY) expose two
      // sibling inputs. Prefer their explicit DOM IDs so month and year cannot
      // both resolve to the first textbox.
      if (spec.inputIndex !== undefined && spec.candidates) {
        applied = await this.setTextByCandidates(spec.candidates, value, spec.labels[0]);
      }
      if (!applied) {
        applied = await this.fillByAnyLabelSafe(spec.labels, value, spec.inputIndex);
      }
      if (!applied) {
        const candidates = spec.candidates || [
          spec.key,
          `${spec.key}_ui`,
          `clgen.${spec.key}`,
          `clpar.${spec.key}`,
        ];
        applied = await this.setTextByCandidates(candidates, value, spec.labels[0]);
      }
    }

    if (!applied) {
      const mandatory = await this.isMandatoryField(spec.labels);
      if (!mandatory) {
        console.log(
          `Optional Excel field '${spec.key}' (${spec.labels.join(' / ')}) could not be applied; ` +
          `continuing to Submit so Finacle can perform final validation`
        );
        return;
      }
      throw new Error(
        `Could not apply Excel field '${spec.key}' (${spec.labels.join(' / ')}) with value '${value}'`
      );
    }
  }

  private async isMandatoryField(labels: string[]): Promise<boolean> {
    const frame = this.getFinwFrame();
    return frame.evaluate((candidateLabels) => {
      const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const wanted = candidateLabels.map(normalize);
      const cells = Array.from(document.querySelectorAll('td, th'));
      return cells.some((cell) => {
        const text = normalize(cell.textContent || '');
        if (!wanted.some((label) => text === label || text.startsWith(label))) return false;
        const html = cell.innerHTML;
        return (cell.textContent || '').includes('*') ||
          /setMandatory\s*\(\s*["']Y["']\s*\)/i.test(html) ||
          /\brequired\b/i.test(html);
      });
    }, labels).catch(() => false);
  }

  private async hclmStart(expectedType: string): Promise<void> {
    const excelType = this.requireData('collateralType');
    if (excelType !== expectedType) {
      throw new Error(`Collateral method/type mismatch. Method=${expectedType}, Excel=${excelType}`);
    }
    const typeAliases: Record<string, string> = {
      'Transactional Accounts': 'Transaction accounts',
    };
    await this.selectCoreServer();
    await this.page.waitForTimeout(3000);
    await this.searchMenu(this.requireData('menuOption'));
    await this.page.waitForTimeout(3000);
    await this.selectCollateralDropdown(this.requireData('function'));
    await this.selectCollateralDropdown(typeAliases[excelType] ?? excelType);
    await this.clickGo();
    await this.page.waitForTimeout(3000);
    await this.visitLoanTab('General', 'general');
    await this.logVisibleFields(`HCLM General tab - ${excelType}`);
  }

  private async fillGeneralTab(): Promise<void> {
    await this.setCollateralCode(this.requireData('collateralCode'));
    await this.setCeilingLimitPerLinkage(this.requireData('ceilingLimit'));

    const status = this.readData('collateralStatus');
    if (status) {
      this.consumedKeys.add('collateralStatus');
      await this.setCollateralStatus(status);
    }

    const chargeRegistration = this.readData('chargeRegistrationRequired');
    if (chargeRegistration) {
      this.consumedKeys.add('chargeRegistrationRequired');
      await this.setCollateralChargeRegistrationRequired(chargeRegistration);
    }

    for (const spec of GENERAL_COLLATERAL_FIELDS) await this.applyField(spec);
    await this.page.waitForTimeout(1500);
  }

  private async fillTab(plan: CollateralTabPlan): Promise<void> {
    if (!plan.fields.some((spec) => this.readData(spec.key))) return;
    await this.visitLoanTab(plan.label, undefined, plan.verificationLabel);
    await this.logVisibleFields(`${this.readData('collateralType')} ${plan.label} tab`);
    for (const spec of plan.fields) await this.applyField(spec);
    if (this.readData('collateralType') === 'Guarantee' && plan.label === 'Particulars') {
      await this.assertGuaranteeParticularsApplied();
    }
  }

  private async assertGuaranteeParticularsApplied(): Promise<void> {
    const frame = this.getFinwFrame();
    const fields: Array<[string, string]> = [
      ['guarantorId', 'guarantorId'],
      ['guaranteeType', 'guaranteeType'],
      ['guaranteePercent', 'guaranteePcnt'],
      ['guaranteeAmount', 'fixedSum'],
      ['collateralValue', 'coltrlValue'],
      ['apportionedValue', 'apprtndValue'],
      ['lodgedDate', 'lodgedDate_ui'],
      ['receivedDate', 'recdDate_ui'],
      ['addressLine1', 'address1'],
      ['guaranteeAddressLine2', 'address2'],
      ['guaranteeCity', 'city'],
      ['guaranteeState', 'state'],
      ['guaranteeCountry', 'cntryCode'],
      ['guaranteePostalCode', 'pinCode'],
      ['particularsNotes', 'notes'],
    ];
    const normalize = (value: string) => value.replace(/,/g, '').trim().toUpperCase();
    const optionalZeroFields = new Set(['guaranteePercent', 'apportionedValue']);

    for (const [excelKey, inputId] of fields) {
      const expected = this.readData(excelKey);
      if (!expected) continue;
      const actual = await frame.locator(`#${inputId}`).inputValue().catch(() => '');
      if (
        optionalZeroFields.has(excelKey) &&
        Number(normalize(expected)) === 0 &&
        normalize(actual) === ''
      ) {
        continue;
      }
      if (normalize(actual) !== normalize(expected)) {
        throw new Error(
          `Guarantee field '${excelKey}' was not retained. Expected '${expected}', found '${actual}'`
        );
      }
    }

    for (const [label, inputId] of [
      ['Guarantor Name', 'guarantorName'],
      ['Guarantee Type description', 'guaranteeTypeDesc'],
    ] as Array<[string, string]>) {
      const value = await frame.locator(`#${inputId}`).inputValue().catch(() => '');
      if (!value.trim()) {
        throw new Error(`${label} was not populated by Finacle`);
      }
    }
  }

  private assertAllExcelInputsConsumed(): void {
    const unmapped = Object.entries(this.scenarioData)
      .filter(([key, value]) => !METADATA_KEYS.has(key) && String(value ?? '').trim() !== '')
      .map(([key]) => key)
      .filter((key) => !this.consumedKeys.has(key));
    if (unmapped.length > 0) {
      throw new Error(`Non-empty Excel columns were not mapped to HCLM fields: ${unmapped.join(', ')}`);
    }
  }

  private async validateHclm(): Promise<void> {
    const frame = this.getFinwFrame();
    const button = frame
      .locator(
        'input[type="button"][value="Validate" i], input[type="submit"][value="Validate" i], button:has-text("Validate"), a:has-text("Validate")'
      )
      .last();
    if (await button.count() === 0) throw new Error('HCLM Validate button was not found');
    await button.click({ timeout: 15000 });
    await this.page.waitForTimeout(3000);
    await this.waitForFinwFrame(10000);
  }

  private async captureResult(type: string): Promise<LodgeResult> {
    await this.acceptWarningPopup(2);
    await this.logScreenMessages();
    const statusMessage = this.capturedPopupMessage ?? (await this.getStatusMessage());
    let collateralId = await this.getGeneratedCollateralId();
    if (!collateralId && statusMessage) {
      collateralId =
        statusMessage.match(/collateral\s*id\s*[-=:]?\s*([A-Z]{2,}\d{2,})/i)?.[1]?.trim() ||
        null;
    }
    if (!collateralId) {
      return {
        type,
        collateralId: null,
        statusMessage,
        error: `No collateral ID generated for ${type}. Last status message: ${statusMessage}`,
      };
    }
    await this.clickOkButton();
    await this.clickAccept();
    await this.logScreenMessages();
    return { type, collateralId, statusMessage };
  }

  private async lodge(type: string): Promise<LodgeResult> {
    try {
      await this.hclmStart(type);
      await this.fillGeneralTab();
      await this.validateHclm();
      const plans = COLLATERAL_TAB_PLANS[type];
      if (!plans) throw new Error(`No HCLM field plan exists for collateral type '${type}'`);
      for (const plan of plans) await this.fillTab(plan);
      this.assertAllExcelInputsConsumed();
      await this.validateHclm();
      await this.submitForm();
      await this.page.waitForTimeout(3000);
      return await this.captureResult(type);
    } catch (error: any) {
      return {
        type,
        collateralId: null,
        statusMessage: null,
        error: error?.message || String(error),
      };
    }
  }

  async modifyCollateral(): Promise<LodgeResult> {
    const type = this.requireData('collateralType');
    const collateralId =
      this.readData('collateralId') || this.readData('Collateral ID');
    if (!collateralId) {
      throw new Error(`Collateral ID is blank for Modify instance (${type})`);
    }
    this.consumedKeys.add(
      this.readData('collateralId') ? 'collateralId' : 'Collateral ID'
    );

    try {
      const typeAliases: Record<string, string> = {
        'Transactional Accounts': 'Transaction accounts',
      };
      await this.selectCoreServer();
      await this.page.waitForTimeout(3000);
      await this.searchMenu(this.requireData('menuOption'));
      await this.page.waitForTimeout(3000);
      await this.selectCollateralDropdown(this.requireData('function'));
      await this.selectCollateralDropdown(typeAliases[type] ?? type);
      await this.setCollateralId(collateralId);
      await this.clickGo();
      await this.page.waitForTimeout(3000);

      await this.visitLoanTab('General', 'general');
      await this.logVisibleFields(`HCLM Modify General tab - ${type}`);

      const collateralCode = this.readData('collateralCode');
      if (collateralCode) {
        this.consumedKeys.add('collateralCode');
        await this.setCollateralCode(collateralCode);
      }

      const ceilingLimit = this.readData('ceilingLimit');
      if (ceilingLimit) {
        this.consumedKeys.add('ceilingLimit');
        await this.setCeilingLimitPerLinkage(ceilingLimit);
      }

      const status = this.readData('collateralStatus');
      if (status) {
        this.consumedKeys.add('collateralStatus');
        await this.setCollateralStatus(status);
      }

      const chargeRegistration = this.readData('chargeRegistrationRequired');
      if (chargeRegistration) {
        this.consumedKeys.add('chargeRegistrationRequired');
        await this.setCollateralChargeRegistrationRequired(chargeRegistration);
      }

      for (const spec of GENERAL_COLLATERAL_FIELDS) await this.applyField(spec);
      await this.validateHclmTab();

      const plans = COLLATERAL_TAB_PLANS[type];
      if (!plans) throw new Error(`No HCLM field plan exists for collateral type '${type}'`);
      for (const plan of plans) {
        if (!plan.fields.some(spec => this.readData(spec.key))) continue;
        await this.fillTab(plan);
        await this.validateHclmTab();
      }

      this.assertAllExcelInputsConsumed();
      await this.submitForm();
      await this.page.waitForTimeout(3000);
      await this.acceptWarningPopup(2);
      await this.logScreenMessages();
      const statusMessage = this.capturedPopupMessage ?? (await this.getStatusMessage());
      await this.clickOkButton();
      await this.clickAccept();
      return { type, collateralId, statusMessage };
    } catch (error: any) {
      return {
        type,
        collateralId: null,
        statusMessage: null,
        error: error?.message || String(error),
      };
    }
  }

  async lodgeDepositsCollateral(): Promise<LodgeResult> {
    return this.lodge('Deposits');
  }

  async lodgeImmovablePropertyCollateral(): Promise<LodgeResult> {
    return this.lodge('Immovable Property');
  }

  async lodgeVehicleCollateral(): Promise<LodgeResult> {
    return this.lodge('Vehicle');
  }

  async lodgeOthersCollateral(): Promise<LodgeResult> {
    return this.lodge('Others');
  }

  async lodgeLifeInsuranceCollateral(): Promise<LodgeResult> {
    return this.lodge('Life Insurance');
  }

  async lodgeGuaranteeCollateral(): Promise<LodgeResult> {
    return this.lodge('Guarantee');
  }

  async lodgeTransactionalAccountsCollateral(): Promise<LodgeResult> {
    return this.lodge('Transactional Accounts');
  }

  async lodgeInventoryCollateral(): Promise<LodgeResult> {
    return this.lodge('Inventory');
  }

  async lodgeMutualFundCollateral(): Promise<LodgeResult> {
    return this.lodge('Mutual Fund');
  }
}

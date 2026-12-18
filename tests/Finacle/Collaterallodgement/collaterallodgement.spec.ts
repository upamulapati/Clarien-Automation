import { test, expect } from '@playwright/test';
import { CollateralLodgePage } from '../../pages/CoreBanking/CollateralLodgePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { COLLATERAL_LODGEMENT_DATA } from '../../config/excelTestData';
import {
  getSuiteName,
  recordCollateralForInstance,
  resetCollateralIds,
  updateInstanceStatus,
} from '../../helpers/sharedState';
import { getSelectedInstances } from '../../helpers/flowStepData';
import { tagInstance } from '../../helpers/instance';
import { runCollateralHccsPrevalidation } from './collateralHccsPrevalidation';

const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;
const SUITE_NAME = getSuiteName('collaterallodgement');

const selectedInstances = getSelectedInstances();
const selectedSet = selectedInstances ? new Set(selectedInstances) : null;
const scenarios = COLLATERAL_LODGEMENT_DATA.collateralLodgementTestData.filter((scenario) => {
  const instance = String(scenario.instance ?? scenario.data?.instance ?? '').trim();
  return (
    scenario.flowName === 'collaterallodgement' &&
    String(scenario.data?.function || scenario.function).toLowerCase() === 'lodge' &&
    String(scenario.enabled).toUpperCase() !== 'N' &&
    (!selectedSet || selectedSet.has(instance))
  );
});

if (scenarios.length === 0) {
  throw new Error(
    `No enabled collateral scenarios were loaded from the collaterallodgement worksheet` +
    `${selectedInstances ? ` for instances [${selectedInstances.join(', ')}]` : ''}`
  );
}

// Each Excel instance is a separate result, matching the Savings/Current Account
// pattern. Serial mode prevents later collateral types from running after a failure.
test.describe.configure({ mode: 'serial' });
test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.beforeAll(() => {
  resetCollateralIds();
});

for (const scenario of scenarios) {
  const instance = String(scenario.instance ?? scenario.data?.instance ?? '').trim();
  const type = String(scenario.data?.collateralType || scenario.name || '').trim();

  test(`HCLM - lodge ${type} collateral [instance:${instance}]`, async ({ page }) => {
    tagInstance(instance, SUITE_NAME);
    test.setTimeout(900000);

    try {
      const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
      const collateralPage = new CollateralLodgePage(page);
      await runCollateralHccsPrevalidation(collateralPage, scenario, 'HCLM');
      const methodName = `lodge${type
        .split(/[\s-]+/)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join('')}Collateral`;
      const lodgeMethod = (collateralPage as any)[methodName];

      if (typeof lodgeMethod !== 'function') {
        throw new Error(`No lodge method exists for Excel collateral type '${type}'`);
      }

      collateralPage.setScenarioData(scenario.data ?? {});
      console.log(
        `\n>>> Invoking HCLM: ${methodName} ` +
        `(instance: ${instance}, scenario: ${scenario.name || type})`
      );
      const result = await lodgeMethod.call(collateralPage);

      if (result.error || !result.collateralId) {
        throw new Error(
          `${type} collateral lodgement failed. ` +
          `${result.error || result.statusMessage || 'No collateral ID was generated'}`
        );
      }

      expect(result.statusMessage, `Expected a success message for ${type}`).toMatch(
        /(record lodged|successfully)/i
      );
      recordCollateralForInstance(
        instance,
        result.collateralId,
        result.type,
        'Lodge',
        SUITE_NAME
      );

      console.log(`=== ${result.type} ID: ${result.collateralId} ===`);
      console.log(`Status message: ${result.statusMessage}`);
      await homePage.logout();
    } catch (error: any) {
      updateInstanceStatus(
        instance,
        'failed',
        error?.message || String(error),
        SUITE_NAME
      );
      throw error;
    }
  });
}

test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

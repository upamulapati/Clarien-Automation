import { test, expect } from '@playwright/test';
import { CollateralLodgePage } from '../../pages/CoreBanking/CollateralLodgePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { COLLATERAL_LODGEMENT_DATA } from '../../config/excelTestData';
import {
  getSuiteName,
  recordCollateralForInstance,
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
    String(scenario.data?.function || scenario.function).toLowerCase() === 'modify' &&
    String(scenario.enabled).toUpperCase() !== 'N' &&
    (!selectedSet || selectedSet.has(instance))
  );
});

if (scenarios.length === 0) {
  throw new Error(
    `No enabled Modify scenarios were loaded from the collaterallodgement worksheet` +
    `${selectedInstances ? ` for instances [${selectedInstances.join(', ')}]` : ''}`
  );
}

test.describe.configure({ mode: 'serial' });
test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

for (const scenario of scenarios) {
  const instance = String(scenario.instance ?? scenario.data?.instance ?? '').trim();
  const type = String(scenario.data?.collateralType || '').trim();
  const collateralId = String(
    scenario.data?.collateralId || scenario.data?.['Collateral ID'] || ''
  ).trim();

  test(`HCLM - modify ${type} collateral [instance:${instance}]`, async ({ page }) => {
    tagInstance(instance, SUITE_NAME);
    test.setTimeout(900000);

    try {
      if (!collateralId) {
        throw new Error(`Collateral ID is blank in Excel for Modify instance ${instance}`);
      }

      const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
      const collateralPage = new CollateralLodgePage(page);
      collateralPage.setScenarioData(scenario.data ?? {});
      await runCollateralHccsPrevalidation(collateralPage, scenario, 'HCLM');

      console.log(
        `\n>>> Modifying ${type} collateral ${collateralId} from Excel instance ${instance}`
      );
      const result = await collateralPage.modifyCollateral();
      if (result.error || !result.collateralId) {
        throw new Error(
          `${type} collateral modification failed. ` +
          `${result.error || result.statusMessage || 'No success result was returned'}`
        );
      }

      expect(
        result.statusMessage,
        `Expected modification success for ${type} (${collateralId})`
      ).toMatch(/modified successfully|record modified|successfully/i);

      recordCollateralForInstance(
        instance,
        result.collateralId,
        result.type,
        'Modify',
        SUITE_NAME
      );

      console.log(`=== Modified ${result.type} ID: ${result.collateralId} ===`);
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

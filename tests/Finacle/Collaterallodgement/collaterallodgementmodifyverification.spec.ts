import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { COLLATERAL_LODGEMENT_DATA } from '../../config/excelTestData';
import {
  getSuiteName,
  readCollateralRecordForInstance,
  saveInstanceResult,
  updateInstanceStatus,
} from '../../helpers/sharedState';
import { getSelectedInstances } from '../../helpers/flowStepData';
import { tagInstance } from '../../helpers/instance';
import { runCollateralHccsPrevalidation } from './collateralHccsPrevalidation';

const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;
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
    `No enabled Modify verification scenarios were loaded from the collaterallodgement worksheet` +
    `${selectedInstances ? ` for instances [${selectedInstances.join(', ')}]` : ''}`
  );
}

test.describe.configure({ mode: 'serial' });
test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

for (const scenario of scenarios) {
  const instance = String(scenario.instance ?? scenario.data?.instance ?? '').trim();

  test(`HCLM - verify modified collateral [instance:${instance}]`, async ({ page }) => {
    tagInstance(instance, SUITE_NAME);
    test.setTimeout(900000);

    let homePage: HomePage | undefined;
    try {
      const persisted = readCollateralRecordForInstance(instance, SUITE_NAME);
      const collateralId = String(
        persisted?.id || scenario.data?.collateralId || scenario.data?.['Collateral ID'] || ''
      ).trim();
      const collateralType = String(
        persisted?.type || scenario.data?.collateralType || ''
      ).trim();

      if (!collateralId || !collateralType) {
        throw new Error(
          `Modify verification instance ${instance} is missing collateral ID or type in Excel/shared-state`
        );
      }

      ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
      const collateralPage = new AccountPage(page);
      const typeAliases: Record<string, string> = {
        'Transactional Accounts': 'Transaction accounts',
      };

      console.log(
        `\n>>> Verifying modified ${collateralType} collateral ${collateralId} ` +
        `for instance ${instance}`
      );
      await runCollateralHccsPrevalidation(collateralPage, scenario, 'HCLM');
      await page.waitForTimeout(3000);
      await collateralPage.selectCollateralDropdown('Verify');
      await collateralPage.selectCollateralDropdown(typeAliases[collateralType] ?? collateralType);
      await collateralPage.setCollateralId(collateralId);
      await collateralPage.clickGo();
      await page.waitForTimeout(3000);
      await collateralPage.submitForm();

      let successText = '';
      let statusMessage: string | null = '';
      for (let attempt = 0; attempt < 8; attempt++) {
        await collateralPage.acceptWarningPopup(2);
        await collateralPage.logScreenMessages();
        statusMessage = await collateralPage.getStatusMessage();
        successText = statusMessage ?? '';

        const requestedTabs = await collateralPage.getRequestedCollateralTabs();
        if (requestedTabs.length === 0) break;
        for (const requestedTab of requestedTabs) {
          console.log(`System requested tab: ${requestedTab}. Visiting...`);
          const tabId = requestedTab.toLowerCase().replace(/\s+/g, '');
          await collateralPage.visitLoanTab(requestedTab, tabId);
          await collateralPage.validateHclmTab();
        }
        await collateralPage.submitForm();
      }

      if (!/verified successfully/i.test(successText)) {
        for (const frame of page.frames()) {
          const body = (await frame.locator('body').innerText().catch(() => ''))
            .replace(/\s+/g, ' ')
            .trim();
          if (/verified successfully/i.test(body)) {
            successText = body;
            break;
          }
        }
      }

      expect(
        successText,
        `Expected modified ${collateralType} (${collateralId}) verification to succeed`
      ).toMatch(/verified successfully/i);

      saveInstanceResult(
        instance,
        {
          status: 'passed',
          collateralId,
          collateralType,
          operation: 'Modify',
          modificationVerified: true,
        },
        SUITE_NAME
      );

      await collateralPage.clickAccept();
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

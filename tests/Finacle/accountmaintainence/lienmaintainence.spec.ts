import { test, expect } from '@playwright/test';
import { HomePage } from '../../pages/HomePages/HomePage';
import { LienMaintenancePage, LienData } from '../../pages/CoreBanking/LienMaintenancePage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { CREDENTIALS } from '../../../data/credentials';
import { captureEvidence } from '../../helpers/evidence';
import { LIEN_MAINTENANCE_DATA } from '../../config/excelTestData';

const MAKER = CREDENTIALS.credentials;
const VERIFIER = CREDENTIALS.verifierCredentials;

// Data-driven: all test inputs are read from the central test-data loader.
// The loader reads the 'lien_maintainence' sheet in data/test-data.xlsx
// (or LIEN_STEP_DATA env) and falls back to common-data.json.

test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

test.describe('A/c. Lien Maintenance (HALM)', () => {
  let homePage: HomePage;
  let lienPage: LienMaintenancePage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    homePage = new HomePage(page);
    lienPage = new LienMaintenancePage(page);
  });

  test('HALM - Lien maintenance end-to-end', async ({ page }) => {
    expect(Array.isArray(LIEN_MAINTENANCE_DATA) && LIEN_MAINTENANCE_DATA.length > 0,
      'LIEN_MAINTENANCE_DATA must contain at least one row from Excel/common-data.json')
      .toBeTruthy();

    for (const row of LIEN_MAINTENANCE_DATA as any[]) {
      const STEP: LienData = row.data ?? row;
      const functionCode = String(STEP.function ?? STEP.Function ?? STEP.functionOption ?? 'A').trim().toUpperCase();
      const isVerify = functionCode === 'V' || functionCode.startsWith('V');
      const user = isVerify ? VERIFIER : MAKER;
      const stage = isVerify ? 'Verify' : 'Add';
      const successPattern = isVerify ? 'Record verified successfully' : 'Record added successfully';

      console.log(`=== HALM Phase: ${stage} (function ${functionCode}) ===`);

      ({ homePage } = await loginToFinacle(page, user.username, user.password));

      console.log('Invoking HALM menu...');
      await lienPage.invokeHALM(STEP);

      console.log(`Selecting Function: ${functionCode}`);
      await lienPage.selectHalMFunction(STEP);

      const accountId = lienPage.getField(STEP, 'A/c. ID', 'A/c. ID ', 'accountId', 'acctId', 'foracid');
      expect(accountId, 'A/c. ID is required in test data').toBeTruthy();
      console.log(`Entering Account ID: ${accountId}`);
      await lienPage.enterAccount(STEP);

      console.log(`Selecting Module Type: ${lienPage.getField(STEP, 'Module Type', 'moduleType') ?? 'U'}`);
      await lienPage.selectModuleType(STEP);

      const listLiens = lienPage.getField(STEP, 'List Liens', 'listLiens');
      if (listLiens) {
        console.log(`Selecting List Liens: ${listLiens}`);
        await lienPage.selectListLiens(STEP);
      }

      console.log('Clicking Go...');
      await lienPage.clickGo();
      await page.waitForTimeout(3000);

      await captureEvidence(page, `HALM ${stage} form loaded`, STEP);

      if (isVerify) {
        console.log('Clicking Submit to verify the lien...');
      } else {
        console.log('Entering lien details...');
        await lienPage.enterLienDetails(STEP);

        console.log('Clicking Add button to commit lien record...');
        await lienPage.clickAddRecord();
        await page.waitForTimeout(2000);

        await captureEvidence(page, `HALM ${stage} before submit`, STEP);
        console.log('Clicking Submit...');
      }

      await lienPage.clickSubmit();
      await page.waitForTimeout(3000);

      const status = await lienPage.assertLienSuccess(stage, successPattern);
      console.log(`HALM ${stage} status: ${status}`);

      await captureEvidence(page, `HALM ${stage} success`, { status, ...STEP });

      console.log('Clicking OK...');
      await lienPage.clickOk();

      console.log(`Logging out ${isVerify ? 'verifier' : 'maker'}...`);
      await homePage.logout();
      await page.waitForTimeout(3000);
    }
  });
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

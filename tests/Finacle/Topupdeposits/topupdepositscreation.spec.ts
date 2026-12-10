import { test, expect } from '@playwright/test';
import { TopUpDepositPage } from '../../pages/CoreBanking/TopUpDepositPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { getTopUpDepositAccounts, updateSharedState } from '../../helpers/sharedState';
import { TOP_UP_DEPOSIT_INSTANCES } from '../../config/testData';
import { CREDENTIALS } from '../../../data/credentials';

const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

const requestedInstances = (process.env.INSTANCES
  ? String(process.env.INSTANCES).split(/[,\s;|]+/)
  : process.env.INSTANCE
  ? [String(process.env.INSTANCE)]
  : []
).map((s) => s.trim()).filter(Boolean);

const CREATION_INSTANCES = TOP_UP_DEPOSIT_INSTANCES.filter(
  (i: any) =>
    String(i.enabled ?? 'Y').toUpperCase() !== 'N' &&
    String(i.function ?? 'Add').toLowerCase() === 'add' &&
    (requestedInstances.length === 0 || requestedInstances.includes(String(i.instance)))
);

test.describe.serial('Create top-up deposit accounts', () => {
  let homePage: any;

  test.beforeEach(async ({ page }) => {
    ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
  });

  for (const instance of CREATION_INSTANCES) {
    const data = instance;
    const schemeCode = String(data.schemeCode ?? '');
    const accountKey = String(data.sharedKey || `${data.instance}-${schemeCode}`);
    const testLabel =
      data.testLabel ||
      `HOAACTU - create top-up deposit account - instance ${data.instance ?? 'default'}`;

    test(testLabel, async ({ page }) => {
      test.setTimeout(900000);

      const forceRecreate =
        process.env.FORCE_TOPUP_RECREATE === '1' ||
        process.env.FORCE_TOPUP_RECREATE === 'true';

      const existingAccounts = getTopUpDepositAccounts();
      if (
        !forceRecreate &&
        existingAccounts[accountKey] &&
        existingAccounts[accountKey] !== 'NOT CAPTURED' &&
        existingAccounts[accountKey] !== 'FAILED'
      ) {
        console.log(
          `Top-up account for ${accountKey} already exists: ${existingAccounts[accountKey]}. Skipping creation.`
        );
        expect(existingAccounts[accountKey]).toBeTruthy();
        return;
      }

      if (forceRecreate) {
        updateSharedState((state) => {
          if (state.topUpDepositAccounts) {
            delete state.topUpDepositAccounts[accountKey];
            if (schemeCode) {
              delete state.topUpDepositAccounts[schemeCode];
            }
          }
        });
        console.log(`[FORCE_TOPUP_RECREATE] Cleared previous account for ${accountKey}; creating fresh.`);
      }

      const topUpPage = new TopUpDepositPage(page);
      const accountId = await topUpPage.createTopUpDeposit(schemeCode, data);

      updateSharedState((state) => {
        if (!state.topUpDepositAccounts) state.topUpDepositAccounts = {};
        state.topUpDepositAccounts[accountKey] = accountId ?? 'NOT CAPTURED';
        if (schemeCode) {
          state.topUpDepositAccounts[schemeCode] = accountId ?? 'NOT CAPTURED';
        }
      });

      console.log('====================================');
      console.log(`Generated top-up deposit account for ${accountKey}:`, accountId);
      console.log('====================================');
      expect(accountId).toBeTruthy();

      if (!page.isClosed() && homePage) {
        console.log('Logging out...');
        await homePage.logout().catch(() => {});
      }
    });
  }

  // === STRICT ASSERTIONS INJECTION ===
  test.afterEach(async ({ page }) => {
    const html = (await page.content()).toLowerCase();
    expect(html).not.toMatch(/core dump|internal server error/);
  });
});

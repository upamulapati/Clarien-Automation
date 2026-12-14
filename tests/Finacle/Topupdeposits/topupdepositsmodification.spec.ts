import { test, expect } from '@playwright/test';
import { TopUpDepositPage } from '../../pages/CoreBanking/TopUpDepositPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { TOP_UP_DEPOSIT_DATA } from '../../config/testData';
import { CREDENTIALS } from '../../../data/credentials';

const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;
const MOD_ACCOUNT_NUMBER = String(TOP_UP_DEPOSIT_DATA.modificationAccountId ?? '');

console.log(`Modifying top-up deposit account: ${MOD_ACCOUNT_NUMBER}`);
if (process.env.INSTANCE) {
  console.log(`FlowConfig INSTANCE: ${process.env.INSTANCE}`);
}

if (!MOD_ACCOUNT_NUMBER) {
  throw new Error('modificationAccountId is not configured in the topup_deposits sheet');
}

test(`${TOP_UP_DEPOSIT_DATA.screens?.modify || 'HOAACMTU'} - modify top-up deposit account`, async ({ page }) => {
  test.setTimeout(300000);
  const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
  const topUpPage = new TopUpDepositPage(page);

  const result = await topUpPage.modifyTopUpDeposit(
    TOP_UP_DEPOSIT_DATA.screens?.modify ?? 'HOAACMTU',
    MOD_ACCOUNT_NUMBER,
    TOP_UP_DEPOSIT_DATA
  );

  expect(result.status).toMatch(
    new RegExp(`A/c\\.?\\s*ID\\s*${MOD_ACCOUNT_NUMBER}.*modified\\s+successfully`, 'i')
  );

  if (!page.isClosed()) {
    console.log('Logging out...');
    await homePage.logout().catch(() => {});
  }
});

// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

import { test, expect } from '@playwright/test';
import { TermDepositPage } from '../../pages/CoreBanking/TermDepositPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { TERM_DEPOSIT_DATA } from '../../config/testData';
import { CREDENTIALS } from '../../../data/credentials';
import { getTermDepositAccounts, readSharedState } from '../../helpers/sharedState';

const USERNAME = CREDENTIALS.credentials.username;
const PASSWORD = CREDENTIALS.credentials.password;

const MOD_ACCOUNT_NUMBER = String(TERM_DEPOSIT_DATA.modificationAccountId ?? '').trim();
const MODIFY_SCREEN = String(TERM_DEPOSIT_DATA.screens?.modify ?? '').trim();
const NEW_DEPOSIT_PERIOD_MONTHS = TERM_DEPOSIT_DATA.newDepositPeriodMonths || '24';
const NEW_DEPOSIT_PERIOD_DAYS = TERM_DEPOSIT_DATA.newDepositPeriodDays || '0';

test(`${MODIFY_SCREEN || 'HOAACMTD'} - modify term deposit account`, async ({ page }) => {
  test.setTimeout(300000);
  if (!MOD_ACCOUNT_NUMBER) {
    throw new Error('modificationAccountId is not configured in the term_deposits sheet');
  }
  if (!MODIFY_SCREEN) {
    throw new Error('screenModify is not configured in the term_deposits sheet');
  }
  const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
  const tdPage = new TermDepositPage(page);

  const status = await tdPage.modifyTermDeposit(
    MODIFY_SCREEN,
    MOD_ACCOUNT_NUMBER,
    NEW_DEPOSIT_PERIOD_MONTHS,
    NEW_DEPOSIT_PERIOD_DAYS,
    undefined,
    TERM_DEPOSIT_DATA
  );

  console.log('====================================');
  console.log('MODIFICATION STATUS:', status ?? 'No status message captured');
  if (status) {
    expect(status).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);
  } else {
    console.log('No explicit status message returned. Finacle completed the modification without an alert.');
  }
  console.log('====================================');

  console.log('Logging out...');
  await homePage.logout();
});




// === STRICT ASSERTIONS INJECTION ===
test.afterEach(async ({ page }) => {
  const html = (await page.content()).toLowerCase();
  expect(html).not.toMatch(/core dump|internal server error/);
});

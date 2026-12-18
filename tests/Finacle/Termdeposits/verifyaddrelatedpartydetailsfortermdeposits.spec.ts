import { test, expect } from '@playwright/test';
import { TermDepositPage } from '../../pages/CoreBanking/TermDepositPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { TERM_DEPOSIT_DATA } from '../../config/testData';
import { CREDENTIALS } from '../../../data/credentials';
import { getTermDepositAccounts, readSharedState } from '../../helpers/sharedState';

const USERNAME = CREDENTIALS.secondCredentials.username;
const PASSWORD = CREDENTIALS.secondCredentials.password;

function getCreatedAccount(): string {
  // The Add/Delete Related Party specs act on the worksheet's
  // relatedPartyAccountId (instance 2) — verify that same account rather
  // than the latest created term deposit account in shared state.
  const accounts = getTermDepositAccounts();
  const firstAccountId = Object.values(accounts)[0] as string | undefined;
  const state = readSharedState();
  return TERM_DEPOSIT_DATA.relatedPartyAccountId || firstAccountId || state.accountId;
}

const ACCOUNT_ID = getCreatedAccount();

test('HOAACVTD - verify related party details for term deposit account', async ({ page }) => {
  test.setTimeout(300000);
  const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
  const tdPage = new TermDepositPage(page);

  // Comprehensive verification — walks every enabled tab and asserts the
  // configured worksheet values, including the added related-party record.
  const { status, failures } = await tdPage.verifyTermDepositDetails(
    TERM_DEPOSIT_DATA.screens.verify,
    ACCOUNT_ID,
    TERM_DEPOSIT_DATA
  );

  console.log('====================================');
  if (failures.length > 0) {
    console.log(`RELATED PARTY VERIFICATION FIELD MISMATCHES (${failures.length}):`);
    for (const f of failures) console.log(`  ${f}`);
  }
  console.log('RELATED PARTY VERIFICATION STATUS:', status);
  console.log('====================================');

  expect(failures, `Verification field mismatches: ${failures.join('; ')}`).toEqual([]);
  expect(status).toBeTruthy();
  // Finacle error banners ("752 - The account creation is already authorized.")
  // must not false-match the success keywords below.
  expect(status).not.toMatch(/\b[A-Z]{0,3}\d{3,4}\s*-\s|already authorized|already verified/i);
  expect(status).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);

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

import { test, expect } from '@playwright/test';
import { TermDepositPage } from '../../pages/CoreBanking/TermDepositPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { TERM_DEPOSIT_DATA } from '../../config/testData';
import { CREDENTIALS } from '../../../data/credentials';
import { getTermDepositAccounts } from '../../helpers/sharedState';

const USERNAME = CREDENTIALS.secondCredentials.username;
const PASSWORD = CREDENTIALS.secondCredentials.password;

// Prefer the latest created term deposit account captured in shared-state.json
// (written by the creation spec, keyed by scheme code). The worksheet's
// verificationAccountId / modificationAccountId remain as fallbacks for
// standalone runs where no account has been captured yet.
const sharedAccounts = getTermDepositAccounts();
const sharedValues = Object.values(sharedAccounts);
const accountFromState =
  sharedAccounts[String(TERM_DEPOSIT_DATA.schemeCode ?? '')] ||
  sharedValues[sharedValues.length - 1] ||
  '';
const ACCOUNT_ID = String(
  accountFromState ||
  TERM_DEPOSIT_DATA.verificationAccountId ||
  TERM_DEPOSIT_DATA.modificationAccountId ||
  ''
).trim();
const VERIFY_SCREEN = String(TERM_DEPOSIT_DATA.screens?.verify || 'HOAACVTD').trim();

test(`${VERIFY_SCREEN} - verify term deposit account`, async ({ page }) => {
  test.setTimeout(300000);
  if (!ACCOUNT_ID) {
    throw new Error('verificationAccountId is not configured and no captured account was found in shared state');
  }

  console.log(`Verifying term deposit account: ${ACCOUNT_ID}`);

  const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
  const tdPage = new TermDepositPage(page);

  const { status, failures } = await tdPage.verifyTermDepositDetails(
    VERIFY_SCREEN,
    ACCOUNT_ID,
    TERM_DEPOSIT_DATA
  );

  console.log('====================================');
  if (failures.length > 0) {
    console.log(`TERM DEPOSIT VERIFICATION FIELD MISMATCHES (${failures.length}):`);
    for (const f of failures) console.log(`  ${f}`);
  }
  console.log('TERM DEPOSIT VERIFICATION STATUS:', status ?? 'No status message captured');
  console.log('====================================');

  expect(failures, `Verification field mismatches: ${failures.join('; ')}`).toEqual([]);
  expect(status, `Expected a successful verification message, but got: ${status}`).toBeTruthy();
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

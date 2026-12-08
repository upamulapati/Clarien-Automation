import { test, expect } from '@playwright/test';
import { getSharedValue } from '../../helpers/sharedState';
import { RetailLoanChargeoffRecoveryPage } from '../../pages/CoreBanking/RetailLoanChargeoffRecoveryPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';

// Verifier user who checks the retail-loan chargeoff recovery.
const USERNAME = CREDENTIALS.verifierCredentials.username;
const PASSWORD = CREDENTIALS.verifierCredentials.password;

const STEP = RETAIL_LOAN_DATA[0]?.data ?? {};

// Same loan account that was used in the HRACO recovery spec (defaults to loanAccountId).
const LOAN_ACCOUNT_NUMBER = getSharedValue<string>((state) => {
  const stepKey = STEP['loanAccountId'] ?? STEP['sharedKey'];
  if (stepKey) return (state as any)[String(stepKey)] ?? (state as any).loanAccountId ?? (state as any).loanAccountNumber;
  return (state as any).loanAccountId ?? (state as any).loanAccountNumber;
});
if (!LOAN_ACCOUNT_NUMBER) throw new Error('loanAccountId must be available from the creation spec');
console.log('[SharedState] Using loan account:', LOAN_ACCOUNT_NUMBER);

test('HROCA - verify chargeoff recovery for retail loan', async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  const { homePage } = await loginToFinacle(page, USERNAME, PASSWORD);
  const recoveryPage = new RetailLoanChargeoffRecoveryPage(page);
  const menuOption = (STEP['menuOption'] as string) || 'HRACO';
  const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
  await recoveryPage.selectCoreServer();
  await recoveryPage.ensureSolContext(SOL_ID, menuOption);

  try {
    const result = await recoveryPage.verifyRecovery({
      loanAccountNumber: LOAN_ACCOUNT_NUMBER,
    });

    console.log('====================================');
    console.log('Chargeoff recovery verification message:', result.message);
    if (result.message) {
      expect(result.message).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);
    }
    console.log('Chargeoff recovery verification transaction ID:', result.transactionId ?? 'NOT CAPTURED');
  expect(result.transactionId).toBeTruthy();
    console.log('====================================');
  } finally {
    await homePage.logout().catch(() => {});
  }
});

import { test, expect } from '@playwright/test';
import { getSharedValue } from '../../helpers/sharedState';
import { HomePage } from '../../pages/HomePages/HomePage';
import { RetailLoanChargeoffPage } from '../../pages/CoreBanking/RetailLoanChargeoffPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';
import { CREDENTIALS } from '../../../data/credentials';

// Maker user who initiates the retail-loan chargeoff.
const MAKER = CREDENTIALS.credentials;

const STEP = RETAIL_LOAN_DATA[0]?.data ?? {};

// Test data: loan account to be charged off (defaults to the generic loanAccountId).
const LOAN_ACCOUNT_NUMBER = getSharedValue<string>((state) => {
  const stepKey = STEP['loanAccountId'] ?? STEP['sharedKey'];
  if (stepKey) return (state as any)[String(stepKey)] ?? (state as any).loanAccountId ?? (state as any).loanAccountNumber;
  return (state as any).loanAccountId ?? (state as any).loanAccountNumber;
});
if (!LOAN_ACCOUNT_NUMBER) throw new Error('loanAccountId must be available from the creation spec');
console.log('[SharedState] Using loan account:', LOAN_ACCOUNT_NUMBER);

test('HCOLA - retail loan chargeoff', async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  const { homePage } = await loginToFinacle(page, MAKER.username, MAKER.password);
  const chargeoffPage = new RetailLoanChargeoffPage(page);
  const menuOption = (STEP['menuOption'] as string) || 'HCOLA';
  const SOL_ID = STEP['Sol Id'] ?? STEP['SOL ID'] ?? STEP['solId'];
  await chargeoffPage.selectCoreServer();
  await chargeoffPage.ensureSolContext(SOL_ID, menuOption);

  try {
    const result = await chargeoffPage.performChargeoff({
      loanAccountNumber: LOAN_ACCOUNT_NUMBER,
      chargeoffMode: STEP['Chargeoff Mode'],
      reasonCode: STEP['Reason Code'],
      reasonDescription: STEP['Reason Description'],
    });

    console.log('====================================');
    console.log('Chargeoff message:', result.message);
    if (result.message) {
      expect(result.message).toMatch(/(?:successfully|completed|verified|authorized|authorised|created|added|modified|deleted|disbursed|linked|generated)/i);
    }
    console.log('====================================');
  } finally {
    await homePage.logout().catch(() => {});
  }
});

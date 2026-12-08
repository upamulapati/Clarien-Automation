import { test, expect } from '@playwright/test';
import { getSharedValue } from '../../helpers/sharedState';
import { ServicePackPage } from '../../pages/servicepackpage';
import { RETAIL_LOAN_DATA } from '../../config/excelTestData';

// Loan account used for the SPCAACLA close-and-verify scenario (defaults to loanAccountId).
const STEP = RETAIL_LOAN_DATA[0]?.data ?? {};
const LOAN_ACCOUNT_NUMBER = getSharedValue<string>((state) => {
  const stepKey = STEP['loanAccountId'] ?? STEP['sharedKey'];
  if (stepKey) return (state as any)[String(stepKey)] ?? (state as any).loanAccountId ?? (state as any).loanAccountNumber;
  return (state as any).loanAccountId ?? (state as any).loanAccountNumber;
});
if (!LOAN_ACCOUNT_NUMBER) throw new Error('loanAccountId must be available from the creation spec');
console.log('[SharedState] Using loan account:', LOAN_ACCOUNT_NUMBER);

test('SPCAACLA - CAACLA retail loan close and verify', async ({ page }) => {
  test.setTimeout(300000);
  page.setDefaultTimeout(20000);

  const servicePackPage = new ServicePackPage(page);

  const result = await servicePackPage.servicePackCAACLAClosureAndVerification(LOAN_ACCOUNT_NUMBER, { solId: STEP['Sol Id'] });

  console.log('====================================');
  console.log('CAACLA close message:', result.closeMessage);
  console.log('CAACLA verify message:', result.verifyMessage);
  console.log('Close Go screenshot:', result.closeGoScreenshotPath);
  console.log('Verify Submit screenshot:', result.verifySubmitScreenshotPath);
  console.log('====================================');

  // Hard assertion: verification must end with a success indicator.
  expect(result.verifyMessage, `CAACLA verification did not return a success message. Got: ${result.verifyMessage}`).toMatch(/success|verified|authorised|authorized/i);
});
import { test, expect } from '@playwright/test';
import { ServicePackPage } from '../../pages/servicepackpage';
import { TRANSFER_DATA } from '../../config/excelTestData';

const HADVC_ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'hadvcServicePack') ?? {};
const STEP: any = HADVC_ROW.data ?? {};

test.describe(STEP.testLabel ? `HADVC - ${STEP.testLabel}` : 'HADVC - Service Pack Validation', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  test(STEP.testLabel ?? 'HADVC - report queue generated and criteria reset', async ({ page }) => {
    test.setTimeout(300000);
    const spPage = new ServicePackPage(page);
    const result = await spPage.servicePackHADVCValidation(STEP);

    expect(result.reportGenerated, 'HADVC report page was not displayed.').toBe(true);
    console.log(`HADVC report page displayed. Screenshot: ${result.reportScreenshot}`);

    expect(result.criteriaFlushed, 'HADVC criteria fields were not flushed out after clicking OK.').toBe(true);
    console.log(`HADVC criteria reset screenshot: ${result.resetScreenshot}`);
  });
});

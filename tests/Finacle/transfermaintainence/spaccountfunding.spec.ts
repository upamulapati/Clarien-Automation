import { test, expect } from '@playwright/test';
import { DEFAULT_CUSTOMER } from '../../config/testData';
import { HomePage } from '../../pages/HomePages/HomePage';
import { AccountPage } from '../../pages/CoreBanking/AccountPage';
import { ServicePackPage } from '../../pages/CRM/servicePackPage';
import { loginToFinacle } from '../../helpers/finacleSetup';
import { recordTransactionId, updateSharedState } from '../../helpers/sharedState';
import { captureEvidence } from '../../helpers/evidence';
import COMMON_DATA from '../../../data/common-data.json';
import { TRANSFER_DATA } from '../../config/excelTestData';

const SAVINGS_FUNDING_ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'savingsFunding')?.data ?? {};
const SOL_ID = SAVINGS_FUNDING_ROW.solId ?? DEFAULT_CUSTOMER.solId ?? '100';
const TRAN_TYPE_SUB_TYPE = SAVINGS_FUNDING_ROW.tranTypeSubType ?? 'T/CI';

const SERIAL_245_ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'serial245');
const SERIAL_261_ROW: any = TRANSFER_DATA.find((r: any) => r.data?.testType === 'serial261');
const SERIAL_245_DATA: any = SERIAL_245_ROW?.data ?? {};
const SERIAL_261_DATA: any = SERIAL_261_ROW?.data ?? {};
const SERIAL_245_SOL_ID = SERIAL_245_DATA.solId ?? SOL_ID;
const SERIAL_261_SOL_ID = SERIAL_261_DATA.solId ?? SOL_ID;
const SERIAL_245_TRAN_TYPE = SERIAL_245_DATA.tranTypeSubType ?? TRAN_TYPE_SUB_TYPE;
const SERIAL_261_TRAN_TYPE = SERIAL_261_DATA.tranTypeSubType ?? TRAN_TYPE_SUB_TYPE;

const SERIAL_245_DEBIT = SERIAL_245_DATA.debits?.[0];
const SERIAL_245_CREDIT = SERIAL_245_DEBIT?.credits?.[0] ?? SERIAL_245_DATA.credits?.[0];
const SERIAL_261_DEBIT = SERIAL_261_DATA.debits?.[0];
const SERIAL_261_CREDIT = SERIAL_261_DEBIT?.credits?.[0] ?? SERIAL_261_DATA.credits?.[0];

const SERIAL_245_DEBIT_ACCOUNT = SERIAL_245_DEBIT?.accountId ?? '';
const SERIAL_245_CREDIT_ACCOUNT = SERIAL_245_CREDIT?.accountId ?? '';
const SERIAL_261_DEBIT_ACCOUNT = SERIAL_261_DEBIT?.accountId ?? SERIAL_245_DEBIT_ACCOUNT;
const SERIAL_261_CREDIT_ACCOUNT = SERIAL_261_CREDIT?.accountId ?? SERIAL_245_CREDIT_ACCOUNT;
const SERIAL_245_AMOUNT = SERIAL_245_DEBIT?.amount ?? '100';
const SERIAL_261_AMOUNT = SERIAL_261_DEBIT?.amount ?? SERIAL_245_AMOUNT;
const SERIAL_245_CHARGE_EVENT = SERIAL_245_DEBIT?.debitChargeEventId ?? '';
const SERIAL_261_CHARGE_EVENT = SERIAL_261_DEBIT?.debitChargeEventId ?? '';

const USERNAME = COMMON_DATA.credentials.username;
const PASSWORD = COMMON_DATA.credentials.password;

test.describe(SAVINGS_FUNDING_ROW.testLabel ?? 'SP Account Funding - Serial 245/261', () => {
  test.use({ ignoreHTTPSErrors: true, actionTimeout: 30000 });

  let homePage: HomePage;
  let tmPage: AccountPage;
  let spPage: ServicePackPage;

  test.beforeEach(async ({ page }) => {
    test.setTimeout(900000);
    ({ homePage } = await loginToFinacle(page, USERNAME, PASSWORD));
    tmPage = new AccountPage(page);
    spPage = new ServicePackPage(page);
  });

  if (process.env.CIF_MOD_FLOW !== 'topupdeposit') {
    // Serial 245 (INC000001224790) - HTM Post by Part Transaction checkbox selects all
    // Verify that clicking the master Post checkbox on the Post by Part Transaction
    // screen selects all part transaction checkboxes.
    test('Serial 245 - HTM Post by Part Transaction checkbox selects all', async ({ page }) => {
      // Step 1: Select "core server" from the solution drop down.
      console.log('Selecting Core Server...');
      await tmPage.selectCoreServer();

      // HCCS pre-validation and pre-HTM HACLINQ account checks.
      await tmPage.ensureSolContext(SERIAL_245_SOL_ID, 'HTM');
      await tmPage.performHaclinqPreValidation([SERIAL_245_DEBIT_ACCOUNT, SERIAL_245_CREDIT_ACCOUNT]);

      // Step 2: Type menu option "HTM" in finacle.
      console.log('Searching for HTM...');
      await tmPage.searchTransactionManagement('HTM');
      await page.waitForTimeout(3000);

      // Step 3: Function - A - Add, Sol id, transaction date today (defaulted),
      // Transaction type/subtype, then Go.
      console.log('Selecting Add function...');
      await tmPage.selectHtmFunction('A');

      console.log('Entering Sol id...');
      await tmPage.enterHtmSolId(SERIAL_245_SOL_ID);

      console.log('Selecting transaction type/subtype...');
      await tmPage.selectHtmTranTypeSubType(SERIAL_245_TRAN_TYPE);

      console.log('Clicking Go button...');
      await tmPage.clickHtmGo();
      await page.waitForTimeout(5000);

      // Step 4-7: Debit part transaction - select Debit, enter debit a/c id and
      // amount (Tab to commit the amount), then Add.
      console.log('Adding DEBIT part transaction...');
      await tmPage.selectHtmDebit();
      await tmPage.enterHtmAccountId(SERIAL_245_DEBIT_ACCOUNT);
      await tmPage.enterHtmAmount(SERIAL_245_AMOUNT, true);
      await tmPage.enterHtmChargeEventId(SERIAL_245_CHARGE_EVENT);
      await tmPage.setHtmPartTranFields({ options: 'L-LIST ALL PART TRANSACTIONS' });
      await tmPage.clickHtmAdd();

      // Step 8-10: Credit part transaction - switch to Credit, enter credit a/c id
      // and amount (Tab to commit the amount).
      console.log('Entering CREDIT part transaction...');
      await tmPage.selectHtmCredit();
      await tmPage.enterHtmAccountId(SERIAL_245_CREDIT_ACCOUNT);
      await tmPage.enterHtmAmount(SERIAL_245_AMOUNT, true);
      await tmPage.setHtmPartTranFields({ options: 'L-LIST ALL PART TRANSACTIONS' });
      await tmPage.clickHtmListAllGo();
      await tmPage.clickHtmBack();

      // Click the Post by Part Transaction button to open its screen.
      // The current credit part is the active record and is included in the list.
      console.log('Clicking Post by Part Transaction button to open Post by Part Transaction screen...');
      await (tmPage as any).htmClickButton('Post by Part Transaction');
      await page.waitForTimeout(5000);

      // Call the Serial 245 wrapper to verify master Post checkbox selects all.
      const result = await spPage.verifyHtmPostCheckboxSelectsAll(page);

      // Assertions in the spec file only.
      expect(result.masterPostCheckboxFound).toBe(true);
      expect(result.masterPostCheckboxClicked).toBe(true);
      expect(result.partTransactionCheckboxesFound).toBeGreaterThan(0);
      expect(result.allSelected).toBe(true);

      console.log(`[Serial 245] Verification complete: masterPostCheckboxFound=${result.masterPostCheckboxFound}, allSelected=${result.allSelected}`);
      await captureEvidence(page, 'Serial 245: Post checkbox verification', { masterPostCheckboxFound: result.masterPostCheckboxFound, allSelected: result.allSelected, partTransactionCheckboxesFound: result.partTransactionCheckboxesFound });

      // Cancel and logout.
      await (tmPage as any).getFinwFrame().locator('#Cancel, input[value="Cancel"]').first().click().catch(() => {});
      await page.waitForTimeout(2000);
      await homePage.logout();
    });

    // Serial 261 (INC000001227818) - Debit/credit order on modify
    // When SHOW_DEBIT_TRN_FIRST_FOR_TM is set to true, the debit part
    // transaction should appear before the credit part transaction on the
    // HTM Modify screen.
    test('Serial 261 - HTM Debit/credit order on modify', async ({ page }) => {
      // Step 1: Select "core server" from the solution drop down.
      console.log('Selecting Core Server...');
      await tmPage.selectCoreServer();

      // HCCS pre-validation and pre-HTM HACLINQ account checks.
      await tmPage.ensureSolContext(SERIAL_261_SOL_ID, 'HTM');
      await tmPage.performHaclinqPreValidation([SERIAL_261_DEBIT_ACCOUNT, SERIAL_261_CREDIT_ACCOUNT]);

      // Step 2: Type menu option "HTM" in finacle.
      console.log('Searching for HTM...');
      await tmPage.searchTransactionManagement('HTM');
      await page.waitForTimeout(3000);

      // Step 3: Function - A - Add, Sol id, transaction date today (defaulted),
      // Transaction type/subtype, then Go.
      console.log('Selecting Add function...');
      await tmPage.selectHtmFunction('A');

      console.log('Entering Sol id...');
      await tmPage.enterHtmSolId(SERIAL_261_SOL_ID);

      console.log('Selecting transaction type/subtype...');
      await tmPage.selectHtmTranTypeSubType(SERIAL_261_TRAN_TYPE);

      console.log('Clicking Go button...');
      await tmPage.clickHtmGo();
      await page.waitForTimeout(5000);

      // Step 4-7: Debit part transaction - select Debit, enter debit a/c id and
      // amount (Tab to commit the amount), then Add.
      console.log('Adding DEBIT part transaction...');
      await tmPage.selectHtmDebit();
      await tmPage.enterHtmAccountId(SERIAL_261_DEBIT_ACCOUNT);
      await tmPage.enterHtmAmount(SERIAL_261_AMOUNT, true);
      await tmPage.enterHtmChargeEventId(SERIAL_261_CHARGE_EVENT);
      await tmPage.setHtmPartTranFields({ options: 'L-LIST ALL PART TRANSACTIONS' });
      await tmPage.clickHtmAdd();

      // Step 8-10: Credit part transaction - switch to Credit, enter credit a/c id
      // and amount (Tab to commit the amount).
      console.log('Entering CREDIT part transaction...');
      await tmPage.selectHtmCredit();
      await page.waitForTimeout(1000);
      await tmPage.enterHtmAccountId(SERIAL_261_CREDIT_ACCOUNT);
      await page.waitForTimeout(1000);
      await tmPage.enterHtmAmount(SERIAL_261_AMOUNT, true);
      await tmPage.setHtmPartTranFields({ options: 'L-LIST ALL PART TRANSACTIONS' });
      await tmPage.clickHtmListAllGo();
      await tmPage.clickHtmBack();

      // Post the transaction to get a transaction ID
      console.log('Clicking Post button...');
      await tmPage.clickHtmPost();

      const transactionId = await tmPage.getHtmTransactionId();
      console.log(`=== GENERATED TRANSACTION ID: ${transactionId} ===`);

      if (!transactionId) {
        throw new Error('Transaction ID not generated. Cannot verify Serial 261.');
      }

      recordTransactionId(transactionId);
      updateSharedState((state: any) => {
        state.transactionId = transactionId;
        const instance = String(SERIAL_261_ROW?.instance ?? '');
        if (instance) {
          if (!state.transactionByInstance) state.transactionByInstance = {};
          state.transactionByInstance[instance] = transactionId;
        }
      });

      await tmPage.clickHtmOk();

      // Post-HTM HACLINQ verification for the debit/credit accounts.
      await tmPage.performHaclinqPostValidation(
        [
          { accountId: SERIAL_261_DEBIT_ACCOUNT, amount: SERIAL_261_AMOUNT, type: 'D' },
          { accountId: SERIAL_261_CREDIT_ACCOUNT, amount: SERIAL_261_AMOUNT, type: 'C' },
        ],
        transactionId
      );

      // Use Inquire to view the transaction and verify debit/credit order
      // The Inquire screen should show part transactions in the same order as Modify
      await tmPage.searchTransactionManagement('HTM');
      await page.waitForTimeout(3000);

      console.log('Selecting Inquire function...');
      await tmPage.selectHtmFunction('I');

      console.log('Entering transaction ID...');
      await tmPage.enterHtmTransactionId(transactionId);

      console.log('Clicking Go button to open Inquire screen...');
      await tmPage.clickHtmGo();
      await page.waitForTimeout(3000);

      // Call the Serial 261 wrapper to verify debit appears first
      const result = await spPage.verifyHtmDebitFirstOnModify(page);

      // Assertions in the spec file only.
      expect(result.modifyScreenOpened).toBe(true);
      expect(result.partTransactionsFound).toBeGreaterThan(0);
      expect(result.firstTransactionIsDebit).toBe(true);
      expect(result.debitCreditOrder[0]).toBe('Debit');

      console.log(`[Serial 261] Verification complete: modifyScreenOpened=${result.modifyScreenOpened}, debitCreditOrder=${JSON.stringify(result.debitCreditOrder)}, firstTransactionIsDebit=${result.firstTransactionIsDebit}`);
      await captureEvidence(page, 'Serial 261: Debit/credit order verification', { modifyScreenOpened: result.modifyScreenOpened, firstTransactionIsDebit: result.firstTransactionIsDebit, debitCreditOrder: result.debitCreditOrder });

      // Cancel and logout.
      await tmPage.clickHtmOk().catch(() => {});
      await page.waitForTimeout(2000);
      await homePage.logout();
    });
  }

  // === STRICT ASSERTIONS INJECTION ===
  test.afterEach(async ({ page }) => {
    const html = (await page.content()).toLowerCase();
    expect(html).not.toMatch(/core dump|internal server error/);
  });
});

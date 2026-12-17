import { Page, Dialog } from '@playwright/test';
import { AppConfig } from './crmTestData';
import { LoginPage } from '../pages/HomePages/LoginPage';
import { captureEvidence } from '../helpers/evidence';

// =====================================================================
// Global logout state flag
// =====================================================================
let logoutInProgress = false;

export function setLogoutInProgress(value: boolean): void {
  logoutInProgress = value;
}

export function isLogoutInProgress(): boolean {
  return logoutInProgress;
}

// =====================================================================
// Helper: Login to the application
// =====================================================================
export async function login(page: Page, config: AppConfig) {
  setupDialogHandlers(page);
  const loginPage = new LoginPage(page);
  const lf = page.frameLocator('iframe[name="loginFrame"]');

  for (let attempt = 0; attempt < 3; attempt++) {
    await loginPage.goto(config.baseUrl);
    await loginPage.login(config.username, config.password);
    await page.waitForTimeout(10000);

    // Check if appSelect is visible (normal login success)
    const appSelectVisible = await lf.locator('#appSelect').isVisible({ timeout: 5000 }).catch(() => false);
    if (appSelectVisible) {
      console.log('✓ appSelect visible after login');
      await captureEvidence(page, 'CRM login complete', { username: config.username, baseUrl: config.baseUrl });
      return;
    }

    // Handle "already logged in" scenarios (Reset Login page, errorPage.jsp)
    await loginPage.handleAlreadyLoggedIn(config.username, config.password);

    // Check appSelect again after handling
    const appSelectAfter = await lf.locator('#appSelect').isVisible({ timeout: 10000 }).catch(() => false);
    if (appSelectAfter) {
      console.log('✓ appSelect visible after session reset');
      await captureEvidence(page, 'CRM login complete (session reset)', { username: config.username, baseUrl: config.baseUrl });
      return;
    }

    console.log(`⚠ appSelect not visible after login (attempt ${attempt + 1}/3)`);
    if (attempt < 2) await page.waitForTimeout(3000);
  }
  console.log('⚠ Login failed after all attempts — proceeding anyway');
}

// =====================================================================
// Helper: Setup dialog and popup handlers
// Auto-accepts all dialogs and logs messages. When lastDialogMessages
// is provided, messages are also tracked in that array (used by CRM
// flows that inspect dialog text for CIF IDs or confirmations).
// =====================================================================
export function setupDialogHandlers(page: Page, lastDialogMessages?: string[]) {
  page.on('dialog', async (d: Dialog) => {
    const msg = d.message();
    lastDialogMessages?.push(msg);
    console.log(`Dialog message: ${msg.substring(0, 150)}`);
    if (d.type() === 'beforeunload') {
      // Dismissing a beforeunload dialog lets Finacle navigate to the next screen.
      await d.dismiss().catch(() => {});
    } else if (d.type() === 'prompt') {
      await d.accept(d.defaultValue()).catch(() => {});
    } else {
      await d.accept().catch(() => {});
    }
  });

  page.on('popup', async popup => {
    try {
      await new Promise(r => setTimeout(r, 500));
      if (popup.isClosed()) return;
      const url = popup.url();
      console.log(`Global popup handler: ${url.substring(url.lastIndexOf('/') + 1).substring(0, 80)}`);

      const popupTitle = (await popup.title().catch(() => '')) || '';
      if (url.includes('fetch.jsp')) {
        // Finacle lookup/fetch popups normally populate the opener's fields and
        // self-close. If one lingers (e.g. VALACCTID for a prefilled account),
        // click a result row or OK button so the value is committed, then close.
        try {
          await popup.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
          await popup.waitForTimeout(2000);
          if (popup.isClosed()) return;
          const choice = popup.locator('a[href*="return"], a[onclick*="return"], a[onclick*="select"], td a').first();
          if (await choice.count().catch(() => 0) > 0) {
            await choice.click({ timeout: 3000 }).catch(() => {});
            await popup.waitForTimeout(1000);
          }
          if (!popup.isClosed()) {
            const okBtn = popup.locator('input[type="button"], input[type="submit"], button')
              .filter({ hasText: /^(OK|Accept|Select|Done|Close)$/i }).first();
            if (await okBtn.count().catch(() => 0) > 0) {
              await okBtn.click({ timeout: 3000 }).catch(() => {});
              await popup.waitForTimeout(1000);
            }
          }
          if (!popup.isClosed()) await popup.close().catch(() => {});
          console.log('Handled fetch.jsp popup');
        } catch (_) {}
      }
      if (url.includes('excp_popup_screen') || /warning|exception/i.test(url) || /warning|exception/i.test(popupTitle)) {
        console.log(`excp/warning popup detected: ${url.substring(url.lastIndexOf('/') + 1).substring(0, 80)}`);
        try {
          await popup.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
          const bodyText = await popup.locator('body').innerText({ timeout: 3000 }).catch(() => '');
          const cleanBody = bodyText.replace(/\s+/g, ' ').trim();
          console.log(`excp/warning popup body: ${cleanBody.substring(0, 400)}`);

          // Accept the popup if it has a standard confirmation button.
          const acceptBtn = popup.locator('input[type="button"], input[type="submit"], button, a[onclick]')
            .filter({ hasText: /^(OK|Accept|Continue|Close|Yes)$/i })
            .first();
          if (await acceptBtn.count().catch(() => 0) > 0) {
            await acceptBtn.click({ timeout: 5000 }).catch(() => {});
            console.log('Accepted excp/warning popup');
          }
        } catch (_) {}
      }

      popup.on('dialog', async (dialog) => {
        const msg = dialog.message();
        console.log(`Popup dialog: "${msg}"`);
        lastDialogMessages?.push(msg);
        if (dialog.type() === 'beforeunload' || /log\s*out|logoff|are you sure/i.test(msg)) {
          await dialog.dismiss().catch(() => {});
        } else {
          await dialog.accept().catch(() => {});
        }
      });
    } catch (_) {}
  });
}

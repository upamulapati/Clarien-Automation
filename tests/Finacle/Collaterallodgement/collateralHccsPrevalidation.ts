import { AccountPage } from '../../pages/CoreBanking/AccountPage';

export async function runCollateralHccsPrevalidation(
  accountPage: AccountPage,
  scenario: any,
  defaultMenu: string
): Promise<void> {
  const data = scenario?.data ?? scenario ?? {};
  const solId = String(data.solId ?? '').trim();
  if (!solId) {
    const instance = String(data.instance ?? scenario?.instance ?? 'unknown');
    throw new Error(
      `Collateral Excel column 'solId' is required for instance ${instance}`
    );
  }

  const menuOption = String(data.menuOption || scenario?.menuOption || defaultMenu).trim();
  console.log(`Running HCCS prevalidation for Head SOL ${solId} and menu ${menuOption}...`);
  await accountPage.selectCoreServer();
  await accountPage.ensureSolContext(solId, menuOption);
  console.log(`HCCS prevalidation passed for Head SOL ${solId}`);
}

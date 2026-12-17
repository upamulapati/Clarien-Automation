import { AccountPage } from '../../pages/CoreBanking/AccountPage';

export async function runHpordmHccsPrevalidation(
  accountPage: AccountPage,
  scenario: any
): Promise<void> {
  const solId = String(scenario.data?.solId ?? '').trim();
  if (!solId) {
    throw new Error(`HPORDM Excel column 'solId' is required for scenario '${scenario.name}'`);
  }

  const menuOption = String(scenario.menuOption || 'HPORDM').trim();
  console.log(`Running HCCS prevalidation for Head SOL ${solId}...`);
  await accountPage.ensureSolContext(solId, menuOption);
  console.log(`HCCS prevalidation passed for Head SOL ${solId}`);
}

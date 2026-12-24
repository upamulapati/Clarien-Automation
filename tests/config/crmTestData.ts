import * as fs from 'fs';
import * as path from 'path';
import { CREDENTIALS } from '../../data/credentials';

// =====================================================================
// Type Definitions
// =====================================================================

export interface TimeoutConfig {
  veryShort: number;
  short: number;
  short3: number;
  medium: number;
  medium4: number;
  long: number;
  long15: number;
  popupLoad: number;
  formLoad: number;
  crmLoad: number;
  testTimeout: number;
}

export interface AppConfig {
  baseUrl: string;
  username: string;
  password: string;
  timeouts: TimeoutConfig;
}

export interface VerificationOptions {
  cifId: string;
  screenId: string;
  menuKeywords: string[];
  menuFrameName?: string;
  popupCloseUrls: string[];
  approvalLinkStyle: 'retail' | 'corporate';
  searchMenuItem: string;
  searchCriteria: string;
  statusLabel: string;
  screenshotPrefix: string;
  summaryTitle: string;
  sectionLabel: string;
  decision?: string;
  remarks?: string;
}

// =====================================================================
// Exported Test Data
// =====================================================================

const stepDataPath = process.env.CRM_STEP_DATA;
const defaultDataPath = path.resolve(__dirname, 'crmTestData.json');
const resolvedStepDataPath = path.resolve(__dirname, '..', '..', 'data', 'crm-step-data.json');
const crmTestData = (stepDataPath && fs.existsSync(stepDataPath))
  ? JSON.parse(fs.readFileSync(stepDataPath, 'utf8'))
  : fs.existsSync(resolvedStepDataPath)
    ? JSON.parse(fs.readFileSync(resolvedStepDataPath, 'utf8'))
    : JSON.parse(fs.readFileSync(defaultDataPath, 'utf8'));

export const CRM_TEST_DATA = crmTestData;

export function getPrimaryConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    baseUrl: crmTestData.common.baseUrl,
    username: CREDENTIALS.credentials.username,
    password: CREDENTIALS.credentials.password,
    timeouts: crmTestData.common.timeouts as TimeoutConfig,
    ...overrides
  };
}

export function getVerificationConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    baseUrl: crmTestData.common.baseUrl,
    username: CREDENTIALS.verifierCredentials.username,
    password: CREDENTIALS.verifierCredentials.password,
    timeouts: crmTestData.common.timeouts as TimeoutConfig,
    ...overrides
  };
}

// Maker config — used by the CIF modification maker specs (edits an existing CIF).
export function getMakerConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    baseUrl: crmTestData.common.baseUrl,
    username: CREDENTIALS.thirdCredentials.username,
    password: CREDENTIALS.thirdCredentials.password,
    timeouts: crmTestData.common.timeouts as TimeoutConfig,
    ...overrides
  };
}

// Checker config — used by the CIF modification verification (checker) specs.
export function getCheckerConfig(overrides?: Partial<AppConfig>): AppConfig {
  return {
    baseUrl: crmTestData.common.baseUrl,
    username: CREDENTIALS.verifierCredentials.username,
    password: CREDENTIALS.verifierCredentials.password,
    timeouts: crmTestData.common.timeouts as TimeoutConfig,
    ...overrides
  };
}

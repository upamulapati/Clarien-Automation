import * as fs from 'fs';
import * as path from 'path';

export type CifType = 'retail' | 'corporate';
export type CifStatusOperationName = 'SUSPEND' | 'UNDO_SUSPEND';

export interface CifStatusOperation {
  instance: string;
  cifType: CifType;
  operation: CifStatusOperationName;
  cifId: string;
  attachNotes: string;
  validTill: string;
  selectedReasons: string[];
  undoRemarks: string;
  approvalDecision: string;
  approvalRemarks: string;
}

const EXISTING_CIF_FLOW = 'crmCIFExistingSuspendUndo';

function requiredString(value: unknown, field: string, instance: string): string {
  const result = String(value ?? '').trim();
  if (!result) {
    throw new Error(`[${EXISTING_CIF_FLOW}] Missing ${field} for instance ${instance}`);
  }
  return result;
}

/**
 * Loads the one Excel row selected by FlowConfig for the existing-CIF flow.
 * Other CRM flows return null and retain their generated-CIF/shared-state behavior.
 */
export function getCifStatusOperation(
  expectedCifType: CifType,
  expectedOperation: CifStatusOperationName
): CifStatusOperation | null {
  if (process.env.FLOW_NAME !== EXISTING_CIF_FLOW) return null;

  const stepDataPath = process.env.STEP_DATA;
  if (!stepDataPath) {
    throw new Error(`[${EXISTING_CIF_FLOW}] STEP_DATA was not supplied by the orchestrator`);
  }

  const resolvedPath = path.resolve(stepDataPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`[${EXISTING_CIF_FLOW}] Step data file not found: ${resolvedPath}`);
  }

  const content = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  const rows = Array.isArray(content?.data) ? content.data : [];
  const requestedInstance = String(process.env.INSTANCE || '').trim();
  const row = rows.find((candidate: any) =>
    !requestedInstance || String(candidate?.instance ?? '').trim() === requestedInstance
  );

  if (!row) {
    throw new Error(
      `[${EXISTING_CIF_FLOW}] No Excel data found for instance ${requestedInstance || '(unset)'}`
    );
  }

  const instance = requiredString(row.instance ?? requestedInstance, 'instance', requestedInstance);
  const data = row.data ?? {};
  const cifType = requiredString(data.cifType, 'cifType', instance).toLowerCase();
  const operation = requiredString(data.operation, 'operation', instance).toUpperCase();
  const cifId = requiredString(data.cifId, 'cifId', instance);
  const selectedReasons = requiredString(data.selectedReasons, 'selectedReasons', instance)
    .split('|')
    .map((reason: string) => reason.trim())
    .filter(Boolean);
  const approvalDecision = requiredString(data.approvalDecision, 'approvalDecision', instance);
  const approvalRemarks = requiredString(data.approvalRemarks, 'approvalRemarks', instance);
  const attachNotes = String(data.attachNotes ?? '').trim();
  const validTill = String(data.validTill ?? '').trim();
  const undoRemarks = String(data.undoRemarks ?? '').trim();

  if (cifType !== expectedCifType) {
    throw new Error(
      `[${EXISTING_CIF_FLOW}] Instance ${instance} has cifType=${cifType}; expected ${expectedCifType}`
    );
  }
  if (operation !== expectedOperation) {
    throw new Error(
      `[${EXISTING_CIF_FLOW}] Instance ${instance} has operation=${operation}; expected ${expectedOperation}`
    );
  }
  if (!/^\d+$/.test(cifId)) {
    throw new Error(
      `[${EXISTING_CIF_FLOW}] Instance ${instance} has invalid cifId="${cifId}"; digits are required`
    );
  }
  if (selectedReasons.length === 0) {
    throw new Error(
      `[${EXISTING_CIF_FLOW}] Instance ${instance} must provide at least one selected reason`
    );
  }
  if (!['Approve', 'Close'].includes(approvalDecision)) {
    throw new Error(
      `[${EXISTING_CIF_FLOW}] Instance ${instance} has unsupported approvalDecision="${approvalDecision}"`
    );
  }
  if (expectedOperation === 'SUSPEND') {
    requiredString(attachNotes, 'attachNotes', instance);
    requiredString(validTill, 'validTill', instance);
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(validTill)) {
      throw new Error(
        `[${EXISTING_CIF_FLOW}] Instance ${instance} has invalid validTill="${validTill}"; use DD/MM/YYYY`
      );
    }
  } else {
    requiredString(undoRemarks, 'undoRemarks', instance);
  }

  return {
    instance,
    cifType: expectedCifType,
    operation: expectedOperation,
    cifId,
    attachNotes,
    validTill,
    selectedReasons,
    undoRemarks,
    approvalDecision,
    approvalRemarks
  };
}

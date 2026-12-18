import { readSharedState, getSuiteName, getInstanceResult, saveInstanceResult } from './sharedState';
import { getSelectedInstances } from './flowStepData';

// ---------------------------------------------------------------------
// Per-instance Demand Draft flow helpers.
//
// Each issuance instance stores its generated identifiers under
// state[<suite>].instances[<instance>] so downstream steps (Modify /
// Post / Cancel / Cancel-Post) can target the DD produced by a specific
// issuance instance when FlowConfig lists multiple instances
// (dataRowId=1,2). Flat keys (state.demandDraftId, ...) remain as
// last-write fallbacks for single-instance flows and standalone runs.
// ---------------------------------------------------------------------

export const DD_SUITE = getSuiteName('demanddraft');

/** Instances selected for the current step (from STEP_DATA / INSTANCES env), or null when unfiltered. */
export function selectedInstanceSet(): Set<string> | null {
  const sel = getSelectedInstances();
  return sel && sel.length ? new Set(sel.map((s) => String(s).trim())) : null;
}

/** Per-instance result record for a demanddraft flow instance. */
export function ddInstanceData(instance: string | number | undefined): Record<string, any> {
  if (instance == null) return {};
  return (getInstanceResult(instance, DD_SUITE) ?? {}) as Record<string, any>;
}

/** Merge fields into state[demanddraft].instances[instance]. */
export function saveDDInstanceResult(instance: string | number | undefined, fields: Record<string, any>): void {
  if (instance == null || String(instance).trim() === '') return;
  saveInstanceResult(instance, fields, DD_SUITE);
}

/** Issuance instances that produced a demandDraftId so far. */
export function issuedDDInstances(): string[] {
  const insts = (readSharedState() as any)[DD_SUITE]?.instances ?? {};
  return Object.keys(insts).filter((k) => insts[k]?.demandDraftId);
}

/** Instances that produced a demandDraftCancellationId so far. */
export function cancelledDDInstances(): string[] {
  const insts = (readSharedState() as any)[DD_SUITE]?.instances ?? {};
  return Object.keys(insts).filter((k) => insts[k]?.demandDraftCancellationId);
}

/**
 * Work items for a spec that operates on previously generated DDs.
 * - When the step selected instances (dataRowId), iterate those.
 * - Otherwise iterate every instance that produced the relevant ID.
 * - When nothing is recorded, run a single un-tagged iteration that
 *   falls back to the flat shared-state keys.
 */
export function ddWorkItems(selected: Set<string> | null, listedInstances: string[]): (string | undefined)[] {
  if (selected && selected.size) return [...selected];
  return listedInstances.length ? listedInstances : [undefined];
}

/** The instance that produced a given transaction id (for srlNo attribution), if any. */
export function findDDInstanceByTxn(txnId: string, key: string = 'demandDraftId'): string | undefined {
  const insts = (readSharedState() as any)[DD_SUITE]?.instances ?? {};
  return Object.keys(insts).find((k) => insts[k]?.[key] === txnId);
}

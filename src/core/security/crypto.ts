import crypto from 'node:crypto';

export interface CanonicalContractPayload {
  contractCode: string;
  version: number;
  parentContractId: string | null;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  title: string;
  contractType: string;
  position: string;
  departmentName: string;
  workLocation: string;
  baseSalary: number;
  allowance: number;
  workingHours: string;
  startDate: string;
  endDate: string | null;
  clauses: Array<{ id: string; title: string; content: string }>;
  notes: string | null;
}

/**
 * Produces deterministic JSON and SHA-256 digest for contract content snapshots.
 */
export function buildContractSnapshot(payload: CanonicalContractPayload): {
  snapshot: string;
  sha256Hash: string;
} {
  const normalized = {
    contractCode: payload.contractCode,
    version: payload.version,
    parentContractId: payload.parentContractId,
    employeeId: payload.employeeId,
    employeeName: payload.employeeName,
    employeeCode: payload.employeeCode,
    title: payload.title,
    contractType: payload.contractType,
    position: payload.position,
    departmentName: payload.departmentName,
    workLocation: payload.workLocation,
    baseSalary: payload.baseSalary,
    allowance: payload.allowance,
    workingHours: payload.workingHours,
    startDate: payload.startDate,
    endDate: payload.endDate,
    clauses: payload.clauses.map((c) => ({
      id: c.id,
      title: c.title,
      content: c.content,
    })),
    notes: payload.notes ?? null,
  };

  const snapshot = JSON.stringify(normalized);
  const sha256Hash = crypto.createHash('sha256').update(snapshot, 'utf8').digest('hex');
  return { snapshot, sha256Hash };
}

/**
 * Computes an append-only audit log entry hash chained to the previous entry hash.
 */
export function computeAuditEntryHash(input: {
  prevHash: string;
  actorId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detailsJson: string;
  createdAtIso: string;
}): string {
  const canonical = JSON.stringify(input);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function generateVerificationCode(): string {
  return `SC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export interface CanonicalSalaryProposalPayload {
  requestCode: string;
  employeeId: string;
  employeeCode: string;
  departmentId: string;
  sourceContractId: string | null;
  currentBaseSalary: number;
  currentAllowance: number;
  proposedBaseSalary: number;
  proposedAllowance: number;
  currentPosition: string;
  proposedPosition: string;
  effectiveDate: string;
  reason: string;
}

/**
 * Produces deterministic JSON and SHA-256 digest for 2-level salary adjustment proposals.
 */
export function buildSalaryProposalSnapshot(payload: CanonicalSalaryProposalPayload): {
  snapshot: string;
  sha256Hash: string;
} {
  const normalized = {
    requestCode: payload.requestCode,
    employeeId: payload.employeeId,
    employeeCode: payload.employeeCode,
    departmentId: payload.departmentId,
    sourceContractId: payload.sourceContractId,
    currentBaseSalary: payload.currentBaseSalary,
    currentAllowance: payload.currentAllowance,
    proposedBaseSalary: payload.proposedBaseSalary,
    proposedAllowance: payload.proposedAllowance,
    currentPosition: payload.currentPosition,
    proposedPosition: payload.proposedPosition,
    effectiveDate: payload.effectiveDate,
    reason: payload.reason,
  };

  const snapshot = JSON.stringify(normalized);
  const sha256Hash = crypto.createHash('sha256').update(snapshot, 'utf8').digest('hex');
  return { snapshot, sha256Hash };
}

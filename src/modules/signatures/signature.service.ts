import { prisma } from '@/core/db/prisma';
import { buildContractSnapshot } from '@/core/security/crypto';
import { canAccessEmployeeRecord, type SessionActor } from '@/core/security/rbac';
import { parseClausesJson } from '@/modules/contracts/contract.domain';
import { recordAuditLog } from '@/modules/audit/audit.service';

export async function listSigningHistory(actor: SessionActor) {
  const where =
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? {}
      : actor.role === 'DEPT_HEAD'
        ? { contract: { employee: { departmentId: actor.departmentId ?? '__NONE__' } } }
        : {
            contract: {
              employee: {
                OR: [
                  { userId: actor.id },
                  ...(actor.employeeProfileId ? [{ id: actor.employeeProfileId }] : []),
                ],
              },
            },
          };

  const records = await prisma.signatureRecord.findMany({
    where,
    include: {
      contract: {
        select: {
          id: true,
          contractCode: true,
          version: true,
          title: true,
          status: true,
          departmentName: true,
          parentContractId: true,
          sha256Hash: true,
          employee: {
            select: {
              id: true,
              employeeCode: true,
              fullName: true,
            },
          },
        },
      },
    },
    orderBy: [{ signedAt: 'desc' }],
    take: 200,
  });

  return records;
}

/**
 * Traverses the full version lineage (v1 -> v2 -> ...) of a contract so users see all historical signatures.
 */
export async function getLineageSignaturesForContract(contractCode: string) {
  return prisma.signatureRecord.findMany({
    where: { contract: { contractCode } },
    include: {
      contract: {
        select: {
          id: true,
          version: true,
          status: true,
          title: true,
        },
      },
    },
    orderBy: [{ contract: { version: 'asc' } }, { signedAt: 'asc' }],
  });
}

export async function verifySignatureIntegrity(actor: SessionActor, signatureId: string) {
  const sig = await prisma.signatureRecord.findUnique({
    where: { id: signatureId },
    include: {
      contract: {
        include: { employee: true },
      },
    },
  });

  if (!sig) {
    throw new Error('NOT_FOUND');
  }
  if (!canAccessEmployeeRecord(actor, sig.contract.employee)) {
    throw new Error('FORBIDDEN');
  }

  const { sha256Hash } = buildContractSnapshot({
    contractCode: sig.contract.contractCode,
    version: sig.contract.version,
    parentContractId: sig.contract.parentContractId,
    employeeId: sig.contract.employee.id,
    employeeName: sig.contract.employee.fullName,
    employeeCode: sig.contract.employee.employeeCode,
    title: sig.contract.title,
    contractType: sig.contract.contractType,
    position: sig.contract.position,
    departmentName: sig.contract.departmentName,
    workLocation: sig.contract.workLocation,
    baseSalary: sig.contract.baseSalary,
    allowance: sig.contract.allowance,
    workingHours: sig.contract.workingHours,
    startDate: sig.contract.startDate.toISOString(),
    endDate: sig.contract.endDate ? sig.contract.endDate.toISOString() : null,
    clauses: parseClausesJson(sig.contract.clausesJson),
    notes: sig.contract.notes ?? null,
  });

  const valid =
    sig.documentHash === sha256Hash &&
    (sig.contract.sha256Hash ? sig.contract.sha256Hash === sha256Hash : true);

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'SIGNATURE_HASH_VERIFIED',
    entityType: 'SignatureRecord',
    entityId: sig.id,
    details: {
      contractCode: sig.contract.contractCode,
      version: sig.contract.version,
      verificationCode: sig.verificationCode,
      valid,
    },
  });

  return {
    valid,
    signatureId: sig.id,
    verificationCode: sig.verificationCode,
    recordedHash: sig.documentHash,
    recomputedHash: sha256Hash,
    contractCode: sig.contract.contractCode,
    contractVersion: sig.contract.version,
  };
}

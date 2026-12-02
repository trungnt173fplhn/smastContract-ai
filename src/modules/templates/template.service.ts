import type { ContractType } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import { canManageTemplates, type SessionActor } from '@/core/security/rbac';
import { parseClausesJson, type ContractClause } from '@/modules/contracts/contract.domain';
import { recordAuditLog } from '@/modules/audit/audit.service';

export async function listTemplates(onlyActive = false) {
  return prisma.contractTemplate.findMany({
    where: onlyActive ? { isActive: true } : {},
    orderBy: [{ isActive: 'desc' }, { contractType: 'asc' }, { updatedAt: 'desc' }],
  });
}

export async function createTemplate(
  actor: SessionActor,
  input: {
    code: string;
    name: string;
    contractType: ContractType;
    description: string;
    defaultWorkLocation: string;
    defaultWorkingHours: string;
    defaultBaseSalary: number;
    defaultAllowance: number;
    clauses: ContractClause[];
    isDefault?: boolean;
  },
) {
  if (!canManageTemplates(actor.role)) {
    throw new Error('FORBIDDEN');
  }

  const created = await prisma.contractTemplate.create({
    data: {
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      contractType: input.contractType,
      description: input.description.trim(),
      defaultWorkLocation: input.defaultWorkLocation.trim(),
      defaultWorkingHours: input.defaultWorkingHours.trim(),
      defaultBaseSalary: input.defaultBaseSalary,
      defaultAllowance: input.defaultAllowance,
      clausesJson: JSON.stringify(input.clauses),
      version: 1,
      isActive: true,
      isDefault: Boolean(input.isDefault),
      updatedById: actor.id,
    },
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'TEMPLATE_CREATED',
    entityType: 'ContractTemplate',
    entityId: created.id,
    details: { code: created.code, contractType: created.contractType, version: created.version },
  });

  return created;
}

export async function updateTemplate(
  actor: SessionActor,
  id: string,
  input: {
    name?: string;
    description?: string;
    defaultWorkLocation?: string;
    defaultWorkingHours?: string;
    defaultBaseSalary?: number;
    defaultAllowance?: number;
    clauses?: ContractClause[];
    isActive?: boolean;
    isDefault?: boolean;
    policyUpdateId?: string;
  },
) {
  if (!canManageTemplates(actor.role)) {
    throw new Error('FORBIDDEN');
  }

  const existing = await prisma.contractTemplate.findUnique({ where: { id } });
  if (!existing) {
    throw new Error('NOT_FOUND');
  }

  const contentChanged =
    input.clauses !== undefined ||
    input.defaultBaseSalary !== undefined ||
    input.defaultAllowance !== undefined ||
    input.defaultWorkingHours !== undefined ||
    input.name !== undefined;

  const updated = await prisma.contractTemplate.update({
    where: { id },
    data: {
      ...(input.name ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.defaultWorkLocation ? { defaultWorkLocation: input.defaultWorkLocation.trim() } : {}),
      ...(input.defaultWorkingHours ? { defaultWorkingHours: input.defaultWorkingHours.trim() } : {}),
      ...(input.defaultBaseSalary !== undefined ? { defaultBaseSalary: input.defaultBaseSalary } : {}),
      ...(input.defaultAllowance !== undefined ? { defaultAllowance: input.defaultAllowance } : {}),
      ...(input.clauses ? { clausesJson: JSON.stringify(input.clauses) } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      ...(contentChanged ? { version: existing.version + 1 } : {}),
      updatedById: actor.id,
    },
  });

  if (input.policyUpdateId) {
    await prisma.policyUpdate.updateMany({
      where: { id: input.policyUpdateId },
      data: { reviewStatus: 'APPLIED_TO_TEMPLATE', acknowledgedById: actor.id },
    });
  }

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: input.policyUpdateId ? 'TEMPLATE_UPDATED_FROM_POLICY_RADAR' : 'TEMPLATE_UPDATED',
    entityType: 'ContractTemplate',
    entityId: updated.id,
    details: {
      code: updated.code,
      fromVersion: existing.version,
      toVersion: updated.version,
      policyUpdateId: input.policyUpdateId ?? null,
    },
  });

  return {
    ...updated,
    clauses: parseClausesJson(updated.clausesJson),
  };
}

export async function deleteTemplate(actor: SessionActor, id: string) {
  if (!canManageTemplates(actor.role)) {
    throw new Error('FORBIDDEN');
  }
  const existing = await prisma.contractTemplate.findUnique({ where: { id } });
  if (!existing) {
    throw new Error('NOT_FOUND');
  }

  // Soft-deactivate if already referenced by contracts so historical contracts preserve link
  const refCount = await prisma.contract.count({ where: { templateId: id } });
  if (refCount > 0) {
    return prisma.contractTemplate.update({
      where: { id },
      data: { isActive: false, updatedById: actor.id },
    });
  }

  return prisma.contractTemplate.delete({ where: { id } });
}

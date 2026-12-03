import mongoose from 'mongoose';
import { AuditLog } from '../models/AuditLog';

export interface AuditInput {
  workspaceId?: mongoose.Types.ObjectId | string;
  actorId: mongoose.Types.ObjectId | string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      workspaceId: input.workspaceId ? new mongoose.Types.ObjectId(String(input.workspaceId)) : undefined,
      actorId: new mongoose.Types.ObjectId(String(input.actorId)),
      actorEmail: input.actorEmail,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      details: input.details,
      ipAddress: input.ipAddress,
    });
  } catch (err) {
    console.error('Failed to record audit log:', err instanceof Error ? err.message : err);
  }
}

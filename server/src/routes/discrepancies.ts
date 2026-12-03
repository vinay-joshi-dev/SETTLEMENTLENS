import { Router, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth, requireWorkspace } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Discrepancy } from '../models/Discrepancy';
import { InvestigationNote } from '../models/InvestigationNote';
import { WorkspaceMember } from '../models/WorkspaceMember';
import { recordAuditLog } from '../services/auditService';

const router = Router();

const updateDiscrepancySchema = z.object({
  status: z.enum(['open', 'under_investigation', 'resolved', 'disputed', 'ignored']).optional(),
  assignedTo: z.string().nullable().optional(),
  resolutionNote: z.string().trim().max(1000).optional(),
  ignoreReason: z.string().trim().max(500).optional(),
  evidenceAttachment: z
    .object({
      title: z.string().trim().min(1).max(150),
      reference: z.string().trim().min(1).max(500),
    })
    .optional(),
});

const noteSchema = z.object({
  note: z.string().trim().min(1).max(2000),
});

router.get(
  '/',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
      const skip = (page - 1) * limit;

      const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };

      if (req.query.severity && req.query.severity !== 'all') {
        filter.severity = String(req.query.severity);
      }
      if (req.query.type && req.query.type !== 'all') {
        filter.type = String(req.query.type);
      }
      if (req.query.status && req.query.status !== 'all') {
        filter.status = String(req.query.status);
      }
      if (req.query.source && req.query.source !== 'all') {
        filter.source = String(req.query.source);
      }
      if (req.query.from || req.query.to) {
        const range: Record<string, Date> = {};
        if (req.query.from) {
          const d = new Date(String(req.query.from));
          if (!Number.isNaN(d.getTime())) range.$gte = d;
        }
        if (req.query.to) {
          const d = new Date(String(req.query.to));
          if (!Number.isNaN(d.getTime())) {
            d.setUTCHours(23, 59, 59, 999);
            range.$lte = d;
          }
        }
        if (Object.keys(range).length > 0) filter.transactionDate = range;
      }
      if (req.query.search) {
        const escaped = String(req.query.search)
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { discrepancyCode: { $regex: escaped, $options: 'i' } },
          { relatedOrderId: { $regex: escaped, $options: 'i' } },
          { explanation: { $regex: escaped, $options: 'i' } },
        ];
      }

      const [items, total] = await Promise.all([
        Discrepancy.find(filter)
          .populate('assignedTo', 'name email')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),
        Discrepancy.countDocuments(filter),
      ]);

      res.json({
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const discrepancy = await Discrepancy.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      })
        .populate('assignedTo', 'name email')
        .populate('resolvedBy', 'name email')
        .populate('orderRefId')
        .populate('gatewayTxRefId')
        .populate('bankTxRefId')
        .populate('refundRefId');

      if (!discrepancy) {
        throw new AppError(404, 'DISCREPANCY_NOT_FOUND', 'Discrepancy not found');
      }

      const notes = await InvestigationNote.find({
        workspaceId: req.workspace!._id,
        discrepancyId: discrepancy._id,
      }).sort({ createdAt: -1 });

      res.json({ discrepancy, notes });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireAuth,
  requireWorkspace('analyst'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const data = updateDiscrepancySchema.parse(req.body);
      const discrepancy = await Discrepancy.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      });

      if (!discrepancy) {
        throw new AppError(404, 'DISCREPANCY_NOT_FOUND', 'Discrepancy not found');
      }

      const noteMessages: Array<{
        note: string;
        actionType: 'status_change' | 'assignment' | 'evidence' | 'resolution';
      }> = [];

      if (data.status && data.status !== discrepancy.status) {
        if (data.status === 'ignored' && !data.ignoreReason && !discrepancy.ignoreReason) {
          throw new AppError(
            400,
            'IGNORE_REASON_REQUIRED',
            'Please provide a reason when ignoring a discrepancy'
          );
        }
        const prev = discrepancy.status;
        discrepancy.status = data.status;

        if (data.status === 'resolved') {
          discrepancy.resolvedBy = req.user!._id;
          discrepancy.resolvedAt = new Date();
          if (data.resolutionNote) discrepancy.resolutionNote = data.resolutionNote;
          noteMessages.push({
            note: `Marked as Resolved${data.resolutionNote ? `: ${data.resolutionNote}` : ''}`,
            actionType: 'resolution',
          });
        } else {
          if (data.ignoreReason) discrepancy.ignoreReason = data.ignoreReason;
          noteMessages.push({
            note: `Status changed from ${prev} to ${data.status}${data.ignoreReason ? ` (${data.ignoreReason})` : ''}`,
            actionType: 'status_change',
          });
        }
      }

      if (data.resolutionNote !== undefined && data.status !== 'resolved') {
        discrepancy.resolutionNote = data.resolutionNote;
      }

      if (data.assignedTo !== undefined) {
        if (data.assignedTo === null || data.assignedTo === '') {
          discrepancy.assignedTo = undefined;
          noteMessages.push({ note: 'Unassigned investigation owner', actionType: 'assignment' });
        } else {
          if (!mongoose.Types.ObjectId.isValid(data.assignedTo)) {
            throw new AppError(400, 'INVALID_USER_ID', 'Invalid assignee user ID');
          }
          const member = await WorkspaceMember.findOne({
            workspaceId: req.workspace!._id,
            userId: data.assignedTo,
          }).populate('userId', 'name email');

          if (!member) {
            throw new AppError(400, 'INVALID_ASSIGNEE', 'Assignee must be a member of this workspace');
          }
          discrepancy.assignedTo = new mongoose.Types.ObjectId(data.assignedTo);
          const assigneeUser = member.userId as unknown as { name: string; email: string };
          noteMessages.push({
            note: `Assigned investigation to ${assigneeUser.name} (${assigneeUser.email})`,
            actionType: 'assignment',
          });
        }
      }

      if (data.evidenceAttachment) {
        discrepancy.evidenceAttachments.push({
          title: data.evidenceAttachment.title,
          reference: data.evidenceAttachment.reference,
          addedBy: req.user!._id,
          addedAt: new Date(),
        });
        noteMessages.push({
          note: `Attached supporting evidence: ${data.evidenceAttachment.title} (${data.evidenceAttachment.reference})`,
          actionType: 'evidence',
        });
      }

      await discrepancy.save();

      for (const msg of noteMessages) {
        await InvestigationNote.create({
          workspaceId: req.workspace!._id,
          discrepancyId: discrepancy._id,
          authorId: req.user!._id,
          authorName: req.user!.name,
          note: msg.note,
          actionType: msg.actionType,
        });
      }

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'discrepancy.updated',
        entityType: 'Discrepancy',
        entityId: String(discrepancy._id),
        details: {
          discrepancyCode: discrepancy.discrepancyCode,
          status: discrepancy.status,
          assignedTo: discrepancy.assignedTo ? String(discrepancy.assignedTo) : null,
        },
        ipAddress: req.ip,
      });

      const updated = await Discrepancy.findById(discrepancy._id)
        .populate('assignedTo', 'name email')
        .populate('resolvedBy', 'name email');

      res.json({ discrepancy: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/notes',
  requireAuth,
  requireWorkspace('analyst'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { note } = noteSchema.parse(req.body);
      const discrepancy = await Discrepancy.findOne({
        _id: req.params.id,
        workspaceId: req.workspace!._id,
      });

      if (!discrepancy) {
        throw new AppError(404, 'DISCREPANCY_NOT_FOUND', 'Discrepancy not found');
      }

      const created = await InvestigationNote.create({
        workspaceId: req.workspace!._id,
        discrepancyId: discrepancy._id,
        authorId: req.user!._id,
        authorName: req.user!.name,
        note,
        actionType: 'comment',
      });

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'discrepancy.note_added',
        entityType: 'Discrepancy',
        entityId: String(discrepancy._id),
        details: { discrepancyCode: discrepancy.discrepancyCode },
        ipAddress: req.ip,
      });

      res.status(201).json({ note: created });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

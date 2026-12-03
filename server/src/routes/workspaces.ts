import { Router, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest, ROLE_HIERARCHY, requireAuth, requireWorkspace } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { WorkspaceMember, WorkspaceRole } from '../models/WorkspaceMember';
import { recordAuditLog } from '../services/auditService';

const router = Router();

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  currency: z.string().trim().length(3).default('INR'),
});

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  settings: z
    .object({
      amountTolerancePaise: z.number().int().min(0).max(1000000).optional(),
      dateWindowDays: z.number().int().min(0).max(30).optional(),
      expectedSettlementDays: z.number().int().min(0).max(30).optional(),
      expectedGatewayFeeBps: z.number().int().min(0).max(2000).optional(),
      gstOnFeeBps: z.number().int().min(0).max(5000).optional(),
      fuzzyMatchThreshold: z.number().int().min(30).max(95).optional(),
    })
    .optional(),
});

const addMemberSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(['admin', 'analyst', 'viewer']),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(['owner', 'admin', 'analyst', 'viewer']),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const memberships = await WorkspaceMember.find({ userId: req.user!._id }).populate('workspaceId');
    const items = memberships
      .filter((m) => m.workspaceId)
      .map((m) => {
        const ws = m.workspaceId as unknown as {
          _id: mongoose.Types.ObjectId;
          name: string;
          slug: string;
          currency: string;
          isDemo: boolean;
          settings: Record<string, number>;
        };
        return {
          id: String(ws._id),
          name: ws.name,
          slug: ws.slug,
          currency: ws.currency,
          isDemo: ws.isDemo,
          role: m.role,
          settings: ws.settings,
        };
      });
    res.json({ workspaces: items });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const data = createWorkspaceSchema.parse(req.body);
    const slugBase =
      data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'workspace';
    const slug = `${slugBase}-${Math.random().toString(36).slice(2, 7)}`;

    const workspace = await Workspace.create({
      name: data.name,
      slug,
      currency: data.currency.toUpperCase(),
      isDemo: false,
      createdBy: req.user!._id,
    });

    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: req.user!._id,
      role: 'owner',
    });

    await recordAuditLog({
      workspaceId: workspace._id,
      actorId: req.user!._id,
      actorEmail: req.user!.email,
      action: 'workspace.created',
      entityType: 'Workspace',
      entityId: String(workspace._id),
      details: { name: workspace.name },
      ipAddress: req.ip,
    });

    res.status(201).json({
      workspace: {
        id: String(workspace._id),
        name: workspace.name,
        slug: workspace.slug,
        currency: workspace.currency,
        isDemo: workspace.isDemo,
        role: 'owner',
        settings: workspace.settings,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/current', requireAuth, requireWorkspace('viewer'), (req: AuthenticatedRequest, res: Response) => {
  const ws = req.workspace!;
  res.json({
    workspace: {
      id: String(ws._id),
      name: ws.name,
      slug: ws.slug,
      currency: ws.currency,
      isDemo: ws.isDemo,
      role: req.workspaceRole,
      settings: ws.settings,
    },
  });
});

router.patch(
  '/current',
  requireAuth,
  requireWorkspace('admin'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const data = updateWorkspaceSchema.parse(req.body);
      const ws = req.workspace!;
      if (data.name) ws.name = data.name;
      if (data.settings) {
        ws.settings = { ...ws.settings, ...data.settings };
      }
      await ws.save();

      await recordAuditLog({
        workspaceId: ws._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'workspace.updated',
        entityType: 'Workspace',
        entityId: String(ws._id),
        details: data,
        ipAddress: req.ip,
      });

      res.json({
        workspace: {
          id: String(ws._id),
          name: ws.name,
          slug: ws.slug,
          currency: ws.currency,
          isDemo: ws.isDemo,
          role: req.workspaceRole,
          settings: ws.settings,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/members',
  requireAuth,
  requireWorkspace('viewer'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const members = await WorkspaceMember.find({ workspaceId: req.workspace!._id })
        .populate('userId', 'name email lastLoginAt')
        .sort({ createdAt: 1 });

      const formatted = members
        .filter((m) => m.userId)
        .map((m) => {
          const u = m.userId as unknown as {
            _id: mongoose.Types.ObjectId;
            name: string;
            email: string;
            lastLoginAt?: Date;
          };
          return {
            id: String(m._id),
            userId: String(u._id),
            name: u.name,
            email: u.email,
            role: m.role,
            lastLoginAt: u.lastLoginAt,
            joinedAt: m.createdAt,
          };
        });

      res.json({ members: formatted });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/members',
  requireAuth,
  requireWorkspace('admin'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const data = addMemberSchema.parse(req.body);
      const targetUser = await User.findOne({ email: data.email });
      if (!targetUser) {
        throw new AppError(
          404,
          'USER_NOT_FOUND',
          'No registered user found with that email address'
        );
      }

      const existing = await WorkspaceMember.findOne({
        workspaceId: req.workspace!._id,
        userId: targetUser._id,
      });
      if (existing) {
        throw new AppError(409, 'ALREADY_MEMBER', 'User is already a member of this workspace');
      }

      const membership = await WorkspaceMember.create({
        workspaceId: req.workspace!._id,
        userId: targetUser._id,
        role: data.role,
        invitedBy: req.user!._id,
      });

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'member.added',
        entityType: 'WorkspaceMember',
        entityId: String(membership._id),
        details: { memberEmail: targetUser.email, role: data.role },
        ipAddress: req.ip,
      });

      res.status(201).json({
        member: {
          id: String(membership._id),
          userId: String(targetUser._id),
          name: targetUser.name,
          email: targetUser.email,
          role: membership.role,
          joinedAt: membership.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/members/:memberId',
  requireAuth,
  requireWorkspace('admin'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { role } = updateMemberRoleSchema.parse(req.body);
      const member = await WorkspaceMember.findOne({
        _id: req.params.memberId,
        workspaceId: req.workspace!._id,
      }).populate('userId', 'email name');

      if (!member) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Workspace member not found');
      }

      const actorRank = ROLE_HIERARCHY[req.workspaceRole!];
      const targetRank = ROLE_HIERARCHY[member.role as WorkspaceRole];
      const newRank = ROLE_HIERARCHY[role];

      if (targetRank >= actorRank && req.workspaceRole !== 'owner') {
        throw new AppError(403, 'FORBIDDEN', 'Cannot modify a member with equal or higher role');
      }
      if (newRank >= actorRank && req.workspaceRole !== 'owner') {
        throw new AppError(403, 'FORBIDDEN', 'Cannot assign a role equal to or higher than your own');
      }

      const previousRole = member.role;
      member.role = role;
      await member.save();

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'member.role_updated',
        entityType: 'WorkspaceMember',
        entityId: String(member._id),
        details: { previousRole, newRole: role },
        ipAddress: req.ip,
      });

      res.json({ id: String(member._id), role: member.role });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/members/:memberId',
  requireAuth,
  requireWorkspace('admin'),
  async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const member = await WorkspaceMember.findOne({
        _id: req.params.memberId,
        workspaceId: req.workspace!._id,
      });

      if (!member) {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Workspace member not found');
      }
      if (member.role === 'owner') {
        throw new AppError(400, 'CANNOT_REMOVE_OWNER', 'Workspace owner cannot be removed');
      }

      await member.deleteOne();

      await recordAuditLog({
        workspaceId: req.workspace!._id,
        actorId: req.user!._id,
        actorEmail: req.user!.email,
        action: 'member.removed',
        entityType: 'WorkspaceMember',
        entityId: String(member._id),
        ipAddress: req.ip,
      });

      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }
);

export default router;

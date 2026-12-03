import bcrypt from 'bcryptjs';
import { Router, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { User } from '../models/User';
import { Workspace } from '../models/Workspace';
import { WorkspaceMember } from '../models/WorkspaceMember';
import { recordAuditLog } from '../services/auditService';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Try again later.' } },
});

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  workspaceName: z.string().trim().min(2).max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'workspace';
  return `${base}-${Math.random().toString(36).slice(2, 7)}`;
}

async function buildSessionPayload(userId: string) {
  const user = await User.findById(userId);
  if (!user) return null;

  const memberships = await WorkspaceMember.find({ userId: user._id }).populate('workspaceId');
  const workspaces = memberships
    .filter((m) => m.workspaceId)
    .map((m) => {
      const ws = m.workspaceId as unknown as {
        _id: string;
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

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      defaultWorkspaceId: user.defaultWorkspaceId ? String(user.defaultWorkspaceId) : workspaces[0]?.id,
    },
    workspaces,
  };
}

router.post('/register', authLimiter, async (req, res: Response, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: data.email });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      lastLoginAt: new Date(),
    });

    const wsName = data.workspaceName ?? `${data.name.split(' ')[0]}'s Finance Workspace`;
    const workspace = await Workspace.create({
      name: wsName,
      slug: makeSlug(wsName),
      currency: 'INR',
      isDemo: false,
      createdBy: user._id,
    });

    await WorkspaceMember.create({
      workspaceId: workspace._id,
      userId: user._id,
      role: 'owner',
    });

    user.defaultWorkspaceId = workspace._id;
    await user.save();

    const token = signAuthToken(String(user._id));
    setAuthCookie(res, token);

    await recordAuditLog({
      workspaceId: workspace._id,
      actorId: user._id,
      actorEmail: user.email,
      action: 'auth.register',
      entityType: 'User',
      entityId: String(user._id),
      details: { workspaceName: wsName },
      ipAddress: req.ip,
    });

    const payload = await buildSessionPayload(String(user._id));
    res.status(201).json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res: Response, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const user = await User.findOne({ email: data.email }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(data.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(String(user._id));
    setAuthCookie(res, token);

    await recordAuditLog({
      workspaceId: user.defaultWorkspaceId,
      actorId: user._id,
      actorEmail: user.email,
      action: 'auth.login',
      entityType: 'User',
      entityId: String(user._id),
      ipAddress: req.ip,
    });

    const payload = await buildSessionPayload(String(user._id));
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (req.user) {
    await recordAuditLog({
      workspaceId: req.user.defaultWorkspaceId,
      actorId: req.user._id,
      actorEmail: req.user.email,
      action: 'auth.logout',
      entityType: 'User',
      entityId: String(req.user._id),
      ipAddress: req.ip,
    });
  }
  clearAuthCookie(res);
  res.json({ success: true });
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
  try {
    const payload = await buildSessionPayload(String(req.user!._id));
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

export default router;

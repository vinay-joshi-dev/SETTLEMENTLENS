import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { IUser, User } from '../models/User';
import { IWorkspace, Workspace } from '../models/Workspace';
import { WorkspaceMember, WorkspaceRole } from '../models/WorkspaceMember';

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  workspace?: IWorkspace;
  workspaceRole?: WorkspaceRole;
}

interface JwtPayload {
  userId: string;
}

export const ROLE_HIERARCHY: Record<WorkspaceRole, number> = {
  viewer: 1,
  analyst: 2,
  admin: 3,
  owner: 4,
};

export function signAuthToken(userId: string): string {
  return jwt.sign({ userId }, env.JWT_SECRET, { expiresIn: '7d' });
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(env.COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: env.COOKIE_SAME_SITE,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(env.COOKIE_NAME, {
    httpOnly: true,
    sameSite: env.COOKIE_SAME_SITE,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
    path: '/',
  });
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[env.COOKIE_NAME] as string | undefined;
    if (!token) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
      return;
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
    if (!decoded?.userId || !mongoose.Types.ObjectId.isValid(decoded.userId)) {
      res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Invalid session' } });
      return;
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User not found' } });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Session expired or invalid' } });
  }
}

export function requireWorkspace(minimumRole: WorkspaceRole = 'viewer') {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
        return;
      }

      const rawWorkspaceId =
        (req.headers['x-workspace-id'] as string | undefined) ||
        (req.query.workspaceId as string | undefined) ||
        (req.params.workspaceId as string | undefined) ||
        (req.user.defaultWorkspaceId ? String(req.user.defaultWorkspaceId) : undefined);

      if (!rawWorkspaceId || !mongoose.Types.ObjectId.isValid(rawWorkspaceId)) {
        res.status(400).json({
          error: { code: 'WORKSPACE_REQUIRED', message: 'Valid workspace ID is required' },
        });
        return;
      }

      const workspaceId = new mongoose.Types.ObjectId(rawWorkspaceId);
      const membership = await WorkspaceMember.findOne({
        workspaceId,
        userId: req.user._id,
      });

      if (!membership) {
        res.status(403).json({
          error: {
            code: 'WORKSPACE_FORBIDDEN',
            message: 'You do not have access to this workspace',
          },
        });
        return;
      }

      if (ROLE_HIERARCHY[membership.role] < ROLE_HIERARCHY[minimumRole]) {
        res.status(403).json({
          error: {
            code: 'INSUFFICIENT_ROLE',
            message: `Requires ${minimumRole} role or higher`,
          },
        });
        return;
      }

      const workspace = await Workspace.findById(workspaceId);
      if (!workspace) {
        res.status(404).json({
          error: { code: 'WORKSPACE_NOT_FOUND', message: 'Workspace not found' },
        });
        return;
      }

      req.workspace = workspace;
      req.workspaceRole = membership.role;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// server/src/controllers/authController.ts
// Auth controller using Supabase Auth — no more bcrypt/JWT.

import { Request, Response } from 'express';
import { internalError } from '../lib/errorDiagnostics';
import { canonicalDepartment } from '../lib/departments';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { createClient } from '@supabase/supabase-js';

/**
 * GET /api/auth/me
 * Returns the current authenticated user's profile.
 * The 'protect' middleware already validated the token and attached req.user.
 */
export const getMe = async (req: Request, res: Response) => {
  const user = (req as any).user;

  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }

  // Return profile in a consistent shape (map snake_case back to camelCase for frontend compat)
  res.json(mapProfile(user));
};

/**
 * POST /api/auth/change-password
 * Changes the current user's password via Supabase Auth admin.
 */
export const changePassword = async (req: Request, res: Response) => {
  try {
    const { newPassword, currentPassword } = req.body;
    const userId = (req as any).user?.id;

    if (!newPassword) {
      return res.status(400).json({ message: 'New password is required' });
    }
    if (typeof newPassword !== 'string') {
      return res.status(400).json({ message: 'New password must be a string' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ message: 'Current password is required' });
    }

    // Never sign a user into the cached privileged client. Verification uses its
    // own nonpersistent session and disposes it before any credential mutation.
    const verifier = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const verified = await verifier.auth.signInWithPassword({ email: (req as any).user.email, password: currentPassword });
    if (verified.error || !verified.data.user) {
      return res.status(401).json({ message: 'Current password is incorrect or could not be verified' });
    }
    const disposed = await verifier.auth.signOut({ scope: 'local' });
    if (disposed.error) return res.status(503).json({ message: 'Credential verification is temporarily unavailable' });
    if (verified.data.user.id !== userId) {
      return res.status(403).json({ message: 'Credential verification does not match your account' });
    }

    const supabase = getSupabaseAdmin();

    const { error } = await supabase.auth.admin.updateUserById(userId, {
      password: newPassword,
    });

    if (error) {
      throw error;
    }

    console.log(`✅ Password changed successfully for user: ${(req as any).user?.name}`);
    res.json({ message: 'Password changed successfully', success: true });
  } catch (error) {
    internalError(res, 'changePassword', error, 'Server error during password change');
  }
};

/**
 * Maps a Supabase profile row (snake_case) to the camelCase shape
 * that the frontend already expects.
 */
export function mapProfile(profile: any) {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    title: profile.title?.replace(/^HR Coordinator - (PR|FR)$/, 'HR Coordinator - PR-FR') ?? profile.title,
    department: canonicalDepartment(profile.department),
    team: profile.team,
    position: profile.position || 'Member',
    responsibleDepartments: [...new Set<string>((profile.responsible_departments || []).map(canonicalDepartment))],
    hoursApproved: profile.hours_approved || 0,
    tasksCompleted: profile.tasks_completed || 0,
    avatar: profile.avatar,
    warnings: profile.warnings || [],
    isTest: profile.is_test || false,
    isHighboard: profile.is_highboard || false,
  };
}
